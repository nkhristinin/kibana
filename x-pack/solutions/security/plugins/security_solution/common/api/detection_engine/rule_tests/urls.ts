/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { INTERNAL_DETECTION_ENGINE_URL as INTERNAL_URL } from '../../../constants';

export const RULE_TESTS_URL = `${INTERNAL_URL}/rule_tests` as const;
export const RULE_TEST_URL = `${RULE_TESTS_URL}/{id}` as const;
export const RULE_TESTS_BULK_CREATE_URL = `${RULE_TESTS_URL}/_bulk_create` as const;
export const RULE_TESTS_BULK_DELETE_URL = `${RULE_TESTS_URL}/_bulk_delete` as const;
export const RULE_TESTS_RUN_URL = `${RULE_TESTS_URL}/_run` as const;
export const RULE_TESTS_ALERT_EVENTS_URL = `${RULE_TESTS_URL}/_alert_events` as const;
export const RULE_TESTS_SAVE_RESULTS_URL = `${RULE_TESTS_URL}/_save_results` as const;
export const RULE_TESTS_FAILED_BY_RULE_URL = `${RULE_TESTS_URL}/_failed_by_rule` as const;
export const RULE_TESTS_MAINTENANCE_CANDIDATES_URL =
  `${RULE_TESTS_URL}/_maintenance_candidates` as const;
export const RULE_TESTS_MAINTENANCE_PROPOSAL_URL =
  `${RULE_TESTS_URL}/_maintenance_proposal` as const;
export const RULE_TESTS_BULK_URL = `${RULE_TESTS_URL}/_bulk` as const;
export const RULE_TESTS_BULK_SELECT_URL = `${RULE_TESTS_BULK_URL}/select` as const;
export const RULE_TESTS_BULK_RUN_URL = `${RULE_TESTS_BULK_URL}/run` as const;
export const RULE_TESTS_BULK_STATUS_URL = `${RULE_TESTS_BULK_URL}/status` as const;
export const RULE_TESTS_BULK_CANCEL_URL = `${RULE_TESTS_BULK_URL}/cancel` as const;
