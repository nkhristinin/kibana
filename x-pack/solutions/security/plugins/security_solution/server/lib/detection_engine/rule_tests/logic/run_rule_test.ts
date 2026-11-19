/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import pLimit from 'p-limit';
import { uniq } from 'lodash';
import type { estypes } from '@elastic/elasticsearch';
import type { MappingTypeMapping } from '@elastic/elasticsearch/lib/api/types';
import type { ElasticsearchClient, Logger } from '@kbn/core/server';
import type { ListClient } from '@kbn/lists-plugin/server';
import { ALERT_REASON, ALERT_RULE_UUID, ALERT_SUPPRESSION_DOCS_COUNT } from '@kbn/rule-data-utils';
import type { RuleResponse } from '../../../../../common/api/detection_engine/model/rule_schema';
import type {
  RulePreviewRequestBody,
  RulePreviewResponse,
} from '../../../../../common/api/detection_engine/rule_preview';
import type {
  RuleTestAlert,
  RuleTestDraft,
  RuleTestEvent,
  RuleTestExpected,
  RuleTestIndicator,
  RuleTestResult,
} from '../../../../../common/api/detection_engine/rule_tests';
import { DEFAULT_PREVIEW_INDEX } from '../../../../../common/constants';
import {
  ALERT_GROUP_INDEX,
  ALERT_THRESHOLD_RESULT,
} from '../../../../../common/field_maps/field_names';
import {
  MAX_RULE_TEST_RESULT_ALERTS,
  MAX_RULE_TESTS_PER_RULE,
} from '../../../../../common/detection_engine/rule_tests/constants';
import {
  DAY_MS,
  DEFAULT_INDICATOR_DAYS_BEFORE_RUN,
  INDICATOR_TIMESTAMP_FIELD,
  getDocumentValue,
  parseTime,
  getRuleTestFields,
  getRuleTimestampFields,
  isRuleTypeSupportedByTests,
} from '../../../../../common/detection_engine/rule_tests/utils';
import { buildTestPreviewBody, RuleTestBuildError } from './build_test_rule';
import type { TestDocumentKind } from './test_index';
import {
  addTestAliases,
  buildTestIndexMappings,
  createTestIndex,
  deleteStaleTestIndices,
  deleteTestIndex,
  getEventLeafFields,
  getTestAliasName,
  getTestIndexName,
  getTestIndicatorIndexName,
  mergeTestIndexMappings,
  readSourceFieldCaps,
} from './test_index';
import { explainResult } from './explain_result';
import type { ChangedExceptions } from './changed_exceptions';
import type { RuleExceptionItem } from './find_exception_matches';
import * as i18n from './translations';

/** Each test runs the rule. Limit parallel rule runs in one Kibana process. */
const MAX_PARALLEL_TEST_RUNS = 2;
const runLimit = pLimit(MAX_PARALLEL_TEST_RUNS);

const MAX_RESULT_MESSAGES = 10;
const MAX_ALERT_VALUE_LENGTH = 300;
const MAX_RESULT_COLUMNS = 6;

/** The indices that the rule reads in production, for the field types of the events. */
export interface RuleSourceIndices {
  indexPatterns: string[];
  /** The runtime fields of the data view of the rule. */
  runtimeMappings?: estypes.MappingRuntimeFields;
  /** Why Kibana could not read the source indices of the rule. */
  warning?: string;
}

export interface RuleTestRunDeps {
  rule: RuleResponse;
  sourceIndices: RuleSourceIndices;
  spaceId: string;
  username: string | undefined;
  /** Creates, fills and deletes the temporary index. */
  internalEsClient: ElasticsearchClient;
  /** Reads field types and preview alerts with the privileges of the current user. */
  currentUserEsClient: ElasticsearchClient;
  runPreview: (body: RulePreviewRequestBody) => Promise<RulePreviewResponse>;
  /** Reads the exception items of the rule one time for all tests of a request. */
  loadExceptions: () => Promise<RuleExceptionItem[]>;
  /** Reads value lists for the exception items. Not set when the lists plugin is off. */
  listClient: ListClient | undefined;
  /** Exception items that are not saved. With them, the run ignores the exception lists. */
  changedExceptions?: ChangedExceptions;
  isServerless: boolean;
  logger: Logger;
}

const isPassed = ({ outcome, count }: RuleTestExpected, alertsCount: number): boolean => {
  if (outcome === 'no_alert') {
    return alertsCount === 0;
  }
  return count != null ? alertsCount === count : alertsCount > 0;
};

const getLatestEventTime = (
  events: RuleTestEvent[],
  timestampFields: string[]
): number | undefined => {
  const times = events.flatMap(({ _source: source }) => {
    const time = timestampFields
      .map((field) => parseTime(getDocumentValue(source, field)))
      .find((value) => value != null);
    return time != null ? [time] : [];
  });
  return times.length ? Math.max(...times) : undefined;
};

const toDisplayValue = (value: unknown): string | undefined => {
  if (value == null) {
    return undefined;
  }
  const text = Array.isArray(value)
    ? value
        .map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item)))
        .join(', ')
    : typeof value === 'object'
    ? JSON.stringify(value)
    : String(value);
  return text.length > MAX_ALERT_VALUE_LENGTH ? `${text.slice(0, MAX_ALERT_VALUE_LENGTH)}…` : text;
};

const toResultAlert = (
  source: Record<string, unknown>,
  rule: RuleResponse,
  fields: string[]
): RuleTestAlert => {
  const alertFields: Record<string, string> = {};
  for (const field of fields) {
    const value = toDisplayValue(getDocumentValue(source, field));
    if (value !== undefined) {
      alertFields[field] = value;
    }
  }
  if (rule.type === 'threshold') {
    const thresholdResult = getDocumentValue(source, ALERT_THRESHOLD_RESULT) as
      | { count?: number; terms?: Array<{ field: string; value: unknown }> }
      | undefined;
    thresholdResult?.terms?.forEach(({ field, value }) => {
      alertFields[field] = toDisplayValue(value) ?? '';
    });
    if (thresholdResult?.count != null) {
      alertFields[`${ALERT_THRESHOLD_RESULT}.count`] = String(thresholdResult.count);
    }
  }
  const suppressedCount = getDocumentValue(source, ALERT_SUPPRESSION_DOCS_COUNT);
  return {
    timestamp: String(getDocumentValue(source, '@timestamp') ?? ''),
    reason: toDisplayValue(getDocumentValue(source, ALERT_REASON)),
    ...(typeof suppressedCount === 'number' ? { suppressed_count: suppressedCount } : {}),
    fields: alertFields,
  };
};

/**
 * Without the fields that the rule uses, show the columns of the alert that do not come from
 * the alert framework. For an aggregating ES|QL rule, these are the columns of the result row.
 */
const getResultColumns = (source: Record<string, unknown>): string[] =>
  [...getEventLeafFields([{ _source: source }])]
    .filter(
      (field) =>
        !field.startsWith('kibana.') && field !== '@timestamp' && !field.startsWith('event.')
    )
    .slice(0, MAX_RESULT_COLUMNS);

const readPreviewAlerts = async (
  { currentUserEsClient, spaceId, rule }: RuleTestRunDeps,
  previewId: string
): Promise<{ count: number; suppressedCount: number; alerts: RuleTestAlert[] }> => {
  const response = await currentUserEsClient.search<
    Record<string, unknown>,
    Record<'suppressed', { value: number | null }>
  >({
    index: `${DEFAULT_PREVIEW_INDEX}-${spaceId}`,
    size: MAX_RULE_TEST_RESULT_ALERTS,
    track_total_hits: true,
    sort: [{ '@timestamp': { order: 'asc' } }],
    query: {
      bool: {
        filter: [{ term: { [ALERT_RULE_UUID]: previewId } }],
        // An EQL sequence alert has one building block alert for each event. Count only the sequence alert.
        must_not: [{ exists: { field: ALERT_GROUP_INDEX } }],
      },
    },
    aggs: { suppressed: { sum: { field: ALERT_SUPPRESSION_DOCS_COUNT } } },
  });
  const total = response.hits.total;
  const count = typeof total === 'number' ? total : total?.value ?? 0;
  const ruleFields = getRuleTestFields(rule).slice(0, MAX_RESULT_COLUMNS);
  return {
    count,
    suppressedCount: response.aggregations?.suppressed.value ?? 0,
    alerts: response.hits.hits.map((hit) => {
      const source = hit._source ?? {};
      return toResultAlert(source, rule, ruleFields.length ? ruleFields : getResultColumns(source));
    }),
  };
};

const deletePreviewAlerts = async (
  { internalEsClient, spaceId }: RuleTestRunDeps,
  previewId: string
) => {
  await internalEsClient.deleteByQuery({
    index: `${DEFAULT_PREVIEW_INDEX}-${spaceId}`,
    query: { term: { [ALERT_RULE_UUID]: previewId } },
    conflicts: 'proceed',
    // Waiting keeps no task document in `.tasks`. A run makes few alerts, so the delete is short.
    wait_for_completion: true,
  });
};

/**
 * Indicators get a real time at the run. The threat query of the rule (for example
 * `@timestamp >= "now-30d/d"`) compares indicator times with the real clock, not with the
 * time of the rule run.
 */
const toIndicatorDocuments = (indicators: RuleTestIndicator[], now: number): RuleTestEvent[] =>
  indicators.map(({ _index: index, _source: source, days_before_run: days }) => ({
    ...(index ? { _index: index } : {}),
    _source: {
      ...source,
      [INDICATOR_TIMESTAMP_FIELD]: new Date(
        now - (days ?? DEFAULT_INDICATOR_DAYS_BEFORE_RUN) * DAY_MS
      ).toISOString(),
    },
  }));

/**
 * Field types for the temporary index: the field caps of the `_index` of the documents,
 * then the field caps of the indices that the rule reads for fields that are not found.
 */
type FieldCaps = Awaited<ReturnType<typeof readSourceFieldCaps>>;

/**
 * The field caps of a set of indices are the same for all tests of a run. Each set is read one
 * time for each run (`deps` is created for each run). A failed read is `undefined`.
 */
const fieldCapsCache = new WeakMap<RuleTestRunDeps, Map<string, Promise<FieldCaps | undefined>>>();

const readFieldCapsOnce = (
  deps: RuleTestRunDeps,
  indices: string[]
): Promise<FieldCaps | undefined> => {
  const cache = fieldCapsCache.get(deps) ?? new Map<string, Promise<FieldCaps | undefined>>();
  fieldCapsCache.set(deps, cache);
  const key = [...indices].sort().join(',');
  const cached = cache.get(key);
  if (cached) {
    return cached;
  }
  const read = readSourceFieldCaps(deps.currentUserEsClient, indices).catch((error) => {
    deps.logger.debug(`Rule test: field caps of [${indices.join(',')}] failed: ${error.message}`);
    return undefined;
  });
  cache.set(key, read);
  return read;
};

const readFieldCaps = async (
  deps: RuleTestRunDeps,
  events: RuleTestEvent[],
  ruleIndices: string[],
  warnings: string[]
): Promise<FieldCaps> => {
  const sourceIndices = uniq(
    events.map((event) => event._index).filter((index): index is string => !!index)
  );
  const read = async (indices: string[]) => {
    const fieldCaps = await readFieldCapsOnce(deps, indices);
    if (!fieldCaps) {
      warnings.push(i18n.FIELD_TYPES_NOT_READ(indices.join(', ')));
      return {};
    }
    return fieldCaps;
  };
  const fieldCaps = await read(sourceIndices);
  const missingFields = [...getEventLeafFields(events)].filter((field) => !fieldCaps[field]);
  if (missingFields.length === 0) {
    return fieldCaps;
  }
  if (ruleIndices.length === 0) {
    warnings.push(i18n.FIELD_TYPES_UNKNOWN);
    return fieldCaps;
  }
  // Events without `_index` (written by hand) get the field types of the indices that the rule reads.
  return { ...(await read(ruleIndices)), ...fieldCaps };
};

/** The result of a test that could not run, for example because its saved object is gone. */
export const buildErrorResult = (
  rule: RuleResponse,
  username: string | undefined,
  reason: string
): RuleTestResult => ({
  status: 'error',
  reason,
  alerts_count: 0,
  alerts: [],
  errors: [],
  warnings: [],
  executed_at: new Date().toISOString(),
  rule_revision: rule.revision,
  rule_object_id: rule.id,
  rule_version: rule.version,
  rule_type: rule.type,
  ...(username ? { executed_by: username } : {}),
});

/** All tests of a rule can share one temporary index. */
const MAX_TESTS_PER_INDEX = MAX_RULE_TESTS_PER_RULE;

/** A test of a run, with its documents and mappings, before the temporary indices exist. */
interface PreparedTest {
  /** The position of the test in the run, from 1. The document IDs start with it. */
  testNumber: number;
  test: RuleTestDraft;
  latestEventTime: number;
  timeframeEnd: string;
  eventMappings: MappingTypeMapping;
  indicatorDocuments: RuleTestEvent[];
  indicatorMappings: MappingTypeMapping | undefined;
  warnings: string[];
}

/** Where a test reads its documents: an alias in a shared index, or an index of its own. */
interface TestIndices {
  testIndex: string;
  indicatorIndex: string | undefined;
}

/** Documents that Elasticsearch did not accept in the index of the test alone. */
interface RejectedDocuments {
  kind: TestDocumentKind;
  messages: string[];
}

const buildResult = (
  { rule, username }: RuleTestRunDeps,
  { errors, warnings, executedAt }: { errors: string[]; warnings: string[]; executedAt: string },
  status: RuleTestResult['status'],
  reason: string,
  alertsCount = 0,
  alerts: RuleTestAlert[] = []
): RuleTestResult => ({
  executed_at: executedAt,
  rule_revision: rule.revision,
  rule_object_id: rule.id,
  rule_version: rule.version,
  rule_type: rule.type,
  ...(username ? { executed_by: username } : {}),
  status,
  reason,
  alerts_count: alertsCount,
  alerts,
  errors: uniq(errors).slice(0, MAX_RESULT_MESSAGES),
  warnings: uniq(warnings).slice(0, MAX_RESULT_MESSAGES),
});

/** Checks a test and builds its documents and mappings. A test that cannot run gets its result. */
const prepareTest = async (
  deps: RuleTestRunDeps,
  test: RuleTestDraft,
  testNumber: number
): Promise<PreparedTest | RuleTestResult> => {
  const { rule, sourceIndices } = deps;
  const { events, indicators = [] } = test;
  const warnings: string[] = sourceIndices.warning ? [sourceIndices.warning] : [];
  const fail = (reason: string) =>
    buildResult(
      deps,
      { errors: [], warnings, executedAt: new Date().toISOString() },
      'error',
      reason
    );

  if (!isRuleTypeSupportedByTests(rule.type)) {
    return fail(i18n.RULE_TYPE_NOT_SUPPORTED(rule.type));
  }
  if (events.length === 0) {
    return fail(i18n.NO_EVENTS);
  }
  const timestampFields = getRuleTimestampFields(rule);
  const latestEventTime = getLatestEventTime(events, timestampFields);
  if (latestEventTime == null) {
    return fail(i18n.NO_TIMESTAMP(timestampFields[0]));
  }

  const fieldCaps = await readFieldCaps(deps, events, sourceIndices.indexPatterns, warnings);
  const eventMappings = {
    ...buildTestIndexMappings({ fieldCaps, events, timestampFields }),
    // The query of a rule with a data view can use the runtime fields of the data view.
    ...(sourceIndices.runtimeMappings ? { runtime: sourceIndices.runtimeMappings } : {}),
  };
  let indicatorDocuments: RuleTestEvent[] = [];
  let indicatorMappings: MappingTypeMapping | undefined;
  if (rule.type === 'threat_match') {
    indicatorDocuments = toIndicatorDocuments(indicators, Date.now());
    const indicatorFieldCaps = await readFieldCaps(
      deps,
      indicatorDocuments,
      rule.threat_index,
      warnings
    );
    indicatorMappings = buildTestIndexMappings({
      fieldCaps: indicatorFieldCaps,
      events: indicatorDocuments,
      timestampFields: [INDICATOR_TIMESTAMP_FIELD],
    });
  }
  return {
    testNumber,
    test,
    latestEventTime,
    // The rule runs one time, one second after the latest event. The events keep their times.
    timeframeEnd: new Date(latestEventTime + 1000).toISOString(),
    eventMappings,
    indicatorDocuments,
    indicatorMappings,
    warnings,
  };
};

/** A group of tests that share one temporary index (and one indicator index). */
interface TestIndexGroup {
  tests: PreparedTest[];
  eventMappings: MappingTypeMapping;
  indicatorMappings: MappingTypeMapping;
}

/** Puts up to 100 tests in each group. A test with a field type conflict is not grouped. */
const groupTests = (
  tests: PreparedTest[]
): { groups: TestIndexGroup[]; ungrouped: PreparedTest[] } => {
  const groups: TestIndexGroup[] = [];
  const ungrouped: PreparedTest[] = [];
  let group: TestIndexGroup | undefined;
  for (const test of tests) {
    if (!group || group.tests.length >= MAX_TESTS_PER_INDEX) {
      group = {
        tests: [],
        eventMappings: { properties: {} },
        indicatorMappings: { properties: {} },
      };
      groups.push(group);
    }
    const eventMappings = structuredClone(group.eventMappings);
    const indicatorMappings = structuredClone(group.indicatorMappings);
    if (
      mergeTestIndexMappings(eventMappings, test.eventMappings) &&
      (!test.indicatorMappings || mergeTestIndexMappings(indicatorMappings, test.indicatorMappings))
    ) {
      group.tests.push(test);
      group.eventMappings = { ...eventMappings, runtime: test.eventMappings.runtime };
      group.indicatorMappings = indicatorMappings;
    } else {
      ungrouped.push(test);
    }
  }
  return { groups: groups.filter((item) => item.tests.length > 0), ungrouped };
};

/** The temporary indices of one test alone: for a field type conflict with other tests. */
const createOwnIndices = async (
  { internalEsClient: esClient, isServerless, spaceId, rule }: RuleTestRunDeps,
  { testNumber, test, eventMappings, indicatorDocuments, indicatorMappings }: PreparedTest,
  created: string[]
): Promise<TestIndices | RejectedDocuments> => {
  const testIndex = getTestIndexName(spaceId);
  created.push(testIndex);
  const { rejected } = await createTestIndex({
    esClient,
    isServerless,
    index: testIndex,
    mappings: eventMappings,
    tests: [{ testNumber, documents: test.events }],
  });
  const rejectedEvents = rejected.get(testNumber);
  if (rejectedEvents) {
    return { kind: 'event', messages: rejectedEvents };
  }
  if (rule.type !== 'threat_match' || !indicatorMappings) {
    return { testIndex, indicatorIndex: undefined };
  }
  const indicatorIndex = getTestIndicatorIndexName(testIndex);
  created.push(indicatorIndex);
  const { rejected: rejectedIndicators } = await createTestIndex({
    esClient,
    isServerless,
    index: indicatorIndex,
    mappings: indicatorMappings,
    tests: [{ testNumber, documents: indicatorDocuments }],
    kind: 'indicator',
  });
  const rejectedIndicatorMessages = rejectedIndicators.get(testNumber);
  return rejectedIndicatorMessages
    ? { kind: 'indicator', messages: rejectedIndicatorMessages }
    : { testIndex, indicatorIndex };
};

/**
 * Creates the temporary indices of a run: one event index (and one indicator index for
 * indicator match rules) for each group of up to 100 tests, with one filtered alias for each
 * test. A test with a field type conflict, or with documents that the shared index does not
 * accept, gets its own index, as a run of one test. Adds the names to `created` at once, so the
 * caller deletes them after an error too.
 */
const createRunIndices = async (
  deps: RuleTestRunDeps,
  tests: PreparedTest[],
  created: string[]
): Promise<Map<number, TestIndices | RejectedDocuments>> => {
  const { internalEsClient: esClient, isServerless, spaceId, rule } = deps;
  const isIndicatorMatch = rule.type === 'threat_match';
  const indicesByTest = new Map<number, TestIndices | RejectedDocuments>();
  const { groups, ungrouped } = groupTests(tests);
  const ownIndex: PreparedTest[] = [...ungrouped];

  for (const group of groups) {
    const eventIndex = getTestIndexName(spaceId);
    created.push(eventIndex);
    const { rejected } = await createTestIndex({
      esClient,
      isServerless,
      index: eventIndex,
      mappings: group.eventMappings,
      tests: group.tests.map(({ testNumber, test }) => ({ testNumber, documents: test.events })),
    });
    const indicatorIndex = isIndicatorMatch ? getTestIndicatorIndexName(eventIndex) : undefined;
    if (indicatorIndex) {
      created.push(indicatorIndex);
      const { rejected: rejectedIndicators } = await createTestIndex({
        esClient,
        isServerless,
        index: indicatorIndex,
        mappings: group.indicatorMappings,
        tests: group.tests.map(({ testNumber, indicatorDocuments }) => ({
          testNumber,
          documents: indicatorDocuments,
        })),
        kind: 'indicator',
      });
      rejectedIndicators.forEach((_, testNumber) => rejected.set(testNumber, []));
    }
    // A rejected document can come from a field type of another test: retry in an own index.
    const accepted = group.tests.filter(({ testNumber }) => !rejected.has(testNumber));
    ownIndex.push(...group.tests.filter(({ testNumber }) => rejected.has(testNumber)));
    await addTestAliases(esClient, [
      ...accepted.map(({ testNumber, test }) => ({
        index: eventIndex,
        testNumber,
        documentsCount: test.events.length,
      })),
      ...(indicatorIndex
        ? accepted.map(({ testNumber, indicatorDocuments }) => ({
            index: indicatorIndex,
            testNumber,
            documentsCount: indicatorDocuments.length,
          }))
        : []),
    ]);
    for (const { testNumber } of accepted) {
      indicesByTest.set(testNumber, {
        testIndex: getTestAliasName(eventIndex, testNumber),
        indicatorIndex: indicatorIndex ? getTestAliasName(indicatorIndex, testNumber) : undefined,
      });
    }
  }

  for (const prepared of ownIndex.sort((a, b) => a.testNumber - b.testNumber)) {
    indicesByTest.set(prepared.testNumber, await createOwnIndices(deps, prepared, created));
  }
  return indicesByTest;
};

const isRejected = (value: TestIndices | RejectedDocuments): value is RejectedDocuments =>
  'messages' in value;

/** Runs the rule one time on the documents of one test, and explains the result. */
const runPreparedTest = async (
  deps: RuleTestRunDeps,
  prepared: PreparedTest,
  { testIndex, indicatorIndex }: TestIndices
): Promise<RuleTestResult> => {
  const { rule, spaceId, internalEsClient, runPreview, logger } = deps;
  const {
    testNumber,
    test: { expected, events, indicators = [] },
    timeframeEnd,
    latestEventTime,
  } = prepared;
  const messages = {
    errors: [] as string[],
    warnings: [...prepared.warnings],
    executedAt: new Date().toISOString(),
  };
  const { errors, warnings } = messages;
  const result = (
    status: RuleTestResult['status'],
    reason: string,
    alertsCount?: number,
    alerts?: RuleTestAlert[]
  ) => buildResult(deps, messages, status, reason, alertsCount, alerts);

  let body: RulePreviewRequestBody;
  try {
    body = buildTestPreviewBody({
      rule,
      testIndex,
      indicatorIndex,
      timeframeEnd,
      changedExceptions: deps.changedExceptions,
    });
  } catch (error) {
    if (error instanceof RuleTestBuildError) {
      return result('error', error.message);
    }
    throw error;
  }

  let previewId: string | undefined;
  try {
    const changedExceptionsQuery = deps.changedExceptions?.filter?.query;
    if (rule.type === 'esql' && changedExceptionsQuery) {
      // An ES|QL rule takes no filters. The events that the exceptions match leave the index.
      // The alias of the test limits the delete to the events of this test.
      await internalEsClient.deleteByQuery({
        index: testIndex,
        query: changedExceptionsQuery,
        refresh: true,
        conflicts: 'proceed',
      });
      warnings.push(i18n.ESQL_CHANGED_EXCEPTIONS);
    }

    const preview = await runPreview(body);
    previewId = preview.previewId;
    preview.logs.forEach((log) => {
      errors.push(...log.errors);
      warnings.push(...log.warnings);
    });
    if (preview.isAborted) {
      return result('error', i18n.RUN_TIMED_OUT);
    }
    if (!previewId || errors.length) {
      return result('error', i18n.RUN_FAILED);
    }

    const { count, suppressedCount, alerts } = await readPreviewAlerts(deps, previewId);
    const passed = isPassed(expected, count);
    const explanation = await explainResult({
      rule,
      previewBody: body,
      testIndex,
      testNumber,
      indicatorIndex,
      previewId,
      previewIndex: `${DEFAULT_PREVIEW_INDEX}-${spaceId}`,
      events,
      indicators,
      esClient: deps.currentUserEsClient,
      runTime: latestEventTime + 1000,
      expected,
      alertsCount: count,
      suppressedCount,
      passed,
      loadExceptions: deps.loadExceptions,
      listClient: deps.listClient,
      logger,
    });
    return {
      ...result(passed ? 'passed' : 'failed', i18n.RESULT_REASON(count, expected), count, alerts),
      ...explanation,
    };
  } finally {
    if (previewId) {
      await deletePreviewAlerts(deps, previewId).catch((error) =>
        logger.warn(`Rule test: failed to delete preview alerts [${previewId}]: ${error.message}`)
      );
    }
  }
};

/** Calls of a run of tests, for a response that streams the results. */
export interface RuleTestsRunListener {
  /** A test starts to run. The position is the position of the test in the run, from 0. */
  onTestStart?: (position: number) => void;
  /** A test has its result. */
  onTestResult?: (position: number, result: RuleTestResult) => void;
  /** True after the client stops the request. Tests that did not start do not run. */
  isCancelled?: () => boolean;
}

/**
 * Runs the rule one time for each test, on the events of the test, and compares the number of
 * alerts with the expected result. The tests of a run share one temporary index (100 tests or
 * less), and each test reads its own filtered alias. Real data and real alerts do not change.
 * The results have the order of the tests.
 */
export const runRuleTests = async (
  deps: RuleTestRunDeps,
  tests: RuleTestDraft[],
  { onTestStart, onTestResult, isCancelled }: RuleTestsRunListener = {}
): Promise<RuleTestResult[]> => {
  const { internalEsClient, logger, rule, username } = deps;
  // The cleanup of indices from runs that did not finish does not delay this run.
  deleteStaleTestIndices(internalEsClient).catch((error) =>
    logger.debug(`Rule test: the cleanup of old temporary indices failed: ${error.message}`)
  );
  const results: RuleTestResult[] = new Array(tests.length);
  const finish = (position: number, result: RuleTestResult) => {
    results[position] = result;
    onTestResult?.(position, result);
  };
  const failed = (error: Error) => {
    logger.warn(`Rule test: the run failed: ${error.message}`);
    return buildErrorResult(rule, username, i18n.RUN_FAILED_WITH(error.message));
  };

  const prepared: PreparedTest[] = [];
  await Promise.all(
    tests.map(async (test, position) => {
      const preparation = await prepareTest(deps, test, position + 1).catch(failed);
      if ('status' in preparation) {
        finish(position, preparation);
      } else {
        prepared.push(preparation);
      }
    })
  );
  prepared.sort((a, b) => a.testNumber - b.testNumber);

  const created: string[] = [];
  try {
    let indicesByTest: Map<number, TestIndices | RejectedDocuments>;
    try {
      indicesByTest = await createRunIndices(deps, prepared, created);
    } catch (error) {
      prepared.forEach(({ testNumber }) => finish(testNumber - 1, failed(error)));
      return results;
    }
    logger.debug(
      `Rule test: ${tests.length} tests, ${created.length} temporary indices for this run`
    );
    // The runs share the limit of parallel runs of this Kibana process.
    await Promise.all(
      prepared.map((test) =>
        runLimit(async () => {
          const position = test.testNumber - 1;
          const indices = indicesByTest.get(test.testNumber);
          if (!indices) {
            finish(position, failed(new Error('No temporary index')));
            return;
          }
          if (isRejected(indices)) {
            finish(
              position,
              buildResult(
                deps,
                {
                  errors: indices.messages,
                  warnings: test.warnings,
                  executedAt: new Date().toISOString(),
                },
                'error',
                indices.kind === 'indicator'
                  ? i18n.INDICATORS_REJECTED(indices.messages.length)
                  : i18n.EVENTS_REJECTED(indices.messages.length)
              )
            );
            return;
          }
          if (isCancelled?.()) {
            finish(position, buildErrorResult(rule, username, i18n.RUN_CANCELLED));
            return;
          }
          onTestStart?.(position);
          finish(position, await runPreparedTest(deps, test, indices).catch(failed));
        })
      )
    );
    return results;
  } finally {
    for (const index of created) {
      await deleteTestIndex(internalEsClient, index).catch((error) =>
        logger.warn(`Rule test: failed to delete the temporary index [${index}]: ${error.message}`)
      );
    }
  }
};
