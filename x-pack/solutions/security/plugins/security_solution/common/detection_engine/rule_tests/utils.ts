/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { getKqlFieldNamesFromExpression } from '@kbn/es-query';
import { getIndexPatternFromESQLQuery } from '@kbn/esql-utils';
import { computeIsESQLQueryAggregating } from '@kbn/securitysolution-utils';
import type { RuleResponse } from '../../api/detection_engine/model/rule_schema';

type RuleType = RuleResponse['type'];

/**
 * Rule types that tests support. Machine learning rules read anomalies through the ML API,
 * so a test cannot give them events.
 */
const RULE_TEST_SUPPORTED_RULE_TYPES: ReadonlySet<RuleType> = new Set<RuleType>([
  'query',
  'saved_query',
  'eql',
  'esql',
  'threshold',
  'threat_match',
  'new_terms',
]);

/** Indicators get this time field. The threat query of the rule compares it with the run time. */
export const INDICATOR_TIMESTAMP_FIELD = '@timestamp';

/** The age of a new indicator at the run, in days. */
export const DEFAULT_INDICATOR_DAYS_BEFORE_RUN = 1;

export const isRuleTypeSupportedByTests = (type: RuleType): boolean =>
  RULE_TEST_SUPPORTED_RULE_TYPES.has(type);

/**
 * Threshold alerts and aggregating ES|QL alerts are built from aggregation results,
 * so they do not keep links to their source events.
 */
export const canRuleAlertsGiveSourceEvents = (rule: RuleResponse): boolean => {
  if (rule.type === 'threshold') {
    return false;
  }
  if (rule.type === 'esql') {
    return !computeIsESQLQueryAggregating(rule.query);
  }
  return true;
};

/**
 * The fields that the rule uses as the event time, in the order that the rule reads them.
 */
export const getRuleTimestampFields = (rule: RuleResponse): string[] => {
  const override = 'timestamp_override' in rule ? rule.timestamp_override : undefined;
  if (!override) {
    return ['@timestamp'];
  }
  const fallbackDisabled =
    'timestamp_override_fallback_disabled' in rule && rule.timestamp_override_fallback_disabled;
  return fallbackDisabled ? [override] : [override, '@timestamp'];
};

/** Index patterns that the rule reads in production. */
export const getRuleIndexPatterns = (rule: RuleResponse): string[] => {
  if (rule.type === 'esql') {
    return getIndexPatternFromESQLQuery(rule.query)
      .split(',')
      .map((pattern) => pattern.trim())
      .filter(Boolean);
  }
  return 'index' in rule && rule.index ? rule.index : [];
};

const getKqlFields = (query: string | undefined, language: string | undefined): string[] => {
  if (!query || language !== 'kuery') {
    return [];
  }
  try {
    return getKqlFieldNamesFromExpression(query);
  } catch (error) {
    return [];
  }
};

const getQueryFields = (rule: RuleResponse): string[] =>
  'query' in rule && 'language' in rule ? getKqlFields(rule.query, rule.language) : [];

/** The event category of an EQL query, when all steps of the query use one category. */
export const getEqlEventCategory = (rule: RuleResponse): string | undefined => {
  if (rule.type !== 'eql') {
    return undefined;
  }
  const categories = new Set(
    [...rule.query.matchAll(/(?:^|\[)\s*([a-z_]+)\s+where\b/gi)]
      .map((match) => match[1].toLowerCase())
      .filter((category) => category !== 'any')
  );
  return categories.size === 1 ? [...categories][0] : undefined;
};

/**
 * The fields that the rule uses: required fields (or the fields of a KQL query when the rule
 * has no required fields), threshold fields and suppression fields. The test editor shows them
 * first in each event.
 */
export const getRuleTestFields = (rule: RuleResponse): string[] => {
  const fields = new Set<string>();
  rule.required_fields?.forEach(({ name }) => fields.add(name));
  if (fields.size === 0) {
    getQueryFields(rule).forEach((field) => fields.add(field));
  }
  if (rule.type === 'eql' && !fields.has('event.category')) {
    fields.add('event.category');
  }
  if (rule.type === 'threshold') {
    [rule.threshold.field].flat().forEach((field) => fields.add(field));
  }
  if (rule.type === 'threat_match') {
    rule.threat_mapping.forEach(({ entries }) => entries.forEach(({ field }) => fields.add(field)));
  }
  if (rule.type === 'new_terms') {
    rule.new_terms_fields.forEach((field) => fields.add(field));
  }
  if ('alert_suppression' in rule && rule.alert_suppression) {
    const groupBy = 'group_by' in rule.alert_suppression ? rule.alert_suppression.group_by : [];
    groupBy?.forEach((field) => fields.add(field));
  }
  getRuleTimestampFields(rule).forEach((field) => fields.delete(field));
  return [...fields].filter((field) => !field.includes('*'));
};

/**
 * The fields of an indicator that an indicator match rule uses: the indicator fields of
 * the threat mapping and the fields of the threat query.
 */
export const getRuleIndicatorFields = (rule: RuleResponse): string[] => {
  if (rule.type !== 'threat_match') {
    return [];
  }
  const fields = new Set<string>();
  rule.threat_mapping.forEach(({ entries }) => entries.forEach(({ value }) => fields.add(value)));
  getKqlFields(rule.threat_query, rule.threat_language ?? 'kuery').forEach((field) =>
    fields.add(field)
  );
  fields.delete(INDICATOR_TIMESTAMP_FIELD);
  return [...fields].filter((field) => !field.includes('*'));
};

/** Reads a value from a document that has nested objects, dotted keys, or both. */
export const getDocumentValue = (doc: Record<string, unknown>, path: string): unknown => {
  if (path in doc) {
    return doc[path];
  }
  const segments = path.split('.');
  for (let i = 1; i < segments.length; i++) {
    const child = doc[segments.slice(0, i).join('.')];
    if (child && typeof child === 'object' && !Array.isArray(child)) {
      const value = getDocumentValue(child as Record<string, unknown>, segments.slice(i).join('.'));
      if (value !== undefined) {
        return value;
      }
    }
  }
  return undefined;
};

/** "1-3, 5, 7-9": event positions in order, with runs of consecutive positions as ranges. */
export const formatPositions = (positions: number[]): string => {
  const sorted = [...new Set(positions)].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  sorted.forEach((position, index) => {
    const next = sorted[index + 1];
    if (next === position + 1) {
      return;
    }
    parts.push(start === position ? String(position) : `${start}-${position}`);
    start = next;
  });
  return parts.join(', ');
};

/** Milliseconds in one day, for the age of threat indicators. */
export const DAY_MS = 24 * 60 * 60 * 1000;

/** The most days before the run for a threat indicator. */
export const MAX_INDICATOR_DAYS_BEFORE_RUN = 3650;

/**
 * Reads a time value of a document: an ISO date text, or a number of milliseconds since the epoch
 * (Elasticsearch accepts both for date fields). Returns undefined for other values.
 */
export const parseTime = (value: unknown): number | undefined => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    return undefined;
  }
  const time = /^\d+$/.test(value.trim()) ? Number(value) : Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
};

/** The whole days between a time and a later time, for the age of an indicator. */
export const getDaysBefore = (time: number | undefined, laterTime: number): number => {
  if (time == null || Number.isNaN(laterTime)) {
    return DEFAULT_INDICATOR_DAYS_BEFORE_RUN;
  }
  return Math.min(
    MAX_INDICATOR_DAYS_BEFORE_RUN,
    Math.max(0, Math.round((laterTime - time) / DAY_MS))
  );
};
