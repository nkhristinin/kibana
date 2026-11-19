/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { css } from '@emotion/react';
import {
  EuiBadge,
  EuiFlexGroup,
  EuiFlexItem,
  EuiHealth,
  EuiLoadingSpinner,
  EuiText,
  EuiToolTip,
} from '@elastic/eui';
import type {
  RuleTestExpected,
  RuleTestResult,
} from '../../../../common/api/detection_engine/rule_tests';
import * as i18n from '../translations';

export const STATUS_COLOR: Readonly<Record<RuleTestResult['status'], string>> = {
  passed: 'success',
  failed: 'danger',
  error: 'warning',
};

export const STATUS_LABEL: Readonly<Record<RuleTestResult['status'], string>> = {
  passed: i18n.STATUS_PASSED,
  failed: i18n.STATUS_FAILED,
  error: i18n.STATUS_ERROR,
};

export type RuleTestStatusFilter = 'failed' | 'not_run' | 'passed';

/** The rule that a result must match: its saved object ID and its revision. */
export interface RuleTestRuleRef {
  id: string;
  revision: number;
}

/**
 * Why a result does not show the current behavior of the rule: it ran on another rule object (a
 * prebuilt rule upgrade that changes the rule type deletes the rule and creates it again), or
 * on another revision. A result is current only when both are the same as now.
 */
export const getStaleReason = (
  result: Pick<RuleTestResult, 'rule_object_id' | 'rule_revision'>,
  rule: RuleTestRuleRef
): 'rule' | 'revision' | null => {
  if (result.rule_object_id != null && result.rule_object_id !== rule.id) {
    return 'rule';
  }
  if (result.rule_revision != null && result.rule_revision !== rule.revision) {
    return 'revision';
  }
  return null;
};

export const isResultStale = (
  result: Pick<RuleTestResult, 'rule_object_id' | 'rule_revision'>,
  rule: RuleTestRuleRef
): boolean => getStaleReason(result, rule) != null;

/** The status group of a test for the filters: a stale or missing result is "not run". */
export const getTestStatusFilter = (
  result: RuleTestResult | null,
  rule: RuleTestRuleRef
): RuleTestStatusFilter => {
  if (!result || isResultStale(result, rule)) {
    return 'not_run';
  }
  return result.status === 'passed' ? 'passed' : 'failed';
};

interface RuleTestStatusProps {
  /** The test is in a run and waits for its turn. */
  isWaiting?: boolean;
  result: RuleTestResult | null;
  rule: RuleTestRuleRef;
  isRunning: boolean;
  showReason?: boolean;
}

// Width 0 with min width 100%: the text takes the width of the table cell (the reason is
// truncated, the created line wraps), but its length does not make the column wider.
const reasonCss = css`
  width: 0;
  min-width: 100%;
`;

export const RuleTestStatus = ({
  result,
  rule,
  isRunning,
  isWaiting,
  showReason = true,
}: RuleTestStatusProps) => {
  if (isWaiting && !isRunning) {
    return <EuiHealth color="subdued">{i18n.STATUS_WAITING}</EuiHealth>;
  }
  if (isRunning) {
    return (
      <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false}>
        <EuiFlexItem grow={false}>
          <EuiLoadingSpinner size="s" />
        </EuiFlexItem>
        <EuiFlexItem grow={false}>{i18n.STATUS_RUNNING}</EuiFlexItem>
      </EuiFlexGroup>
    );
  }
  if (!result) {
    return <EuiHealth color="subdued">{i18n.STATUS_NOT_RUN}</EuiHealth>;
  }
  const staleReason = getStaleReason(result, rule);
  if (staleReason === 'rule') {
    // Revision numbers of the old rule object mean nothing for the new one.
    return (
      <div data-test-subj="ruleTestStaleRule">
        <EuiHealth color="subdued">{i18n.STATUS_STALE_RULE}</EuiHealth>
        <EuiText size="xs" color="subdued">
          {i18n.STATUS_ON_EARLIER_RULE(STATUS_LABEL[result.status])}
        </EuiText>
      </div>
    );
  }
  if (staleReason === 'revision') {
    return (
      <div>
        <EuiHealth color="subdued">{i18n.STATUS_STALE(rule.revision)}</EuiHealth>
        <EuiText size="xs" color="subdued">
          {i18n.STATUS_ON_REVISION(STATUS_LABEL[result.status], result.rule_revision ?? 0)}
        </EuiText>
      </div>
    );
  }
  // A failed test shows only what the rule created: the Expected column has the other half.
  return (
    <div>
      <EuiHealth color={STATUS_COLOR[result.status]}>{STATUS_LABEL[result.status]}</EuiHealth>
      {showReason && result.status === 'failed' && (
        <EuiText size="xs" color="danger" css={reasonCss} data-test-subj="ruleTestStatusCreated">
          {i18n.STATUS_CREATED(result.alerts_count)}
        </EuiText>
      )}
      {showReason && result.status === 'error' && (
        <div css={reasonCss}>
          <EuiToolTip content={result.reason} display="block">
            <EuiText size="xs" color="warning" className="eui-textTruncate" tabIndex={0}>
              {result.reason}
            </EuiText>
          </EuiToolTip>
        </div>
      )}
    </div>
  );
};

export const ExpectedBadge = ({ expected }: { expected: RuleTestExpected }) => {
  if (expected.outcome === 'no_alert') {
    return (
      <EuiBadge color="hollow" iconType="bellSlash">
        {i18n.EXPECT_NO_ALERT}
      </EuiBadge>
    );
  }
  return (
    <EuiBadge color="hollow" iconType="bell">
      {expected.count != null ? i18n.EXPECT_EXACT(expected.count) : i18n.EXPECT_ALERT}
    </EuiBadge>
  );
};
