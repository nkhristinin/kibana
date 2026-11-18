/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { ElasticsearchClient } from '@kbn/core/server';
import {
  ALERT_BUILDING_BLOCK_TYPE,
  ALERT_RULE_RULE_ID,
  ALERT_WORKFLOW_REASON,
  ALERT_WORKFLOW_STATUS,
  ALERT_WORKFLOW_STATUS_UPDATED_AT,
} from '@kbn/rule-data-utils';
import { DEFAULT_ALERTS_INDEX } from '../../../../../../common/constants';
import type { RuleResponse } from '../../../../../../common/api/detection_engine/model/rule_schema';
import type { RuleTestEvent } from '../../../../../../common/api/detection_engine/rule_tests';
import { getRuleTestFields } from '../../../../../../common/detection_engine/rule_tests/utils';
import { DECISION_REASONS, DECISIONS_MAX_AGE, MAX_NEW_CASES_PER_RULE } from './constants';
import type { RuleTestCase } from './test_case';
import { getAlertCase, getEventsCase, isSameCase } from './test_case';

/** Alerts that an analyst closed as true or false positive, without the building blocks of sequences. */
const decisionFilters = (after: string | undefined) => ({
  filter: [
    { term: { [ALERT_WORKFLOW_STATUS]: 'closed' } },
    { terms: { [ALERT_WORKFLOW_REASON]: [...DECISION_REASONS] } },
    { range: { [ALERT_WORKFLOW_STATUS_UPDATED_AT]: { gte: after ?? DECISIONS_MAX_AGE } } },
  ],
  must_not: [{ exists: { field: ALERT_BUILDING_BLOCK_TYPE } }],
});

/**
 * The newest analyst decision on an alert of each rule. One search with a terms aggregation on
 * the `rule_id` of the alerts, from `after` or the last 90 days.
 */
export const findNewestDecisions = async ({
  esClient,
  spaceId,
  ruleIds,
  after,
}: {
  esClient: ElasticsearchClient;
  spaceId: string;
  ruleIds: string[];
  after: string | undefined;
}): Promise<Map<string, number>> => {
  if (ruleIds.length === 0) {
    return new Map();
  }
  const { filter, must_not: mustNot } = decisionFilters(after);
  const response = await esClient.search<
    unknown,
    { rules: { buckets: Array<{ key: string; newest: { value: number | null } }> } }
  >({
    index: `${DEFAULT_ALERTS_INDEX}-${spaceId}`,
    ignore_unavailable: true,
    allow_no_indices: true,
    size: 0,
    query: {
      bool: {
        filter: [...filter, { terms: { [ALERT_RULE_RULE_ID]: ruleIds } }],
        must_not: mustNot,
      },
    },
    aggs: {
      rules: {
        terms: { field: ALERT_RULE_RULE_ID, size: ruleIds.length },
        aggs: { newest: { max: { field: ALERT_WORKFLOW_STATUS_UPDATED_AT } } },
      },
    },
  });
  return new Map(
    (response.aggregations?.rules.buckets ?? []).flatMap(({ key, newest: { value } }) =>
      value == null ? [] : [[key, value] as const]
    )
  );
};

export interface NewDecisionCase {
  alert_id: string;
  decision: string;
  values: RuleTestCase;
}

/** Alerts read for one rule. A rule with more new decisions is checked on the newest ones. */
const MAX_DECISIONS_READ = 50;

/**
 * The alerts of the rule that analysts closed after `after`, with values of the rule fields that
 * no test has. One alert for each case.
 */
export const findNewDecisionCases = async ({
  esClient,
  spaceId,
  rule,
  after,
  testEvents,
}: {
  esClient: ElasticsearchClient;
  spaceId: string;
  rule: RuleResponse;
  after: string;
  testEvents: RuleTestEvent[][];
}): Promise<NewDecisionCase[]> => {
  const fields = getRuleTestFields(rule);
  if (fields.length === 0) {
    return [];
  }
  const { filter, must_not: mustNot } = decisionFilters(after);
  const response = await esClient.search({
    index: `${DEFAULT_ALERTS_INDEX}-${spaceId}`,
    ignore_unavailable: true,
    allow_no_indices: true,
    size: MAX_DECISIONS_READ,
    _source: false,
    fields: [...fields, ALERT_WORKFLOW_REASON],
    sort: [{ [ALERT_WORKFLOW_STATUS_UPDATED_AT]: { order: 'desc' } }],
    query: {
      bool: {
        filter: [...filter, { term: { [ALERT_RULE_RULE_ID]: rule.rule_id } }],
        must_not: mustNot,
      },
    },
  });
  const testCases = testEvents.map((events) => getEventsCase(fields, events));
  const newCases: NewDecisionCase[] = [];
  for (const hit of response.hits.hits) {
    const values = getAlertCase(fields, hit.fields);
    const isKnown =
      Object.keys(values).length === 0 ||
      [...testCases, ...newCases.map((newCase) => newCase.values)].some((known) =>
        isSameCase(values, known)
      );
    if (hit._id && !isKnown) {
      newCases.push({
        alert_id: hit._id,
        decision: String([hit.fields?.[ALERT_WORKFLOW_REASON]].flat()[0] ?? ''),
        values,
      });
    }
    if (newCases.length >= MAX_NEW_CASES_PER_RULE) {
      break;
    }
  }
  return newCases;
};
