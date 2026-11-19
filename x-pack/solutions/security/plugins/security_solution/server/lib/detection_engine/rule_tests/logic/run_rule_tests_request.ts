/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { once } from 'lodash';
import type {
  ElasticsearchClient,
  IUiSettingsClient,
  KibanaRequest,
  SavedObjectsClientContract,
} from '@kbn/core/server';
import { SavedObjectsErrorHelpers } from '@kbn/core/server';
import { brandSpaceId } from '@kbn/core-spaces-common';
import type { ActionsClient } from '@kbn/actions-plugin/server';
import type { RulesClient } from '@kbn/alerting-plugin/server';
import type { ILicense } from '@kbn/licensing-types';
import type { ExceptionListClient, ListClient } from '@kbn/lists-plugin/server';
import { BadRequestError } from '@kbn/securitysolution-es-utils';
import type { RuleResponse } from '../../../../../common/api/detection_engine/model/rule_schema';
import type {
  RuleTestDraft,
  RuleTestResult,
  RuleTestRunResult,
  RunRuleTestsRequestBody,
  RunRuleTestsResponse,
} from '../../../../../common/api/detection_engine/rule_tests';
import { getRuleIndexPatterns } from '../../../../../common/detection_engine/rule_tests/utils';
import { getRuleByRuleId } from '../../rule_management/logic/detection_rules_client/methods/get_rule_by_rule_id';
import type { RunRulePreviewDeps } from '../../rule_preview/api/preview_rules/run_rule_preview';
import { runRulePreview } from '../../rule_preview/api/preview_rules/run_rule_preview';
import { validateRuleTestEvents } from '../api/validate_rule_test_events';
import { applyChangedExceptions } from './changed_exceptions';
import { getRuleFingerprint, mergeChangedRule } from './changed_rule';
import { loadRuleExceptions } from './find_exception_matches';
import type { StoredRuleTest } from './rule_tests_client';
import { createRuleTestsClient } from './rule_tests_client';
import type { RuleSourceIndices } from './run_rule_test';
import { buildErrorResult, runRuleTests } from './run_rule_test';
import * as i18n from './translations';

export class RuleForTestsNotFoundError extends Error {
  public readonly statusCode = 404;
}

/** The clients of one request: the HTTP route and the agent tools give them. */
export interface RunRuleTestsRequestDeps {
  previewDeps: RunRulePreviewDeps;
  request: KibanaRequest;
  spaceId: string;
  username: string | undefined;
  savedObjectsClient: SavedObjectsClientContract;
  internalEsClient: ElasticsearchClient;
  currentUserEsClient: ElasticsearchClient;
  rulesClient: RulesClient;
  actionsClient: ActionsClient;
  license: ILicense;
  uiSettingsClient: IUiSettingsClient;
  exceptionsClient: ExceptionListClient | undefined;
  listClient: ListClient | undefined;
}

/**
 * The indices that the rule reads, for the field types of the events. A rule with a data view
 * reads the index pattern of the data view, and the runtime fields of the data view.
 */
const readRuleSourceIndices = async (
  { previewDeps, savedObjectsClient, currentUserEsClient }: RunRuleTestsRequestDeps,
  rule: RuleResponse
): Promise<RuleSourceIndices> => {
  const dataViewId = 'data_view_id' in rule ? rule.data_view_id : undefined;
  if (!dataViewId) {
    return { indexPatterns: getRuleIndexPatterns(rule) };
  }
  try {
    const [, { dataViews }] = await previewDeps.getStartServices();
    const dataViewsService = await dataViews.dataViewsServiceFactory(
      savedObjectsClient,
      currentUserEsClient
    );
    const dataView = await dataViewsService.get(dataViewId);
    return {
      indexPatterns: dataView
        .getIndexPattern()
        .split(',')
        .map((pattern) => pattern.trim()),
      runtimeMappings: dataView.getRuntimeMappings(),
    };
  } catch (error) {
    previewDeps.logger.debug(`Rule test: data view [${dataViewId}] not read: ${error.message}`);
    return { indexPatterns: [], warning: i18n.DATA_VIEW_NOT_READ(dataViewId) };
  }
};

type TestToRun = RuleTestDraft & Partial<Pick<StoredRuleTest, 'id' | 'rule_id' | 'version'>>;

/** Calls during a run, for a response that streams the results. */
export interface RunRuleTestsListener {
  /** Before the first test: the fingerprint of the rule and the IDs of the tests of the run. */
  onRunStart?: (start: { rule_fingerprint: string; test_ids: string[] }) => void;
  /** A test starts to run: its ID (undefined for a draft) and its position in the run. */
  onTestStart?: (testId: string | undefined, position: number) => void;
  /** A test has its result, with its position in the run. Unreadable tests have no position. */
  onTestResult?: (runResult: RuleTestRunResult, position?: number) => void;
  /** True after the client stops the request. Tests that did not start do not run. */
  isCancelled?: () => boolean;
}

/**
 * Runs tests of a rule: saved tests (by ID, or the first 20 of the rule), or one draft. With a
 * changed rule or exception items that are not saved, or with `store_results: false`, the results
 * are not stored. The listener gets the start and the result of each test, for a streamed response.
 */
export const runRuleTestsRequest = async (
  deps: RunRuleTestsRequestDeps,
  {
    rule_id: ruleId,
    test_ids: testIds,
    draft,
    rule: changedRule,
    exception_items: changedExceptionItems,
    store_results: storeResults,
  }: RunRuleTestsRequestBody,
  listener: RunRuleTestsListener = {},
  /** Internal: several drafts in one run, for the drafts card of the AI agent. */
  { drafts }: { drafts?: RuleTestDraft[] } = {}
): Promise<RunRuleTestsResponse> => {
  const { previewDeps, request, spaceId, username, savedObjectsClient } = deps;
  const savedRule = await getRuleByRuleId({ rulesClient: deps.rulesClient, ruleId });
  if (!savedRule) {
    throw new RuleForTestsNotFoundError(i18n.RULE_NOT_FOUND(ruleId));
  }
  // A changed rule or changed exception items: the results are for changes that are not
  // saved, so they are not stored.
  const rule = changedRule ? mergeChangedRule(savedRule, changedRule) : savedRule;
  const storesResults =
    changedRule == null && changedExceptionItems == null && storeResults !== false;

  const testsClient = createRuleTestsClient(savedObjectsClient);
  // A test that cannot be read (deleted, or no access) gets an error result. The others run.
  const unreadable: RunRuleTestsResponse['results'] = [];
  let tests: TestToRun[];
  if (drafts || draft) {
    tests = drafts ?? (draft ? [draft] : []);
    tests.forEach((test) => validateRuleTestEvents(test.events, test.indicators));
  } else if (testIds) {
    const reads = await Promise.allSettled(testIds.map((id) => testsClient.get(id)));
    tests = reads.flatMap((read, index) => {
      if (read.status === 'fulfilled') {
        return [read.value];
      }
      unreadable.push({
        test_id: testIds[index],
        result: buildErrorResult(rule, username, i18n.TEST_NOT_READ),
      });
      return [];
    });
  } else {
    tests = await testsClient.findForRunByRuleId(ruleId);
  }
  const foreignTest = tests.find((test) => test.rule_id != null && test.rule_id !== ruleId);
  if (foreignTest) {
    throw new BadRequestError(`Test "${foreignTest.id}" is not a test of rule "${ruleId}".`);
  }

  const { exceptionsClient, listClient } = deps;
  const loadSavedExceptions = once(async () =>
    exceptionsClient
      ? loadRuleExceptions({
          rule,
          exceptionsClient,
          shouldFilterOutEndpointExceptions:
            await previewDeps.securityRuleTypeOptions.endpointAppContextService.isEndpointExceptionsPerPolicyEnabled(),
        })
      : []
  );
  const changedExceptions = changedExceptionItems
    ? await applyChangedExceptions({
        savedItems: await loadSavedExceptions(),
        changedItems: changedExceptionItems,
        listClient,
      })
    : undefined;
  const runDeps = {
    rule,
    spaceId,
    username,
    sourceIndices: await readRuleSourceIndices(deps, rule),
    internalEsClient: deps.internalEsClient,
    currentUserEsClient: deps.currentUserEsClient,
    logger: previewDeps.logger,
    isServerless: previewDeps.isServerless,
    listClient,
    changedExceptions,
    loadExceptions: changedExceptions ? async () => changedExceptions.items : loadSavedExceptions,
    runPreview: async (body: Parameters<typeof runRulePreview>[1]['body']) =>
      runRulePreview(previewDeps, {
        body,
        enableLoggedRequests: false,
        request,
        spaceId: brandSpaceId(spaceId),
        actionsClient: deps.actionsClient,
        license: deps.license,
        savedObjectsClient,
        uiSettingsClient: deps.uiSettingsClient,
      }),
  };

  const ruleFingerprint = getRuleFingerprint(rule);
  listener.onRunStart?.({
    rule_fingerprint: ruleFingerprint,
    test_ids: [
      ...tests.flatMap(({ id }) => (id ? [id] : [])),
      ...unreadable.flatMap(({ test_id: id }) => (id ? [id] : [])),
    ],
  });
  unreadable.forEach((runResult) => listener.onTestResult?.(runResult));

  const toRunResult = (test: TestToRun, result: RuleTestResult): RuleTestRunResult => ({
    ...(test.id ? { test_id: test.id } : {}),
    ...(test.version ? { test_version: test.version } : {}),
    result,
  });
  // The listener gets each result at once. A store waits for the refresh of the saved objects
  // index (about 1 s), so the run ends after all stores: a client that reads the tests after
  // the end sees the stored results.
  const saves: Array<Promise<void>> = [];
  const results = await runRuleTests(runDeps, tests, {
    isCancelled: listener.isCancelled,
    onTestStart: (position) => listener.onTestStart?.(tests[position].id, position),
    onTestResult: (position, result) => {
      const test = tests[position];
      const testId = storesResults && !listener.isCancelled?.() ? test.id : undefined;
      const save = testId
        ? testsClient.saveResult(testId, result, test.version).catch((error) => {
            // A user with read access can run tests, but cannot save the result.
            if (!SavedObjectsErrorHelpers.isForbiddenError(error)) {
              previewDeps.logger.warn(`Rule test: the result was not saved: ${error.message}`);
            }
          })
        : Promise.resolve();
      saves.push(save);
      listener.onTestResult?.(toRunResult(test, result), position);
    },
  });
  await Promise.all(saves);
  return {
    results: [
      ...results.map((result, position) => toRunResult(tests[position], result)),
      ...unreadable,
    ],
    rule_fingerprint: ruleFingerprint,
  };
};
