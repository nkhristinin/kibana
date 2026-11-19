/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

/** Rules without tests that get a proposal of tests in one run of the worker. */
export const MAX_RULES_WITHOUT_TESTS_PER_RUN = 5;
/** Rules with tests that get a run or a review in one run of the worker. */
export const MAX_RULES_WITH_TESTS_PER_RUN = 20;
/** AI reviews of rules with tests in one run of the worker. */
export const MAX_AI_REVIEWS_PER_RUN = 5;
/**
 * A rule whose last review by the worker is older than this gets a visit (a run of its tests),
 * because the source index mapping can change.
 */
export const MAX_REVIEW_AGE_DAYS = 30;
/** A rule with this number of open proposals of the worker gets no AI review. */
export const MAX_OPEN_PROPOSALS_PER_RULE = 3;
/** Alerts that analysts closed with these reasons can show a new case. */
export const DECISION_REASONS = ['true_positive', 'false_positive'] as const;
/** The analyst decisions of the last days that the worker reads. */
export const DECISIONS_MAX_AGE = 'now-90d';
/** Rules with new decisions whose alerts are compared with the test events in one run. */
export const MAX_DECISION_CHECKS_PER_RUN = 40;
/** New cases of one rule that go to the review. */
export const MAX_NEW_CASES_PER_RULE = 5;

/**
 * The review workflow of one rule. Its concurrency key is `rule-maintenance-review-<rule_id>`, and
 * its run name ends with `(revision <n>)`: the revision of the rule that the review checked.
 */
export const RULE_MAINTENANCE_REVIEW_WORKFLOW_ID = 'system-security-rule-maintenance-review';
export const RULE_MAINTENANCE_REVIEW_CONCURRENCY_PREFIX = 'rule-maintenance-review-';
export const RULE_MAINTENANCE_REVIEW_RUN_NAME_REVISION = /\(revision (\d+)\)$/;

/**
 * Each proposal of the worker has this key in its action input, also a proposal with no action
 * (a fix of the rule). The proposals API cannot filter on the action input, so the worker reads
 * the AlertZero proposals of its category and keeps the ones with this key.
 */
export const RULE_TESTS_PROPOSAL_KIND_KEY = 'rule_tests_kind';
export const RULE_TESTS_PROPOSAL_ORIGIN = 'alertzero';
export const RULE_TESTS_PROPOSAL_CATEGORY = 'configure';
