/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { createHash } from 'crypto';
import { pick } from 'lodash';
import type {
  RuleCreateProps,
  RuleResponse,
} from '../../../../../common/api/detection_engine/model/rule_schema';

/**
 * A changed rule from the rule edit form, on top of the saved rule. The saved rule gives the
 * ID, the revision and the fields that the form does not send.
 */
export const mergeChangedRule = (saved: RuleResponse, changed: RuleCreateProps): RuleResponse =>
  ({
    ...saved,
    ...changed,
    id: saved.id,
    rule_id: saved.rule_id,
    revision: saved.revision,
  } as RuleResponse);

/**
 * The fields that decide which alerts a rule makes. Other fields (name, severity, tags and more)
 * do not change the result of a test.
 */
const DETECTION_FIELDS = [
  'type',
  'language',
  'query',
  'filters',
  'index',
  'data_view_id',
  'saved_id',
  'from',
  'max_signals',
  'timestamp_override',
  'timestamp_override_fallback_disabled',
  'event_category_override',
  'tiebreaker_field',
  'timestamp_field',
  'threshold',
  'threat_query',
  'threat_language',
  'threat_index',
  'threat_filters',
  'threat_mapping',
  'threat_indicator_path',
  'new_terms_fields',
  'history_window_start',
  'alert_suppression',
  'exceptions_list',
  'machine_learning_job_id',
  'anomaly_threshold',
];

const sortKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, sortKeys(item)])
    );
  }
  return value;
};

/**
 * A hash of the detection logic of a rule. The rule edit page runs the tests on the form, saves
 * the rule, and then stores the results only when the saved rule has the same hash.
 */
export const getRuleFingerprint = (rule: RuleResponse): string =>
  createHash('sha256')
    .update(JSON.stringify(sortKeys(pick(rule, DETECTION_FIELDS))))
    .digest('hex');
