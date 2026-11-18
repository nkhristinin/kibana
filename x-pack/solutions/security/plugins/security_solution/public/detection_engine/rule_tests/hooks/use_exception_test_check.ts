/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback, useState } from 'react';
import { chunk } from 'lodash';
import type { RuleResponse } from '../../../../common/api/detection_engine/model/rule_schema';
import type {
  RuleTestExceptionItem,
  RuleTestRunResult,
} from '../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TESTS_PER_RUN } from '../../../../common/detection_engine/rule_tests/constants';
import { isRuleTypeSupportedByTests } from '../../../../common/detection_engine/rule_tests/utils';
import { useAppToasts } from '../../../common/hooks/use_app_toasts';
import { runRuleTests } from '../api/api';
import { useFindRuleTestsQuery } from '../api/use_rule_tests';
import { getExceptionMatchText, getShortWhy } from '../utils/short_why';
import * as i18n from '../translations';

/** A test that fails because a new or changed exception item removes its events. */
export interface BrokenRuleTest {
  testId: string;
  testName: string;
  why: string;
}

/** The server gives a new item (no `item_id`) the ID `unsaved-<position>`. */
const getItemId = (item: RuleTestExceptionItem, position: number) =>
  item.item_id ?? `unsaved-${position + 1}`;

/**
 * Runs the tests of a rule with new or changed exception items that are not saved, before the
 * exception flyout saves them. The first submit shows the tests that break. A second submit of
 * the same items saves.
 */
export const useExceptionTestCheck = (rule: Pick<RuleResponse, 'rule_id' | 'type'> | undefined) => {
  const isSupported = rule != null && isRuleTypeSupportedByTests(rule.type);
  const { data: tests = [] } = useFindRuleTestsQuery(isSupported ? rule?.rule_id : undefined);
  const [check, setCheck] = useState<{ key: string; broken: BrokenRuleTest[] } | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const { addError } = useAppToasts();

  /** True when the flyout can save: no test breaks, or the user already saw the broken tests. */
  const confirmItems = useCallback(
    async (items: RuleTestExceptionItem[]): Promise<boolean> => {
      if (!rule || !isSupported || tests.length === 0) {
        return true;
      }
      const key = JSON.stringify(items);
      if (check?.key === key) {
        return true;
      }
      setIsChecking(true);
      try {
        const results: RuleTestRunResult[] = [];
        for (const ids of chunk(
          tests.map(({ id }) => id),
          MAX_RULE_TESTS_PER_RUN
        )) {
          const response = await runRuleTests({
            rule_id: rule.rule_id,
            test_ids: ids,
            exception_items: items,
          });
          results.push(...response.results);
        }
        const changedIds = new Set(items.map(getItemId));
        // A test breaks when it fails and a new or changed item removes its events, or when it
        // passed before (for example, a changed item no longer hides a false positive).
        const broken = results.flatMap(({ test_id: testId, result }) => {
          const test = tests.find(({ id }) => id === testId);
          if (result.status !== 'failed' || !test) {
            return [];
          }
          const matches = (result.exception_matches ?? []).filter(({ item_id: id }) =>
            changedIds.has(id)
          );
          if (matches.length) {
            return [
              {
                testId: test.id,
                testName: test.name,
                why: matches.map(getExceptionMatchText).join(' '),
              },
            ];
          }
          return test.last_result?.status === 'passed'
            ? [{ testId: test.id, testName: test.name, why: getShortWhy(result) ?? result.reason }]
            : [];
        });
        setCheck({ key, broken });
        return broken.length === 0;
      } catch (error) {
        // A failed check must not block the exception. The toast says that the tests did not run.
        addError(error, { title: i18n.RUN_ERROR });
        return true;
      } finally {
        setIsChecking(false);
      }
    },
    [addError, check?.key, isSupported, rule, tests]
  );

  const getBrokenTests = useCallback(
    (items: RuleTestExceptionItem[]): BrokenRuleTest[] =>
      check?.key === JSON.stringify(items) ? check.broken : [],
    [check]
  );

  return { confirmItems, getBrokenTests, isChecking, hasTests: isSupported && tests.length > 0 };
};
