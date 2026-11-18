/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { estypes } from '@elastic/elasticsearch';
import type { ElasticsearchClient } from '@kbn/core/server';
import {
  ALERT_BUILDING_BLOCK_TYPE,
  ALERT_RULE_RULE_ID,
  ALERT_WORKFLOW_REASON,
  ALERT_WORKFLOW_STATUS,
} from '@kbn/rule-data-utils';
import { DEFAULT_ALERTS_INDEX } from '../../../../common/constants';
import type { RuleResponse } from '../../../../common/api/detection_engine/model/rule_schema';
import { getRuleTestFields } from '../../../../common/detection_engine/rule_tests/utils';

/** The alerts of the last 90 days. */
const ALERTS_AGE = 'now-90d';
/** The rule fields that make one case: alerts with the same values are one case. */
const MAX_CASE_FIELDS = 6;
/** Buckets of the composite aggregation. A field with many values gives one bucket per value. */
const MAX_BUCKETS = 500;

export type CloseReason = 'true_positive' | 'false_positive' | 'benign_positive';

export const ALL_REASONS: CloseReason[] = ['true_positive', 'false_positive', 'benign_positive'];

export const REASON_LABEL: Readonly<Record<CloseReason, string>> = {
  true_positive: 'True positive',
  false_positive: 'False positive',
  benign_positive: 'Benign positive',
};

/** One case of closed alerts: the close reason and the values of the rule fields. */
export interface AlertCase {
  reason: CloseReason;
  /** The latest alert of the case. */
  alertId: string;
  /** The values of the alert. A field with many values (for example process.args) has an array. */
  values: Array<{ field: string; value: unknown }>;
}

/** The rule fields that the alerts index can aggregate on. */
const getCaseFields = async (
  esClient: ElasticsearchClient,
  index: string,
  fields: string[]
): Promise<string[]> => {
  if (fields.length === 0) {
    return [];
  }
  const response = await esClient.fieldCaps({
    index,
    fields,
    ignore_unavailable: true,
    allow_no_indices: true,
  });
  return fields
    .filter((field) =>
      Object.values(response.fields[field] ?? {}).some(({ aggregatable }) => aggregatable)
    )
    .slice(0, MAX_CASE_FIELDS);
};

/**
 * The alerts of a rule that an analyst closed in the last 90 days, as cases. One search: a
 * composite aggregation on the close reason and the rule fields, with the latest alert of each
 * case. It does not read the alerts one by one.
 */
export const findAlertCases = async ({
  esClient,
  spaceId,
  rule,
  excludeAlertIds,
  extraFields = [],
}: {
  esClient: ElasticsearchClient;
  spaceId: string;
  rule: RuleResponse;
  /** Alerts that a test of the rule has already. */
  excludeAlertIds: string[];
  /** More fields for the cases, for example the fields of the exception items. */
  extraFields?: string[];
}): Promise<{
  caseFields: string[];
  cases: AlertCase[];
  /** The number of closed alerts of each decision, without the alerts of tests. */
  counts: Partial<Record<CloseReason, number>>;
}> => {
  const alertsIndex = `${DEFAULT_ALERTS_INDEX}-${spaceId}`;
  const caseFields = await getCaseFields(esClient, alertsIndex, [
    ...new Set([...extraFields, ...getRuleTestFields(rule)]),
  ]);
  const response = await esClient.search<
    unknown,
    {
      cases: {
        buckets: Array<{
          key: Record<string, unknown>;
          doc_count: number;
          latest: { hits: { hits: Array<estypes.SearchHit<unknown>> } };
        }>;
      };
      reasons: { buckets: Array<{ key: string; doc_count: number }> };
    }
  >({
    index: alertsIndex,
    size: 0,
    query: {
      bool: {
        filter: [
          { term: { [ALERT_RULE_RULE_ID]: rule.rule_id } },
          { term: { [ALERT_WORKFLOW_STATUS]: 'closed' } },
          { terms: { [ALERT_WORKFLOW_REASON]: ALL_REASONS } },
          { range: { '@timestamp': { gte: ALERTS_AGE } } },
        ],
        must_not: [
          // The building block alerts of an EQL sequence. The sequence alert has the events.
          { exists: { field: ALERT_BUILDING_BLOCK_TYPE } },
          ...(excludeAlertIds.length ? [{ ids: { values: excludeAlertIds } }] : []),
        ],
      },
    },
    aggs: {
      cases: {
        composite: {
          size: MAX_BUCKETS,
          sources: [
            { reason: { terms: { field: ALERT_WORKFLOW_REASON } } },
            ...caseFields.map((field, position) => ({
              [`field_${position}`]: { terms: { field, missing_bucket: true } },
            })),
          ],
        },
        aggs: {
          latest: {
            top_hits: {
              size: 1,
              sort: [{ '@timestamp': { order: 'desc' } }],
              _source: false,
              fields: caseFields,
            },
          },
        },
      },
      reasons: { terms: { field: ALERT_WORKFLOW_REASON, size: ALL_REASONS.length } },
    },
  });
  // A field with many values (for example process.args) puts one alert in many buckets: keep
  // one case for each alert, with the values of the alert itself.
  const seen = new Set<string>();
  const cases = (response.aggregations?.cases.buckets ?? []).flatMap(({ key, latest }) => {
    const hit = latest.hits.hits[0];
    if (!hit?._id || seen.has(hit._id)) {
      return [];
    }
    seen.add(hit._id);
    return [
      {
        reason: key.reason as CloseReason,
        alertId: hit._id,
        values: caseFields.map((field) => {
          const value = hit.fields?.[field];
          return { field, value: Array.isArray(value) && value.length === 1 ? value[0] : value };
        }),
      },
    ];
  });
  const counts = Object.fromEntries(
    (response.aggregations?.reasons.buckets ?? []).map(({ key, doc_count: count }) => [key, count])
  ) as Partial<Record<CloseReason, number>>;
  return { caseFields, cases, counts };
};
