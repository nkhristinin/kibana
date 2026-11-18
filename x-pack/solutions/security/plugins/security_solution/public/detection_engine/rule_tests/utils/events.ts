/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import dateMath from '@kbn/datemath';
import type { KueryNode } from '@kbn/es-query';
import { fromKueryExpression } from '@kbn/es-query';
import type { RuleResponse } from '../../../../common/api/detection_engine/model/rule_schema';
import type {
  RuleTestEvent,
  RuleTestIndicator,
} from '../../../../common/api/detection_engine/rule_tests';
import {
  DEFAULT_INDICATOR_DAYS_BEFORE_RUN,
  INDICATOR_TIMESTAMP_FIELD,
  getDaysBefore,
  getDocumentValue,
  parseTime,
} from '../../../../common/detection_engine/rule_tests/utils';
import * as i18n from '../translations';

type JsonObject = Record<string, unknown>;

const isPlainObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A search hit (`{ _index, _id, _source }`) gives its `_source` and `_index`.
 * A search response (`{ hits: { hits: [...] } }`) gives all its hits. Other objects are documents.
 */
const toEvents = (value: unknown): RuleTestEvent[] => {
  if (Array.isArray(value)) {
    return value.flatMap(toEvents);
  }
  if (!isPlainObject(value)) {
    throw new Error(i18n.NOT_A_DOCUMENT);
  }
  const hits = isPlainObject(value.hits) ? value.hits.hits : undefined;
  if (Array.isArray(hits)) {
    return hits.flatMap(toEvents);
  }
  if (isPlainObject(value._source)) {
    return [
      {
        ...(typeof value._index === 'string' ? { _index: value._index } : {}),
        _source: value._source,
      },
    ];
  }
  return [{ _source: value }];
};

export interface ParsedEvents {
  events: RuleTestEvent[];
  /** The line of NDJSON, or the JSON error, that Kibana could not read. */
  error?: string;
}

/**
 * Reads events from text: one JSON document, a JSON array, NDJSON (one document on each line),
 * search hits with `_index` and `_source`, or a full search response.
 */
export const parseEvents = (text: string): ParsedEvents => {
  const trimmed = text.trim();
  if (!trimmed) {
    return { events: [] };
  }
  try {
    return { events: toEvents(JSON.parse(trimmed)) };
  } catch (jsonError) {
    const lines = trimmed.split('\n').filter((line) => line.trim());
    if (lines.length < 2) {
      return { events: [], error: (jsonError as Error).message };
    }
    const events: RuleTestEvent[] = [];
    for (const [position, line] of lines.entries()) {
      try {
        events.push(...toEvents(JSON.parse(line)));
      } catch (lineError) {
        return { events: [], error: `${position + 1}: ${(lineError as Error).message}` };
      }
    }
    return { events };
  }
};

/** Returns the time of an event, from the first time field that has a valid value. */
export const getEventTime = (
  event: RuleTestEvent,
  timestampFields: string[]
): number | undefined => {
  for (const field of timestampFields) {
    const time = parseTime(getDocumentValue(event._source, field));
    if (time != null) {
      return time;
    }
  }
  return undefined;
};

const cloneDocument = (doc: JsonObject): JsonObject => JSON.parse(JSON.stringify(doc));

/** Sets a value in a document. A dotted key that already exists is kept as a dotted key. */
export const setDocumentValue = (doc: JsonObject, path: string, value: unknown): JsonObject => {
  const next = cloneDocument(doc);
  if (path in next) {
    next[path] = value;
    return next;
  }
  const segments = path.split('.');
  let parent = next;
  segments.slice(0, -1).forEach((segment) => {
    if (!isPlainObject(parent[segment])) {
      parent[segment] = {};
    }
    parent = parent[segment] as JsonObject;
  });
  parent[segments[segments.length - 1]] = value;
  return next;
};

/** Removes a value from a document, and removes objects that become empty. */
export const deleteDocumentValue = (doc: JsonObject, path: string): JsonObject => {
  const next = cloneDocument(doc);
  if (path in next) {
    delete next[path];
    return next;
  }
  const remove = (node: JsonObject, segments: string[]): boolean => {
    const [head, ...rest] = segments;
    if (rest.length === 0) {
      delete node[head];
    } else if (isPlainObject(node[head]) && remove(node[head] as JsonObject, rest)) {
      delete node[head];
    }
    return Object.keys(node).length === 0;
  };
  remove(next, path.split('.'));
  return next;
};

/** Sets the time of an event in the time fields that the event has, or in the main time field. */
export const setEventTime = <T extends RuleTestEvent>(
  event: T,
  timestampFields: string[],
  time: number
): T => {
  const value = new Date(time).toISOString();
  const present = timestampFields.filter((field) => getDocumentValue(event._source, field) != null);
  const fields = present.length ? present : [timestampFields[timestampFields.length - 1]];
  return {
    ...event,
    _source: fields.reduce((doc, field) => setDocumentValue(doc, field, value), event._source),
  };
};

const SECOND = 1000;

/**
 * Prepares events that come from a paste or an alert: sorts them by time, and gives a time to
 * events that have none (one second after the event before them).
 */
export const prepareNewEvents = (
  events: RuleTestEvent[],
  timestampFields: string[],
  previousTime: number | undefined
): RuleTestEvent[] => {
  const sorted = [...events].sort(
    (a, b) =>
      (getEventTime(a, timestampFields) ?? Infinity) -
      (getEventTime(b, timestampFields) ?? Infinity)
  );
  let lastTime = previousTime;
  return sorted.map((event) => {
    const time = getEventTime(event, timestampFields);
    if (time != null) {
      lastTime = time;
      return event;
    }
    lastTime = lastTime != null ? lastTime + SECOND : Date.now();
    return setEventTime(event, timestampFields, lastTime);
  });
};

/** Moves an event and all events after it, so the event is `gap` milliseconds after the event before it. */
export const setEventGap = <T extends RuleTestEvent>(
  events: T[],
  position: number,
  gap: number,
  timestampFields: string[]
): T[] => {
  const previous = getEventTime(events[position - 1], timestampFields);
  const current = getEventTime(events[position], timestampFields);
  if (previous == null || current == null) {
    return events;
  }
  const delta = previous + gap - current;
  return events.map((event, index) => {
    const time = getEventTime(event, timestampFields);
    return index >= position && time != null
      ? setEventTime(event, timestampFields, time + delta)
      : event;
  });
};

/** A short, readable duration: "40 s", "2.5 min", "3 h". */
export const formatDuration = (milliseconds: number): string => {
  const seconds = Math.round(milliseconds / SECOND);
  if (Math.abs(seconds) < 60) {
    return i18n.DURATION_SECONDS(seconds);
  }
  const minutes = Math.round(seconds / 6) / 10;
  if (Math.abs(minutes) < 60) {
    return i18n.DURATION_MINUTES(minutes);
  }
  const hours = Math.round(minutes / 6) / 10;
  return Math.abs(hours) < 48
    ? i18n.DURATION_HOURS(hours)
    : i18n.DURATION_DAYS(Math.round(hours / 2.4) / 10);
};

const NUMBER_FIELD_TYPES = new Set([
  'long',
  'integer',
  'short',
  'byte',
  'double',
  'float',
  'half_float',
  'scaled_float',
  'unsigned_long',
  'number',
]);

const isPrimitiveArray = (value: unknown): value is Array<string | number | boolean> =>
  Array.isArray(value) && value.every((item) => item === null || typeof item !== 'object');

/** The text of a value in a field input: a list of values with commas, objects as JSON. */
export const toInputValue = (value: unknown): string => {
  if (value == null) {
    return '';
  }
  if (isPrimitiveArray(value)) {
    return value.join(', ');
  }
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
};

/**
 * Reads the text of a field input back to a value. It keeps the kind of the old value:
 * an array or an object stays JSON, a number stays a number. Empty text removes the field.
 */
export const parseInputValue = (
  text: string,
  previous: unknown,
  fieldType: string | undefined
): unknown => {
  const trimmed = text.trim();
  if (trimmed === '') {
    return undefined;
  }
  if (isPrimitiveArray(previous) && !/^[[{]/.test(trimmed)) {
    const numbers = previous.every((item) => typeof item === 'number');
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => (numbers && Number.isFinite(Number(item)) ? Number(item) : item));
  }
  if (typeof previous === 'object' || /^[[{]/.test(trimmed)) {
    try {
      return JSON.parse(trimmed);
    } catch (error) {
      return text;
    }
  }
  if (
    (typeof previous === 'number' || NUMBER_FIELD_TYPES.has(fieldType ?? '')) &&
    Number.isFinite(Number(trimmed))
  ) {
    return Number(trimmed);
  }
  if (
    (typeof previous === 'boolean' || fieldType === 'boolean') &&
    /^(true|false)$/.test(trimmed)
  ) {
    return trimmed === 'true';
  }
  return text;
};

/** Returns the dotted paths and values of all leaf fields of a document. */
export const flattenDocument = (doc: JsonObject): Array<{ field: string; value: unknown }> => {
  const fields: Array<{ field: string; value: unknown }> = [];
  const visit = (value: unknown, path: string) => {
    if (isPlainObject(value)) {
      Object.entries(value).forEach(([key, child]) => visit(child, path ? `${path}.${key}` : key));
    } else {
      fields.push({ field: path, value });
    }
  };
  visit(doc, '');
  return fields.sort((a, b) => a.field.localeCompare(b.field));
};

export const formatValue = (value: unknown): string => {
  if (value == null) {
    return '';
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => (isPlainObject(item) ? JSON.stringify(item) : String(item)))
      .join(', ');
  }
  return isPlainObject(value) ? JSON.stringify(value) : String(value);
};

/** Adds a copy of an event one second after it. The later events keep their gaps. */
export const copyEvent = <T extends RuleTestEvent>(
  events: T[],
  position: number,
  timestampFields: string[]
): T[] =>
  setEventGap(
    [...events.slice(0, position + 1), events[position], ...events.slice(position + 1)],
    position + 1,
    1000,
    timestampFields
  );

const DATE_FIELD_TYPES = new Set(['date', 'date_nanos']);

/**
 * Checks the text of a value against the type of the field. An empty text removes the field,
 * so it has no error. Lists of numbers are checked item by item.
 */
export const getInputValueError = (
  text: string,
  previous: unknown,
  fieldType: string | undefined
): string | undefined => {
  const trimmed = text.trim();
  if (trimmed === '') {
    return undefined;
  }
  if (/^[[{]/.test(trimmed)) {
    try {
      JSON.parse(trimmed);
      return undefined;
    } catch (error) {
      return i18n.VALUE_NOT_JSON;
    }
  }
  const items = isPrimitiveArray(previous)
    ? trimmed.split(',').map((item) => item.trim())
    : [trimmed];
  if (
    NUMBER_FIELD_TYPES.has(fieldType ?? '') &&
    items.some((item) => !Number.isFinite(Number(item)))
  ) {
    return i18n.VALUE_NOT_NUMBER;
  }
  if (fieldType === 'boolean' && items.some((item) => !/^(true|false)$/.test(item))) {
    return i18n.VALUE_NOT_BOOLEAN;
  }
  if (
    DATE_FIELD_TYPES.has(fieldType ?? '') &&
    items.some((item) => Number.isNaN(Date.parse(item)))
  ) {
    return i18n.VALUE_NOT_DATE;
  }
  return undefined;
};

/**
 * The values that a KQL query asks for with `field: value`, when the parts are joined with
 * `and`. Parts under `or` and `not` give no value.
 */
const getKqlEqualityValues = (query: string): Record<string, string> => {
  const values: Record<string, string> = {};
  const visit = (node: KueryNode) => {
    if (node.type !== 'function') {
      return;
    }
    if (node.function === 'and') {
      node.arguments.forEach(visit);
      return;
    }
    const [fieldNode, valueNode] = node.arguments ?? [];
    if (
      node.function === 'is' &&
      fieldNode?.type === 'literal' &&
      valueNode?.type === 'literal' &&
      typeof fieldNode.value === 'string' &&
      fieldNode.value !== '*' &&
      valueNode.value != null
    ) {
      values[fieldNode.value] = String(valueNode.value);
    }
  };
  try {
    visit(fromKueryExpression(query));
  } catch (error) {
    // A query that does not parse gives no values.
  }
  return values;
};

/**
 * A new indicator for an indicator match rule: the values that the threat query asks for, and,
 * for each field of the threat mapping, the value of the latest event that has the event field.
 */
export const buildNewIndicator = (
  rule: RuleResponse,
  events: RuleTestEvent[]
): RuleTestIndicator => {
  let source: JsonObject = {};
  if (rule.type === 'threat_match') {
    const queryValues =
      (rule.threat_language ?? 'kuery') === 'kuery' ? getKqlEqualityValues(rule.threat_query) : {};
    Object.entries(queryValues)
      .filter(([field]) => field !== INDICATOR_TIMESTAMP_FIELD)
      .forEach(([field, value]) => {
        source = setDocumentValue(source, field, value);
      });
    rule.threat_mapping
      .flatMap(({ entries }) => entries)
      .filter(({ negate }) => !negate)
      .forEach(({ field, value }) => {
        const eventValue = [...events]
          .reverse()
          .map((event) => getDocumentValue(event._source, field))
          .find((item) => item != null);
        if (eventValue != null) {
          source = setDocumentValue(source, value, eventValue);
        }
      });
  }
  return { _source: source, days_before_run: DEFAULT_INDICATOR_DAYS_BEFORE_RUN };
};

/** Indicators from pasted documents or from an alert keep their age: their days before now. */
export const toTestIndicators = (
  documents: RuleTestEvent[],
  now: number = Date.now()
): RuleTestIndicator[] =>
  documents.map((document) => ({
    ...document,
    days_before_run: getDaysBefore(
      parseTime(getDocumentValue(document._source, INDICATOR_TIMESTAMP_FIELD)),
      now
    ),
  }));

/**
 * True when a new terms test has an event in the history window: before the look-back of the
 * run and after the start of the history window. The rule runs one second after the latest event.
 */
export const hasNewTermsHistoryEvent = (
  rule: RuleResponse,
  events: RuleTestEvent[],
  timestampFields: string[]
): boolean => {
  if (rule.type !== 'new_terms') {
    return false;
  }
  const times = events
    .map((event) => getEventTime(event, timestampFields))
    .filter((time): time is number => time != null);
  if (times.length === 0) {
    return false;
  }
  const forceNow = new Date(Math.max(...times) + SECOND);
  const lookbackStart = dateMath.parse(rule.from, { forceNow })?.valueOf();
  const historyStart = dateMath.parse(rule.history_window_start, { forceNow })?.valueOf();
  return (
    lookbackStart != null &&
    historyStart != null &&
    times.some((time) => time < lookbackStart && time >= historyStart)
  );
};
