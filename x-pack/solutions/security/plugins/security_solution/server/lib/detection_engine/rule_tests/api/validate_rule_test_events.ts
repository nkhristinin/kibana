/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { BadRequestError } from '@kbn/securitysolution-es-utils';
import type {
  RuleTestEvents,
  RuleTestIndicators,
} from '../../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TEST_EVENTS_BYTES } from '../../../../../common/detection_engine/rule_tests/constants';

/** The body of a request with one test: the events and indicators, and the other fields. */
export const MAX_RULE_TEST_REQUEST_BYTES = 2 * MAX_RULE_TEST_EVENTS_BYTES;

/** The body of a bulk create request: the default body limit of the rules import. */
export const MAX_RULE_TESTS_BULK_CREATE_REQUEST_BYTES = 10 * MAX_RULE_TEST_EVENTS_BYTES;

/** The events and the indicators of a test share one size limit, in bytes of JSON. */
export const validateRuleTestEvents = (
  events: RuleTestEvents,
  indicators: RuleTestIndicators = []
): void => {
  if (
    Buffer.byteLength(JSON.stringify(events)) + Buffer.byteLength(JSON.stringify(indicators)) >
    MAX_RULE_TEST_EVENTS_BYTES
  ) {
    throw new BadRequestError(
      `The events and indicators of a test must be ${MAX_RULE_TEST_EVENTS_BYTES} bytes or less, as JSON. Remove fields, events or indicators.`
    );
  }
};
