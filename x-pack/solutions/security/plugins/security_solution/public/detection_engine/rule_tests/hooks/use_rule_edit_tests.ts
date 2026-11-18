/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  RuleCreateProps,
  RuleResponse,
} from '../../../../common/api/detection_engine/model/rule_schema';
import type {
  RuleTestResult,
  RuleTestRunResult,
  RuleTestSummary,
} from '../../../../common/api/detection_engine/rule_tests';
import { runRuleTestsStream } from '../api/api';
import { useFindRuleTestsQuery } from '../api/use_rule_tests';

/** A run of the tests of a rule on the changes in the rule edit form. */
export interface RuleEditTestsRun {
  /** The changed rule as JSON. The run is for the form while the form gives the same JSON. */
  ruleKey: string;
  fingerprint: string;
  results: RuleTestRunResult[];
}

/** The state of one test in a run: waiting, running, or done with its result. */
export type RuleEditTestState =
  | { state: 'waiting' }
  | { state: 'running' }
  | { state: 'done'; result: RuleTestResult };

export interface RuleEditTestsSummary {
  passed: number;
  total: number;
  failed: Array<{ test: RuleTestSummary; result: RuleTestResult }>;
  /** Failed tests that did not fail before: their stored result is not "failed". */
  newlyFailed: Array<{ test: RuleTestSummary; result: RuleTestResult }>;
  notRun: Array<{ test: RuleTestSummary; result: RuleTestResult }>;
}

export const summarizeRuleEditRun = (
  run: RuleEditTestsRun,
  tests: RuleTestSummary[]
): RuleEditTestsSummary => {
  const withTests = run.results.flatMap(({ test_id: testId, result }) => {
    const test = tests.find(({ id }) => id === testId);
    return test ? [{ test, result }] : [];
  });
  const failed = withTests.filter(({ result }) => result.status === 'failed');
  return {
    passed: withTests.filter(({ result }) => result.status === 'passed').length,
    total: withTests.length,
    failed,
    newlyFailed: failed.filter(({ test }) => test.last_result?.status !== 'failed'),
    notRun: withTests.filter(({ result }) => result.status === 'error'),
  };
};

/**
 * Runs the tests of a saved rule on the changes in the rule edit form, in one streamed request,
 * so each test shows its state when it starts and ends. The server does not store these
 * results. After a save, the page stores them with the fingerprint of the run.
 */
export const useRuleEditTests = ({
  rule,
  changedRule,
}: {
  rule: RuleResponse;
  changedRule: RuleCreateProps | undefined;
}) => {
  const { data: tests = [] } = useFindRuleTestsQuery(rule.rule_id);
  const [run, setRun] = useState<RuleEditTestsRun | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<Record<string, RuleEditTestState>>({});
  const [error, setError] = useState<Error | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const ruleKey = useMemo(() => JSON.stringify(changedRule ?? null), [changedRule]);

  const runTests = useCallback(async (): Promise<RuleEditTestsRun | undefined> => {
    if (!changedRule || tests.length === 0) {
      return undefined;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const testIds = tests.map(({ id }) => id);
    setIsRunning(true);
    setError(null);
    setProgress(Object.fromEntries(testIds.map((id) => [id, { state: 'waiting' }])));
    try {
      // One request for all tests: the tests share temporary indices on the server, and the
      // response streams one line when each test starts and ends.
      const response = await runRuleTestsStream(
        { rule_id: rule.rule_id, test_ids: testIds, rule: changedRule },
        controller,
        {
          onTestStart: (testId) =>
            setProgress((current) => ({ ...current, [testId]: { state: 'running' } })),
          onTestResult: ({ test_id: testId, result }) => {
            if (testId) {
              setProgress((current) => ({ ...current, [testId]: { state: 'done', result } }));
            }
          },
        }
      );
      if (controller.signal.aborted) {
        return undefined;
      }
      const next = { ruleKey, fingerprint: response.rule_fingerprint, results: response.results };
      setRun(next);
      return next;
    } catch (runError) {
      if (controller.signal.aborted) {
        return undefined;
      }
      setError(runError instanceof Error ? runError : new Error(String(runError)));
      return undefined;
    } finally {
      abortRef.current = null;
      setIsRunning(false);
    }
  }, [changedRule, rule.rule_id, ruleKey, tests]);

  /** Stops the run. The run returns no result. */
  const cancelRun = useCallback(() => abortRef.current?.abort(), []);

  return {
    tests,
    run,
    isRunning,
    isRunOutdated: run != null && run.ruleKey !== ruleKey,
    /** The state of each test in the last run. */
    progress,
    /** The error of the last run: a request failed, or the rule changed during the run. */
    error,
    runTests,
    cancelRun,
  };
};
