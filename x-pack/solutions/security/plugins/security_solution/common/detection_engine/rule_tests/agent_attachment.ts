/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type {
  RuleTestExceptionItem,
  RuleTestExpected,
  RuleTestStatus,
  RuleTestUpdateProps,
} from '../../api/detection_engine/rule_tests';

/** The most results that one rule tests card shows. */
export const MAX_RULE_TESTS_ATTACHMENT_RESULTS = 100;

/** The most drafts in one card of proposed tests. */
export const MAX_RULE_TEST_DRAFTS = 10;

/**
 * The soft limit of tests for each rule: AI proposals keep a rule at this number of tests or
 * less, so a person can read them. Above it, the agent proposes only for a real gap. The hard
 * limit for people is `MAX_RULE_TESTS_PER_RULE`.
 */
export const MAX_AI_RULE_TESTS = 10;

/** The most items in the coverage line of the card of proposed tests. */
export const MAX_COVERAGE_ITEMS = 40;

/** One item of the coverage line of the card of proposed tests. */
export interface RuleTestCoverageItem {
  kind: 'condition' | 'exception' | 'decision';
  /** For example "process.args has -e", "the exception Backup service account", "false positive". */
  item: string;
  /** A saved test or a draft of the card checks it. */
  covered: boolean;
}

/** The result of one test in the rule tests card of the AI agent chat. */
export interface RuleTestsAttachmentResult {
  test_id?: string;
  test_name: string;
  expected: RuleTestExpected;
  status: RuleTestStatus;
  reason: string;
  /** Short sentences that explain the result ("Why"). */
  why?: string[];
}

/** The data of the rule tests card (`security.rule.tests`) in the AI agent chat. */
export interface RuleTestsAttachmentData {
  attachmentLabel?: string;
  rule_id: string;
  /** The saved object ID of the rule, for the link to the Tests tab. */
  rule_object_id: string;
  rule_name: string;
  /** True when the run used a changed rule from the chat that is not saved. */
  changed_rule: boolean;
  /** The name of a proposed exception that the run used. The exception is not saved. */
  proposed_exception?: string;
  /** The exception items of the run, so "Run again" runs with them too. */
  exception_items?: RuleTestExceptionItem[];
  /** The time of the run. */
  executed_at: string;
  results: RuleTestsAttachmentResult[];
}

/** The result of a draft: a run on the saved rule. */
export interface RuleTestDraftResult {
  status: RuleTestStatus;
  reason: string;
  why?: string[];
}

/** A test that the AI agent proposes. It is not saved. */
export interface RuleTestDraftItem extends RuleTestUpdateProps {
  draft_id: string;
  result?: RuleTestDraftResult;
  /** Why the user should check the draft before saving it, for example a failed run. */
  warning?: string;
  /** Where the draft comes from, for example "From the exception Backup service account". */
  origin?: string;
}

/** The data of the card of proposed tests (`security.rule.test_drafts`). */
export interface RuleTestDraftsAttachmentData {
  attachmentLabel?: string;
  rule_id: string;
  rule_object_id: string;
  rule_name: string;
  drafts: RuleTestDraftItem[];
  /** How many tests the rule can still take. */
  free_slots: number;
  /** A short note about the drafts, for example the alerts that they come from. */
  note?: string;
  /** The number of saved tests of the rule when the drafts were proposed. */
  existing_tests?: number;
  /** The gap that drafts above the soft limit of tests close. */
  gap?: string;
  /** What the saved tests and the drafts check: query conditions, exceptions, decision kinds. */
  coverage?: RuleTestCoverageItem[];
}

/** The path of a test in the Tests tab of the rule details page. */
export const getRuleTestPath = (ruleObjectId: string, testId?: string): string =>
  `/rules/id/${encodeURIComponent(ruleObjectId)}/rule_tests${
    testId ? `?test=${encodeURIComponent(testId)}` : ''
  }`;
