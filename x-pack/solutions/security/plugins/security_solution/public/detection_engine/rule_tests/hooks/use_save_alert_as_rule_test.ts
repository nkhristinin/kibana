/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback } from 'react';
import { useAppToasts } from '../../../common/hooks/use_app_toasts';
import { createRuleTest, fetchAlertEvents } from '../api/api';
import { runSavedRuleTests, useInvalidateFindRuleTestsQuery } from '../api/use_rule_tests';
import { STATUS_LABEL } from '../components/rule_test_status';
import * as i18n from '../translations';

/**
 * Saves the events of an alert as a "no alert" test of its rule, and runs it. The exception
 * flyout calls it after it adds an exception from the alert.
 */
export const useSaveAlertAsRuleTest = () => {
  const { addError, addSuccess } = useAppToasts();
  const invalidateRuleTests = useInvalidateFindRuleTestsQuery();

  return useCallback(
    async ({
      ruleId,
      alertId,
      exceptionName,
    }: {
      ruleId: string;
      alertId: string;
      exceptionName: string;
    }) => {
      try {
        const { events, indicators } = await fetchAlertEvents(alertId);
        const test = await createRuleTest({
          rule_id: ruleId,
          name: exceptionName,
          description: i18n.ALERT_TEST_DESCRIPTION(exceptionName),
          expected: { outcome: 'no_alert' },
          events,
          ...(indicators?.length ? { indicators } : {}),
          source: { type: 'alert', alert_id: alertId },
        });
        const [run] = await runSavedRuleTests(ruleId, [test.id]);
        await invalidateRuleTests();
        addSuccess(i18n.ALERT_TEST_SAVED(test.name, run ? STATUS_LABEL[run.result.status] : ''));
      } catch (error) {
        addError(error, { title: i18n.ALERT_TEST_ERROR });
      }
    },
    [addError, addSuccess, invalidateRuleTests]
  );
};
