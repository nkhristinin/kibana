/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

/** Maximum number of tests that one rule can have. */
export const MAX_RULE_TESTS_PER_RULE = 100;

/** Maximum number of tests in one run request. The UI runs more tests in batches. */
export const MAX_RULE_TESTS_PER_RUN = 20;

/** Maximum number of events in one test. */
export const MAX_RULE_TEST_EVENTS = 100;

/** Maximum size of the events of one test, as JSON. */
export const MAX_RULE_TEST_EVENTS_BYTES = 1_000_000;

/** Maximum number of alerts that one test result keeps. */
export const MAX_RULE_TEST_RESULT_ALERTS = 10;
