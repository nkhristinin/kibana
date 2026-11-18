/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback, useMemo, useState } from 'react';
import type { RuleTestResult } from '../../../../common/api/detection_engine/rule_tests';
import { useAppToasts } from '../../../common/hooks/use_app_toasts';
import { runRuleTestsStream } from '../api/api';
import { useInvalidateFindRuleTestsQuery } from '../api/use_rule_tests';
import * as i18n from '../translations';

const changeCounts = (
  counts: ReadonlyMap<string, number>,
  testIds: string[],
  delta: 1 | -1
): ReadonlyMap<string, number> => {
  const next = new Map(counts);
  testIds.forEach((id) => {
    const count = (next.get(id) ?? 0) + delta;
    if (count > 0) {
      next.set(id, count);
    } else {
      next.delete(id);
    }
  });
  return next;
};

/**
 * Runs saved tests of a rule in one streamed request. It keeps the IDs of the tests in a run
 * (a test can be in two runs at the same time), the IDs of the tests that run now, and the
 * latest result of each test: each row changes when its test starts and ends. A user with read
 * access can run tests, but the server does not store the result for this user, so the table
 * shows it from here.
 */
export const useRunRuleTests = (ruleId: string | undefined) => {
  const [queuedCounts, setQueuedCounts] = useState<ReadonlyMap<string, number>>(new Map());
  const [startedCounts, setStartedCounts] = useState<ReadonlyMap<string, number>>(new Map());
  const [latestResults, setLatestResults] = useState<ReadonlyMap<string, RuleTestResult>>(
    new Map()
  );
  const invalidateRuleTests = useInvalidateFindRuleTestsQuery();
  const { addError, addSuccess, addWarning } = useAppToasts();

  const runTests = useCallback(
    async (testIds: string[], { showSummary }: { showSummary: boolean }) => {
      if (!ruleId || testIds.length === 0) {
        return;
      }
      // Tests that ended leave the run at once. The others leave it at the end of the run.
      const pending = new Set(testIds);
      const started = new Set<string>();
      setQueuedCounts((current) => changeCounts(current, testIds, 1));
      try {
        const { results } = await runRuleTestsStream(
          { rule_id: ruleId, test_ids: testIds },
          new AbortController(),
          {
            onTestStart: (testId) => {
              started.add(testId);
              setStartedCounts((current) => changeCounts(current, [testId], 1));
            },
            onTestResult: ({ test_id: testId, result }) => {
              if (!testId) {
                return;
              }
              setLatestResults((current) => new Map(current).set(testId, result));
              pending.delete(testId);
              setQueuedCounts((current) => changeCounts(current, [testId], -1));
              if (started.delete(testId)) {
                setStartedCounts((current) => changeCounts(current, [testId], -1));
              }
            },
          }
        );
        if (showSummary) {
          const passed = results.filter(({ result }) => result.status === 'passed').length;
          const summary = i18n.RUN_SUMMARY(passed, results.length);
          if (passed === results.length) {
            addSuccess(summary);
          } else {
            addWarning(summary);
          }
        }
      } catch (error) {
        addError(error, { title: i18n.RUN_ERROR });
      } finally {
        setQueuedCounts((current) => changeCounts(current, [...pending], -1));
        setStartedCounts((current) => changeCounts(current, [...started], -1));
        await invalidateRuleTests();
      }
    },
    [addError, addSuccess, addWarning, invalidateRuleTests, ruleId]
  );

  /** Tests in a run: they wait or run. */
  const runningIds = useMemo(() => new Set(queuedCounts.keys()), [queuedCounts]);
  /** Tests that run now. The other tests of `runningIds` wait. */
  const startedIds = useMemo(() => new Set(startedCounts.keys()), [startedCounts]);

  /** The newer of the stored result and the result of a run in this page. */
  const getLatestResult = useCallback(
    (testId: string, stored: RuleTestResult | null): RuleTestResult | null => {
      const latest = latestResults.get(testId);
      if (!latest || (stored && stored.executed_at >= latest.executed_at)) {
        return stored;
      }
      return latest;
    },
    [latestResults]
  );

  return { runTests, runningIds, startedIds, getLatestResult };
};
