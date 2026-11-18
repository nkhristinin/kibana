/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { get, isEqual } from 'lodash';
import type { RuleTestEvent } from '../../../../../../common/api/detection_engine/rule_tests';

/**
 * The case of a test or an alert: the values of the rule fields, for example
 * `{ "process.name": "powershell.exe", "user.name": "a.kowalski" }`. A value is a string, or a
 * sorted array of strings for a field with many values.
 */
export type RuleTestCase = Record<string, string | string[]>;

const readField = (source: Record<string, unknown>, field: string): unknown =>
  Object.prototype.hasOwnProperty.call(source, field) ? source[field] : get(source, field);

const toCaseValue = (value: unknown): string | string[] | undefined => {
  const values = (Array.isArray(value) ? value : [value])
    .filter((item) => item != null && item !== '')
    .map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item)))
    .sort();
  if (values.length === 0) {
    return undefined;
  }
  return values.length === 1 ? values[0] : values;
};

const toCase = (fields: string[], read: (field: string) => unknown): RuleTestCase =>
  fields.reduce<RuleTestCase>((testCase, field) => {
    const value = toCaseValue(read(field));
    return value === undefined ? testCase : { ...testCase, [field]: value };
  }, {});

/** The case of the events of a test: for each rule field, the first event that has it. */
export const getEventsCase = (fields: string[], events: RuleTestEvent[]): RuleTestCase =>
  toCase(fields, (field) =>
    events.map(({ _source: source }) => readField(source, field)).find((value) => value != null)
  );

/** The case of an alert, from the `fields` of its search hit. */
export const getAlertCase = (
  fields: string[],
  hitFields: Record<string, unknown> | undefined
): RuleTestCase => toCase(fields, (field) => hitFields?.[field]);

/** A case from stored data (a proposal), with values that are not strings dropped. */
export const parseCase = (value: unknown): RuleTestCase | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const testCase = toCase(Object.keys(value), (field) => (value as Record<string, unknown>)[field]);
  return Object.keys(testCase).length ? testCase : undefined;
};

/**
 * Two cases are the same when they have the same values for each field that both have. Events
 * that a person wrote can have fewer fields than an alert, so only the shared fields count.
 */
export const isSameCase = (a: RuleTestCase, b: RuleTestCase): boolean => {
  const shared = Object.keys(a).filter((field) => field in b);
  return shared.length > 0 && shared.every((field) => isEqual(a[field], b[field]));
};

/** "process.name: powershell.exe, user.name: a.kowalski" */
export const describeCase = (testCase: RuleTestCase): string =>
  Object.entries(testCase)
    .map(([field, value]) => `${field}: ${[value].flat().join(', ')}`)
    .join('; ');
