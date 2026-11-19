/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback, useState } from 'react';
import type {
  RuleTestsBulkRuleFilter,
  SelectBulkRuleTestsRulesResponse,
} from '../../../../common/api/detection_engine/rule_tests';
import { useAppToasts } from '../../../common/hooks/use_app_toasts';
import { selectBulkRuleTestsRules } from '../api/api';
import { useStartBulkRuleTestsMutation } from '../api/use_bulk_rule_tests';
import * as i18n from '../translations';

interface PendingBulkRun {
  filter: RuleTestsBulkRuleFilter;
  selection: SelectBulkRuleTestsRulesResponse;
}

/**
 * The "Run tests" bulk action: finds the rules of the filter with tests, asks for a
 * confirmation with the counts, then starts the bulk run in the background.
 */
export const useBulkRunRuleTests = () => {
  const { addError, addSuccess, addInfo } = useAppToasts();
  const { mutateAsync: startBulkRun } = useStartBulkRuleTestsMutation();
  const [pending, setPending] = useState<PendingBulkRun>();

  const prepareBulkRun = useCallback(
    async (filter: RuleTestsBulkRuleFilter) => {
      try {
        setPending({ filter, selection: await selectBulkRuleTestsRules(filter) });
      } catch (error) {
        addError(error, { title: i18n.BULK_RUN_SELECT_ERROR });
      }
    },
    [addError]
  );

  const cancelBulkRun = useCallback(() => setPending(undefined), []);

  const confirmBulkRun = useCallback(async () => {
    if (!pending) {
      return;
    }
    setPending(undefined);
    try {
      const { already_running: alreadyRunning } = await startBulkRun(pending.filter);
      if (alreadyRunning) {
        addInfo(i18n.BULK_RUN_ALREADY_RUNNING);
      } else {
        addSuccess(i18n.BULK_RUN_STARTED);
      }
    } catch (error) {
      addError(error, { title: i18n.BULK_RUN_START_ERROR });
    }
  }, [pending, startBulkRun, addError, addInfo, addSuccess]);

  return {
    bulkRunSelection: pending?.selection,
    prepareBulkRun,
    confirmBulkRun,
    cancelBulkRun,
  };
};
