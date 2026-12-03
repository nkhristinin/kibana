/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { ComponentType } from 'react';
import React, { Fragment, useCallback, useState } from 'react';
import { EuiLink, EuiSpacer, EuiText } from '@elastic/eui';
import type { KbnCalloutProps } from '@kbn/ui-callout';
import {
  KbnDangerCallout,
  KbnInfoCallout,
  KbnSuccessCallout,
  KbnWarningCallout,
} from '@kbn/ui-callout';
import type {
  RuleTestsBulkFailedRule,
  RuleTestsBulkRun,
} from '../../../../common/api/detection_engine/rule_tests';
import { SecurityPageName } from '../../../../common/constants';
import { getRuleDetailsTabUrl } from '../../../common/components/link_to/redirect_to_detection_engine';
import { useSecuritySolutionLinkProps } from '../../../common/components/links/link_props';
import { RuleDetailTabs } from '../../rule_details_ui/pages/rule_details/use_rule_details_tabs';
import { useUserPrivileges } from '../../../common/components/user_privileges';
import { useAppToasts } from '../../../common/hooks/use_app_toasts';
import { useKibana } from '../../../common/lib/kibana';
import {
  useBulkRuleTestsStatusQuery,
  useCancelBulkRuleTestsMutation,
} from '../api/use_bulk_rule_tests';
import * as i18n from '../translations';

/** The execution ID of the last finished bulk run that the user dismissed. */
const DISMISSED_RUN_STORAGE_KEY = 'securitySolution.ruleTests.dismissedBulkRun';

const getTitle = (run: RuleTestsBulkRun): string => {
  switch (run.status) {
    case 'running':
      return run.rules_total === 0 && run.rules_done === 0
        ? i18n.BULK_RUN_SELECTING
        : i18n.BULK_RUN_RUNNING(run.rules_done, run.rules_total, run.failed);
    case 'completed':
      return i18n.BULK_RUN_COMPLETED(run.rules_done, run.failed);
    case 'cancelled':
      return i18n.BULK_RUN_CANCELLED(run.rules_done, run.rules_total);
    default:
      return i18n.BULK_RUN_FAILED(run.rules_done, run.rules_total);
  }
};

const getCallout = (run: RuleTestsBulkRun): ComponentType<KbnCalloutProps> => {
  if (run.status === 'running') {
    return KbnInfoCallout;
  }
  if (run.status === 'failed') {
    return KbnDangerCallout;
  }
  return run.status === 'completed' &&
    run.failed === 0 &&
    run.errors === 0 &&
    run.rules_not_run === 0
    ? KbnSuccessCallout
    : KbnWarningCallout;
};

/** A link to the Tests tab of a rule. A deleted rule shows its `rule_id`, with no link. */
const FailedRuleLink = ({ rule }: { rule: RuleTestsBulkFailedRule & { id: string } }) => {
  const linkProps = useSecuritySolutionLinkProps({
    deepLinkId: SecurityPageName.rules,
    path: getRuleDetailsTabUrl(rule.id, RuleDetailTabs.tests),
  });
  return (
    <EuiLink {...linkProps} data-test-subj="bulkRuleTestsFailedRule">
      {rule.name ?? rule.rule_id}
    </EuiLink>
  );
};

const FailedRules = ({ run }: { run: RuleTestsBulkRun }) => {
  const rules = run.failed_rules ?? [];
  const more = (run.failed_rules_total ?? rules.length) - rules.length;
  return (
    <EuiText size="s" data-test-subj="bulkRuleTestsFailedRules">
      {i18n.BULK_RUN_FAILED_RULES}{' '}
      {rules.map((rule, index) => (
        <Fragment key={rule.rule_id}>
          {index > 0 && ', '}
          {rule.id ? <FailedRuleLink rule={{ ...rule, id: rule.id }} /> : rule.rule_id} (
          {i18n.BULK_RUN_FAILED_RULE_TESTS(rule.tests)})
        </Fragment>
      ))}
      {more > 0 && ` ${i18n.BULK_RUN_MORE_FAILED_RULES(more)}`}
    </EuiText>
  );
};

/**
 * The bulk run of rule tests of the space on the rules page: the progress while it runs, and the
 * counts after it ends, until the user dismisses it.
 */
export const BulkRuleTestsCallout = () => {
  const { storage } = useKibana().services;
  const { addError } = useAppToasts();
  const canEditRules = useUserPrivileges().rulesPrivileges.rules.edit;
  const { data } = useBulkRuleTestsStatusQuery();
  const { mutate: cancelRun, isLoading: isCancelling } = useCancelBulkRuleTestsMutation();
  const [dismissedRunId, setDismissedRunId] = useState<string | undefined>(() =>
    storage.get(DISMISSED_RUN_STORAGE_KEY)
  );

  const run = data?.run;
  const runId = run?.execution_id;

  const dismiss = useCallback(() => {
    storage.set(DISMISSED_RUN_STORAGE_KEY, runId);
    setDismissedRunId(runId);
  }, [storage, runId]);

  const cancel = useCallback(() => {
    if (runId) {
      cancelRun(runId, {
        onError: (error) => addError(error, { title: i18n.BULK_RUN_CANCEL_ERROR }),
      });
    }
  }, [runId, cancelRun, addError]);

  if (!run || runId === dismissedRunId) {
    return null;
  }

  const isRunning = run.status === 'running';
  const Callout = getCallout(run);
  return (
    <>
      <Callout
        size="s"
        title={getTitle(run)}
        actionProps={
          isRunning && canEditRules
            ? {
                primary: {
                  children: i18n.BULK_RUN_CANCEL_RUN,
                  onClick: cancel,
                  isLoading: isCancelling,
                  'data-test-subj': 'bulkRuleTestsCancel',
                },
              }
            : undefined
        }
        onDismiss={isRunning ? undefined : dismiss}
        dismissButtonProps={{ 'aria-label': i18n.BULK_RUN_DISMISS }}
        data-test-subj="bulkRuleTestsCallout"
      >
        {run.failed_rules?.length ? <FailedRules run={run} /> : null}
      </Callout>
      <EuiSpacer size="s" />
    </>
  );
};
