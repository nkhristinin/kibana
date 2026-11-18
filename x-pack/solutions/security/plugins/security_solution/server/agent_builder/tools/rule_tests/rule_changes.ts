/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { RulesClient } from '@kbn/alerting-plugin/server';
import type { RuleResponse } from '../../../../common/api/detection_engine/model/rule_schema';
import { getHistoryForRule } from '../../../lib/detection_engine/rule_management/logic/detection_rules_client/methods/get_history_for_rule';

/** The rule fields that decide what the rule detects. A change of these fields can need a test. */
const DETECTION_FIELDS = [
  'type',
  'language',
  'query',
  'saved_id',
  'index',
  'data_view_id',
  'filters',
  'event_category_override',
  'timestamp_field',
  'tiebreaker_field',
  'threshold',
  'threat_query',
  'threat_index',
  'threat_filters',
  'threat_mapping',
  'threat_indicator_path',
  'new_terms_fields',
  'history_window_start',
  'anomaly_threshold',
  'machine_learning_job_id',
  'alert_suppression',
  'exceptions_list',
] as const;

const MAX_HISTORY_ITEMS = 50;
const MAX_VALUE_LENGTH = 1_000;

export interface RuleChange {
  date: string;
  author?: string;
  action: string;
  /** The detection fields that changed, with the value before and after the change. */
  changes: Array<{ field: string; before: string | null; after: string | null }>;
}

/** Applies a JSON merge patch (RFC 7396): the history keeps the old values of a change in one. */
const applyMergePatch = (target: unknown, patch: unknown): unknown => {
  if (patch === null) {
    return undefined;
  }
  if (typeof patch !== 'object' || Array.isArray(patch)) {
    return patch;
  }
  const base: Record<string, unknown> =
    target && typeof target === 'object' && !Array.isArray(target)
      ? { ...(target as Record<string, unknown>) }
      : {};
  Object.entries(patch as Record<string, unknown>).forEach(([key, value]) => {
    if (value === null) {
      delete base[key];
    } else {
      base[key] = applyMergePatch(base[key], value);
    }
  });
  return base;
};

const formatValue = (value: unknown): string | null => {
  if (value === undefined || value === null) {
    return null;
  }
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}...` : text;
};

/**
 * The changes of the detection fields of a rule, oldest first, from the rule change history
 * (the "Version history" of the rule details page). A note says when the history is not
 * available or not complete.
 */
export const getRuleChanges = async ({
  rulesClient,
  rule,
}: {
  rulesClient: RulesClient;
  rule: RuleResponse;
}): Promise<{ changes: RuleChange[]; note?: string }> => {
  try {
    const history = await getHistoryForRule({
      rulesClient,
      ruleId: rule.id,
      perPage: MAX_HISTORY_ITEMS,
    });
    if (history.total === 0) {
      return { changes: [], note: 'No change history is recorded for this rule.' };
    }
    const changes = history.items
      .map((item): RuleChange => {
        const after = item.rule as Record<string, unknown>;
        const oldValues = (item.old_values ?? {}) as Record<string, unknown>;
        return {
          date: item.timestamp,
          ...(item.user?.name ? { author: item.user.name } : {}),
          action: item.action,
          changes: DETECTION_FIELDS.filter((field) => field in oldValues).map((field) => ({
            field,
            before: formatValue(applyMergePatch(after[field], oldValues[field])),
            after: formatValue(after[field]),
          })),
        };
      })
      .filter(({ action, changes: fields }) => action === 'rule_create' || fields.length > 0)
      .reverse();
    const notes = [
      ...(history.total > MAX_HISTORY_ITEMS
        ? [`Only the last ${MAX_HISTORY_ITEMS} of ${history.total} changes are read.`]
        : []),
      ...(history.tracking_started_at && rule.created_at < history.tracking_started_at
        ? [`Changes before ${history.tracking_started_at} are not recorded.`]
        : []),
    ];
    return { changes, ...(notes.length ? { note: notes.join(' ') } : {}) };
  } catch (error) {
    return {
      changes: [],
      note: `The change history of this rule is not available: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
};
