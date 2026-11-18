/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { cloneDeep } from 'lodash';
import { set } from '@kbn/safer-lodash-set';
import type { RuleTestEvent } from '../../../../../common/api/detection_engine/rule_tests';

/** Sets the fields of `overrides` in each event: a flat key stays flat, a path goes nested. */
export const applyEventOverrides = (
  events: RuleTestEvent[],
  overrides: Record<string, unknown>
): RuleTestEvent[] =>
  events.map((event) => {
    const source = cloneDeep(event._source);
    Object.entries(overrides).forEach(([field, value]) => {
      if (Object.prototype.hasOwnProperty.call(source, field)) {
        source[field] = value;
      } else {
        set(source, field, value);
      }
    });
    return { ...event, _source: source };
  });
