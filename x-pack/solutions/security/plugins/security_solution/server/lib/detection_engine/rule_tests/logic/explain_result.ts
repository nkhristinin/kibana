/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import dateMath from '@kbn/datemath';
import type { ElasticsearchClient, Logger } from '@kbn/core/server';
import type { ListClient } from '@kbn/lists-plugin/server';
import { ALERT_RULE_UUID } from '@kbn/rule-data-utils';
import { computeIsESQLQueryAggregating, injectMetadataId } from '@kbn/securitysolution-utils';
import type { RuleResponse } from '../../../../../common/api/detection_engine/model/rule_schema';
import type { RulePreviewRequestBody } from '../../../../../common/api/detection_engine/rule_preview';
import type {
  RuleTestEvent,
  RuleTestEventCheck,
  RuleTestIndicator,
  RuleTestExceptionMatch,
  RuleTestExpected,
} from '../../../../../common/api/detection_engine/rule_tests';
import { ALERT_ANCESTORS } from '../../../../../common/field_maps/field_names';
import {
  formatPositions,
  getDocumentValue,
  getRuleTimestampFields,
  parseTime,
} from '../../../../../common/detection_engine/rule_tests/utils';
import { getQueryFilter } from '../../rule_types/utils/get_query_filter';
import { getTestDocumentId, getTestDocumentPosition } from './test_index';
import type { RuleExceptionItem } from './find_exception_matches';
import { findExceptionMatches } from './find_exception_matches';
import * as i18n from './translations';

const MAX_THRESHOLD_GROUPS = 5;
/** The most sentences of one kind, for example one sentence for each event. */
const MAX_SENTENCES = 10;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

interface ExplainResultParams {
  rule: RuleResponse;
  previewBody: RulePreviewRequestBody;
  /** The temporary index of the test: an alias with only the documents of the test. */
  testIndex: string;
  /** The number of the test in the run. The document IDs start with it. */
  testNumber: number;
  /** The indicator index of an indicator match rule. */
  indicatorIndex: string | undefined;
  previewId: string;
  /** The alias of the preview alerts of the space. */
  previewIndex: string;
  events: RuleTestEvent[];
  indicators: RuleTestIndicator[];
  /** Reads the temporary index as the current user. */
  esClient: ElasticsearchClient;
  /** The time of the rule run, in milliseconds. */
  runTime: number;
  expected: RuleTestExpected;
  alertsCount: number;
  /** The number of alerts that alert suppression merged into other alerts. */
  suppressedCount: number;
  passed: boolean;
  /** Reads the exception items of the rule. */
  loadExceptions: () => Promise<RuleExceptionItem[]>;
  /** Reads value lists for the exception items. Not set when the lists plugin is off. */
  listClient: ListClient | undefined;
  logger: Logger;
}

export interface ResultExplanation {
  event_checks?: RuleTestEventCheck[];
  indicator_checks?: RuleTestEventCheck[];
  explanation?: string[];
  exception_matches?: RuleTestExceptionMatch[];
}

const isSequence = (query: string) => /^\s*sequence\b/i.test(query);

/**
 * Returns the IDs of the test events that match the query of the rule alone, before rule
 * exceptions and alert suppression. Returns undefined when the rule cannot check one event alone.
 */
const findMatchingEventIds = async (
  { rule, previewBody, testIndex, events, esClient }: ExplainResultParams,
  notes: string[]
): Promise<Set<string> | undefined> => {
  const size = events.length;
  if (rule.type === 'eql') {
    if (isSequence(rule.query)) {
      notes.push(i18n.EXPLAIN_SEQUENCE);
      return undefined;
    }
    const response = await esClient.eql.search({
      index: testIndex,
      query: rule.query,
      size,
      ...(rule.event_category_override
        ? { event_category_field: rule.event_category_override }
        : {}),
      ...(rule.timestamp_field ? { timestamp_field: rule.timestamp_field } : {}),
      ...(rule.tiebreaker_field ? { tiebreaker_field: rule.tiebreaker_field } : {}),
    });
    return new Set((response.hits.events ?? []).map(({ _id: id }) => id ?? ''));
  }
  if (rule.type === 'esql' && previewBody.type === 'esql') {
    if (computeIsESQLQueryAggregating(rule.query)) {
      notes.push(i18n.EXPLAIN_AGGREGATING);
      return undefined;
    }
    const response = await esClient.esql.query({ query: injectMetadataId(previewBody.query) });
    const idColumn = response.columns.findIndex(({ name }) => name === '_id');
    // A query that drops `_id` gives no event IDs, so Kibana cannot say which events match.
    return idColumn < 0 ? undefined : new Set(response.values.map((row) => String(row[idColumn])));
  }
  if (
    (rule.type === 'query' ||
      rule.type === 'threshold' ||
      rule.type === 'saved_query' ||
      rule.type === 'threat_match' ||
      rule.type === 'new_terms') &&
    rule.query
  ) {
    const response = await esClient.search({
      index: testIndex,
      size,
      _source: false,
      query: getQueryFilter({
        query: rule.query,
        language: rule.language ?? 'kuery',
        filters: rule.filters ?? [],
        index: [testIndex],
        exceptionFilter: undefined,
      }),
    });
    return new Set(response.hits.hits.map(({ _id: id }) => id ?? ''));
  }
  return undefined;
};

const positionsText = (checks: RuleTestEventCheck[]) =>
  formatPositions(checks.map(({ position }) => position));

const toPosition = getTestDocumentPosition;

const valueText = (value: unknown): string =>
  [value]
    .flat()
    .map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item)))
    .join(', ');

/** "host.name WS-07, user.name x": the values of some fields of a document. */
const fieldValuesText = (source: Record<string, unknown>, fields: string[]): string =>
  fields
    .filter((field) => getDocumentValue(source, field) != null)
    .map((field) => `${field} ${valueText(getDocumentValue(source, field))}`)
    .join(', ');

const formatAge = (milliseconds: number): string => {
  if (milliseconds >= DAY_MS) {
    return i18n.AGE_DAYS(Math.round(milliseconds / DAY_MS));
  }
  if (milliseconds >= HOUR_MS) {
    return i18n.AGE_HOURS(Math.round(milliseconds / HOUR_MS));
  }
  return i18n.AGE_MINUTES(Math.max(1, Math.round(milliseconds / MINUTE_MS)));
};

/** Events that can make an alert: they match the query and are inside the look-back. */
const isCandidate = ({ matches_query: matches, in_lookback: inLookback }: RuleTestEventCheck) =>
  matches !== false && inLookback !== false;

interface IndicatorMatch {
  eventId: string;
  indicatorId: string;
  field: string;
  atomic: string;
}

/** Reads which indicator matched which event from the `threat.enrichments` of the preview alerts. */
const readIndicatorMatches = async ({
  esClient,
  previewIndex,
  previewId,
  events,
}: ExplainResultParams): Promise<IndicatorMatch[]> => {
  const response = await esClient.search<Record<string, unknown>>({
    index: previewIndex,
    size: events.length,
    _source: [ALERT_ANCESTORS, 'threat.enrichments'],
    query: { term: { [ALERT_RULE_UUID]: previewId } },
  });
  return response.hits.hits.flatMap(({ _source: source = {} }) => {
    const ancestors = [getDocumentValue(source, ALERT_ANCESTORS) ?? []].flat() as Array<{
      id?: string;
      depth?: number;
    }>;
    const eventId = ancestors.find(({ depth }) => depth === 0)?.id;
    const enrichments = [getDocumentValue(source, 'threat.enrichments') ?? []].flat() as Array<{
      matched?: { id?: string; field?: string; atomic?: unknown };
    }>;
    return enrichments.flatMap(({ matched }) =>
      eventId && matched?.id && matched.field
        ? [
            {
              eventId,
              indicatorId: matched.id,
              field: matched.field,
              atomic: valueText(matched.atomic),
            },
          ]
        : []
    );
  });
};

const toValues = (value: unknown): string[] =>
  [value ?? []]
    .flat()
    .map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item)));

/** An indicator that the threat query excludes, but that has a value of the event in a mapped field. */
const findExcludedIndicator = (
  rule: RuleResponse,
  source: Record<string, unknown>,
  indicators: RuleTestIndicator[],
  excluded: RuleTestEventCheck[]
): { position: number; value: string; indicatorField: string } | undefined => {
  if (rule.type !== 'threat_match') {
    return undefined;
  }
  const entries = rule.threat_mapping.flatMap(({ entries: items }) =>
    items.filter(({ negate }) => !negate)
  );
  for (const { position } of excluded) {
    for (const { field, value: indicatorField } of entries) {
      const eventValues = toValues(getDocumentValue(source, field));
      const indicatorValues = toValues(
        getDocumentValue(indicators[position - 1]._source, indicatorField)
      );
      const shared = eventValues.find((item) => indicatorValues.includes(item));
      if (shared != null) {
        return { position, value: `${field} ${shared}`, indicatorField };
      }
    }
  }
  return undefined;
};

/**
 * Indicator match: checks each indicator against the threat query of the rule, and says
 * which indicator matched which event, or which values of an event no indicator has.
 */
const explainIndicatorMatch = async (
  params: ExplainResultParams,
  checks: RuleTestEventCheck[],
  sentences: string[]
): Promise<RuleTestEventCheck[] | undefined> => {
  const { rule, indicatorIndex, indicators, events, esClient, suppressedCount, testNumber } =
    params;
  if (rule.type !== 'threat_match' || !indicatorIndex) {
    return undefined;
  }
  if (indicators.length === 0) {
    sentences.push(i18n.EXPLAIN_NO_INDICATORS);
    return undefined;
  }
  const response = await esClient.search({
    index: indicatorIndex,
    size: indicators.length,
    _source: false,
    query: getQueryFilter({
      query: rule.threat_query,
      language: rule.threat_language ?? 'kuery',
      filters: rule.threat_filters ?? [],
      index: [indicatorIndex],
      exceptionFilter: undefined,
    }),
  });
  const usableIds = new Set(response.hits.hits.map(({ _id: id }) => id ?? ''));
  const indicatorChecks = indicators.map((_, index) => ({
    position: index + 1,
    matches_query: usableIds.has(getTestDocumentId(testNumber, index)),
  }));
  const unusable = indicatorChecks.filter(({ matches_query: matches }) => !matches);
  if (unusable.length) {
    sentences.push(i18n.EXPLAIN_INDICATORS_NOT_MATCHING(positionsText(unusable), unusable.length));
  }

  const matches = await readIndicatorMatches(params);
  const mappingFields = [
    ...new Set(
      rule.threat_mapping.flatMap(({ entries }) =>
        entries.filter(({ negate }) => !negate).map(({ field }) => field)
      )
    ),
  ];
  const indicatorFieldOf = (field: string) =>
    rule.threat_mapping.flatMap(({ entries }) => entries).find((entry) => entry.field === field)
      ?.value ?? field;
  const candidates = checks.filter(isCandidate);
  const matched = candidates.filter(({ position }) =>
    matches.some(({ eventId }) => toPosition(eventId) === position)
  );
  matched.slice(0, MAX_SENTENCES).forEach(({ position }) => {
    const eventMatches = matches.filter(({ eventId }) => toPosition(eventId) === position);
    const [{ field, atomic }] = eventMatches;
    const indicatorPositions = [
      ...new Set(eventMatches.map(({ indicatorId }) => toPosition(indicatorId))),
    ].sort((a, b) => a - b);
    sentences.push(
      i18n.EXPLAIN_INDICATOR_MATCH(
        position,
        formatPositions(indicatorPositions),
        indicatorPositions.length,
        `${field} ${atomic}`,
        indicatorFieldOf(field)
      )
    );
  });
  // Alert suppression can merge the alerts of events, so an event without an alert can still match.
  if (suppressedCount === 0) {
    candidates
      .filter((check) => !matched.includes(check))
      .slice(0, MAX_SENTENCES)
      .forEach(({ position }) => {
        const source = events[position - 1]._source;
        const values = fieldValuesText(source, mappingFields);
        if (!values) {
          sentences.push(i18n.EXPLAIN_NO_MAPPING_FIELDS(position, mappingFields.join(', ')));
          return;
        }
        // An indicator that has the value, but that the threat query excludes, is the likely cause.
        const excluded = findExcludedIndicator(rule, source, indicators, unusable);
        sentences.push(
          excluded
            ? i18n.EXPLAIN_INDICATOR_EXCLUDED(
                position,
                excluded.position,
                excluded.value,
                excluded.indicatorField
              )
            : i18n.EXPLAIN_NO_INDICATOR_MATCH(position, values)
        );
      });
  }
  return indicatorChecks;
};

/**
 * New terms: says for each event in the run window whether its terms were seen in the history
 * window. The history window ends where the look-back of the run starts.
 */
const explainNewTerms = (
  { rule, events, runTime, suppressedCount }: ExplainResultParams,
  checks: RuleTestEventCheck[],
  eventTimes: Array<number | undefined>,
  sentences: string[]
) => {
  if (rule.type !== 'new_terms') {
    return;
  }
  const historyStart = dateMath
    .parse(rule.history_window_start, { forceNow: new Date(runTime) })
    ?.valueOf();
  if (historyStart == null) {
    return;
  }
  const termsOf = (position: number) =>
    rule.new_terms_fields
      .map((field) => valueText(getDocumentValue(events[position - 1]._source, field) ?? ''))
      .join('\u0000');
  const history = checks.filter(
    ({ in_history_window: inHistory, matches_query: matches }) => inHistory && matches !== false
  );
  const tooOld = checks.filter(
    ({ position, in_lookback: inLookback, in_history_window: inHistory }) => {
      const time = eventTimes[position - 1];
      return inLookback === false && !inHistory && time != null && time < historyStart;
    }
  );
  if (tooOld.length) {
    sentences.push(i18n.EXPLAIN_BEFORE_HISTORY(positionsText(tooOld), tooOld.length));
  }
  if (suppressedCount > 0) {
    return;
  }
  checks
    .filter(isCandidate)
    .slice(0, MAX_SENTENCES)
    .forEach(({ position }) => {
      const terms = fieldValuesText(events[position - 1]._source, rule.new_terms_fields);
      const seen = history.find((check) => termsOf(check.position) === termsOf(position));
      const seenTime = seen ? eventTimes[seen.position - 1] : undefined;
      sentences.push(
        seen && seenTime != null
          ? i18n.EXPLAIN_TERMS_SEEN(position, terms, formatAge(runTime - seenTime), seen.position)
          : i18n.EXPLAIN_TERMS_NEW(position, terms)
      );
    });
};

const explainThreshold = (
  rule: RuleResponse,
  events: RuleTestEvent[],
  checks: RuleTestEventCheck[]
): string[] => {
  if (rule.type !== 'threshold') {
    return [];
  }
  const fields = [rule.threshold.field].flat();
  const groups = new Map<string, number>();
  checks.forEach(({ position, matches_query: matches, in_lookback: inLookback }) => {
    if (matches && inLookback !== false) {
      const source = events[position - 1]._source;
      const key = fields.length
        ? fields
            .map((field) => `${field}: ${String(getDocumentValue(source, field) ?? '-')}`)
            .join(', ')
        : '*';
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
  });
  return [...groups.entries()]
    .slice(0, MAX_THRESHOLD_GROUPS)
    .map(([group, count]) => i18n.EXPLAIN_THRESHOLD_GROUP(group, count, rule.threshold.value));
};

const explainExceptions = async (
  {
    loadExceptions,
    listClient,
    esClient,
    testIndex,
    testNumber,
    events,
    logger,
  }: ExplainResultParams,
  checks: RuleTestEventCheck[],
  notes: string[]
): Promise<RuleTestExceptionMatch[]> => {
  if (!listClient) {
    return [];
  }
  const candidates = new Set(
    checks.filter(isCandidate).map(({ position }) => getTestDocumentId(testNumber, position - 1))
  );
  return findExceptionMatches({
    exceptions: await loadExceptions(),
    listClient,
    esClient,
    testIndex,
    size: events.length,
    isCandidate: (eventId) => candidates.has(eventId),
    notes,
    logger,
  });
};

/**
 * Runs one check of the explanation. A failed check adds a note and gives the fallback, so the
 * other checks still explain the result.
 */
const runStep = async <T>(
  step: () => Promise<T>,
  fallback: T,
  stepName: string,
  notes: string[],
  logger: Logger
): Promise<T> => {
  try {
    return await step();
  } catch (error) {
    logger.debug(`Rule test: the check of ${stepName} failed: ${error.message}`);
    notes.push(i18n.EXPLAIN_STEP_FAILED(stepName));
    return fallback;
  }
};

const explainSuppression = (
  rule: RuleResponse,
  alertsCount: number,
  suppressedCount: number
): string[] => {
  if (!rule.alert_suppression || suppressedCount === 0) {
    return [];
  }
  const fields =
    'group_by' in rule.alert_suppression
      ? rule.alert_suppression.group_by
      : rule.type === 'threshold'
      ? [rule.threshold.field].flat()
      : [];
  return [i18n.EXPLAIN_SUPPRESSION(fields.join(', '), alertsCount + suppressedCount, alertsCount)];
};

/**
 * Explains a test result with one check of each event: does the event alone match the query
 * of the rule, is it inside the look-back of the run, and which rule exception removes it.
 * The checks read the temporary index as the current user. A failure of the explanation does
 * not change the result.
 */
export const explainResult = async (params: ExplainResultParams): Promise<ResultExplanation> => {
  const { rule, events, runTime, expected, alertsCount, suppressedCount, passed, logger } = params;
  const notes: string[] = [];
  try {
    const matchingIds = await runStep(
      () => findMatchingEventIds(params, notes),
      undefined,
      i18n.STEP_QUERY,
      notes,
      logger
    );
    const timestampFields = getRuleTimestampFields(rule);
    const lookbackStart = dateMath.parse(rule.from, { forceNow: new Date(runTime) })?.valueOf();

    const eventTimes = events.map((event) =>
      timestampFields
        .map((field) => parseTime(getDocumentValue(event._source, field)))
        .find((value) => value != null)
    );
    const historyStart =
      rule.type === 'new_terms'
        ? dateMath.parse(rule.history_window_start, { forceNow: new Date(runTime) })?.valueOf()
        : undefined;
    const checks: RuleTestEventCheck[] = events.map((_, index) => {
      const time = eventTimes[index];
      const inLookback = time != null && lookbackStart != null ? time >= lookbackStart : undefined;
      return {
        position: index + 1,
        ...(matchingIds
          ? { matches_query: matchingIds.has(getTestDocumentId(params.testNumber, index)) }
          : {}),
        ...(inLookback != null ? { in_lookback: inLookback } : {}),
        ...(historyStart != null && time != null && inLookback === false
          ? { in_history_window: time >= historyStart }
          : {}),
      };
    });

    const matching = checks.filter(({ matches_query: matches }) => matches === true);
    const notMatching = checks.filter(({ matches_query: matches }) => matches === false);
    // New terms reads its history window before the look-back, and explains older events itself.
    const outside = checks.filter(
      ({ in_lookback: inLookback, in_history_window: inHistory }) =>
        inLookback === false && inHistory == null
    );
    const explanation: string[] = [];
    if (notMatching.length) {
      explanation.push(i18n.EXPLAIN_NOT_MATCHING(positionsText(notMatching), notMatching.length));
    }
    if (matching.length) {
      explanation.push(i18n.EXPLAIN_MATCHING(positionsText(matching), matching.length));
    }
    if (outside.length) {
      explanation.push(i18n.EXPLAIN_OUTSIDE_LOOKBACK(positionsText(outside), outside.length));
    }
    explanation.push(...explainThreshold(rule, events, checks));
    const indicatorChecks = await runStep(
      () => explainIndicatorMatch(params, checks, explanation),
      undefined,
      i18n.STEP_INDICATORS,
      notes,
      logger
    );
    explainNewTerms(params, checks, eventTimes, explanation);
    const exceptionMatches = await runStep(
      () => explainExceptions(params, checks, notes),
      [],
      i18n.STEP_EXCEPTIONS,
      notes,
      logger
    );
    const suppression = explainSuppression(rule, alertsCount, suppressedCount);
    explanation.push(...suppression);
    explanation.push(...notes);

    const tooFewAlerts = expected.outcome === 'alert' && alertsCount < (expected.count ?? 1);
    if (
      !passed &&
      tooFewAlerts &&
      matchingIds &&
      notMatching.length === 0 &&
      outside.length === 0 &&
      exceptionMatches.length === 0 &&
      suppression.length === 0 &&
      rule.type !== 'threshold' &&
      rule.type !== 'threat_match' &&
      rule.type !== 'new_terms'
    ) {
      explanation.push(i18n.EXPLAIN_REMOVED_AFTER_QUERY);
    }
    if (!passed && expected.outcome === 'no_alert') {
      explanation.push(i18n.EXPLAIN_FIX_NO_ALERT);
    }
    return {
      event_checks: checks,
      ...(indicatorChecks ? { indicator_checks: indicatorChecks } : {}),
      explanation,
      ...(exceptionMatches.length ? { exception_matches: exceptionMatches } : {}),
    };
  } catch (error) {
    logger.debug(`Rule test: the explanation of the result failed: ${error.message}`);
    return notes.length ? { explanation: notes } : {};
  }
};
