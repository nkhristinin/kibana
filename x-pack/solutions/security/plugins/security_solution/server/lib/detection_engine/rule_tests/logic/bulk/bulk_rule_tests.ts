/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { uniq } from 'lodash';
import type { RulesClient } from '@kbn/alerting-plugin/server';
import { transformError } from '@kbn/securitysolution-es-utils';
import type {
  RuleTestResult,
  RuleTestsBulkCounts,
  RuleTestsBulkRuleFilter,
  RuleTestsBulkRuleResult,
  RunBulkRuleTestsBatchRequestBody,
  RunBulkRuleTestsBatchResponse,
  SelectBulkRuleTestsRulesResponse,
} from '../../../../../../common/api/detection_engine/rule_tests';
import type { RuleResponse } from '../../../../../../common/api/detection_engine/model/rule_schema';
import { isRuleTypeSupportedByTests } from '../../../../../../common/detection_engine/rule_tests/utils';
import { fetchRulesByQueryOrIds } from '../../../rule_management/api/rules/bulk_actions/fetch_rules_by_query_or_ids';
import { getRuleByRuleId } from '../../../rule_management/logic/detection_rules_client/methods/get_rule_by_rule_id';
import type { RuleTestsClient } from '../rule_tests_client';
import type { RunRuleTestsListener, RunRuleTestsRequestDeps } from '../run_rule_tests_request';
import { runRuleTestsRequest } from '../run_rule_tests_request';

/** A bulk run selects this number of rules or less, like the other bulk actions of the rules table. */
export const MAX_BULK_RULE_TESTS_RULES = 10_000;

const toGapParams = ({
  gaps_range_start: start,
  gaps_range_end: end,
  gap_fill_statuses: gapFillStatuses,
}: RuleTestsBulkRuleFilter) =>
  start && end && gapFillStatuses && gapFillStatuses.length > 0
    ? { gapRange: { start, end }, gapFillStatuses }
    : { gapRange: undefined, gapFillStatuses: undefined };

/**
 * The `rule_id` of each rule of the filter that has tests and a rule type that tests support.
 * The other rules of the filter are counted as skipped.
 */
export const selectBulkRuleTestsRules = async ({
  rulesClient,
  testsClient,
  filter,
}: {
  rulesClient: RulesClient;
  testsClient: RuleTestsClient;
  filter: RuleTestsBulkRuleFilter;
}): Promise<SelectBulkRuleTestsRulesResponse> => {
  const { results, errors } = await fetchRulesByQueryOrIds({
    rulesClient,
    query: filter.query !== '' ? filter.query : undefined,
    ids: filter.ids,
    maxRules: MAX_BULK_RULE_TESTS_RULES,
    ...toGapParams(filter),
    schedulerId: filter.gap_auto_fill_scheduler_id,
  });
  const supportedRuleIds = uniq(
    results
      .filter(({ result }) => isRuleTypeSupportedByTests(result.params.type))
      .map(({ result }) => result.params.ruleId)
  );
  const testCounts = await testsClient.countByRuleIds(supportedRuleIds);
  const ruleIds = supportedRuleIds.filter((ruleId) => testCounts.has(ruleId));
  return {
    rule_ids: ruleIds,
    total: ruleIds.length,
    skipped: results.length + errors.length - ruleIds.length,
  };
};

const countResults = (results: Array<RuleTestResult | null>) => ({
  tests: results.length,
  passed: results.filter((result) => result?.status === 'passed').length,
  failed: results.filter((result) => result?.status === 'failed').length,
  errors: results.filter((result) => result?.status === 'error').length,
});

const sum = (
  rules: RuleTestsBulkRuleResult[],
  field: 'tests' | 'passed' | 'failed' | 'errors'
): number => rules.reduce((total, rule) => total + rule[field], 0);

/** The result is of this bulk run: newer than its start, and for the current rule. */
const isResultOfBulkRun = (result: RuleTestResult | null, rule: RuleResponse, since: number) =>
  result != null &&
  Date.parse(result.executed_at) >= since &&
  result.rule_object_id === rule.id &&
  result.rule_revision === rule.revision;

const runRuleOfBatch = async ({
  deps,
  ruleId,
  storedResults,
  since,
  isCancelled,
}: {
  deps: RunRuleTestsRequestDeps;
  ruleId: string;
  storedResults: Array<RuleTestResult | null>;
  since: number;
  isCancelled: RunRuleTestsListener['isCancelled'];
}): Promise<RuleTestsBulkRuleResult> => {
  const rule = await getRuleByRuleId({ rulesClient: deps.rulesClient, ruleId });
  if (!rule) {
    return { rule_id: ruleId, status: 'not_found', tests: 0, passed: 0, failed: 0, errors: 0 };
  }
  // A retry of a batch, or a second batch with this rule: the tests do not run again.
  if (
    storedResults.length > 0 &&
    storedResults.every((result) => isResultOfBulkRun(result, rule, since))
  ) {
    return { rule_id: ruleId, status: 'already_ran', ...countResults(storedResults) };
  }
  try {
    const { results } = await runRuleTestsRequest(deps, { rule_id: ruleId }, { isCancelled });
    return { rule_id: ruleId, status: 'ran', ...countResults(results.map(({ result }) => result)) };
  } catch (error) {
    return {
      rule_id: ruleId,
      status: 'error',
      tests: storedResults.length,
      passed: 0,
      failed: 0,
      errors: storedResults.length,
      message: transformError(error).message,
    };
  }
};

/**
 * Runs all tests of each rule, one rule after the other, and stores the results. A rule whose
 * tests have results of this bulk run (newer than `since`, for the current rule revision) does
 * not run again. After a cancel, the rules that did not start are not in the response.
 */
export const runBulkRuleTestsBatch = async (
  deps: RunRuleTestsRequestDeps,
  testsClient: RuleTestsClient,
  { rule_ids: ruleIds, since }: RunBulkRuleTestsBatchRequestBody,
  isCancelled: () => boolean
): Promise<RunBulkRuleTestsBatchResponse> => {
  const sinceTime = Date.parse(since);
  const storedResults = await testsClient.findLastResultsByRuleIds(ruleIds);
  const rules: RuleTestsBulkRuleResult[] = [];
  for (const ruleId of uniq(ruleIds)) {
    if (isCancelled()) {
      break;
    }
    rules.push(
      await runRuleOfBatch({
        deps,
        ruleId,
        storedResults: storedResults.get(ruleId) ?? [],
        since: sinceTime,
        isCancelled,
      })
    );
  }
  // The tests of a rule that failed to run count as errors.
  const counts: RuleTestsBulkCounts = {
    rules: rules.filter(({ status }) => status === 'ran' || status === 'already_ran').length,
    tests: sum(rules, 'tests'),
    passed: sum(rules, 'passed'),
    failed: sum(rules, 'failed'),
    errors: sum(rules, 'errors'),
  };
  return { rules, counts };
};
