/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { EuiCallOut, EuiText } from '@elastic/eui';
import type {
  RuleTestImported,
  RuleTestResult,
} from '../../../../common/api/detection_engine/rule_tests';
import { getRuleTypeLabel } from '../../../agent_builder/attachment_types/rule/helpers';
import * as i18n from '../translations';

/** The old and the new rule type when a result ran on another rule type. */
export interface RuleTypeChange {
  from: string;
  to: string;
}

/** A saved query rule reads the same events as a custom query rule. */
const toTypeFamily = (ruleType: string): string =>
  ruleType === 'saved_query' ? 'query' : ruleType;

/**
 * A test belongs to the rule, not to one rule version. When the rule type changes, the events
 * of the test may not fit the new type: its last result needs review.
 */
export const getRuleTypeChange = (
  result: Pick<RuleTestResult, 'rule_type'> | null | undefined,
  ruleType: string
): RuleTypeChange | null =>
  result?.rule_type && toTypeFamily(result.rule_type) !== toTypeFamily(ruleType)
    ? { from: getRuleTypeLabel(result.rule_type), to: getRuleTypeLabel(ruleType) }
    : null;

export const RuleTypeChangedCallout = ({ change }: { change: RuleTypeChange }) => (
  <EuiCallOut
    announceOnMount
    color="warning"
    iconType="warning"
    size="s"
    title={i18n.NEEDS_REVIEW_TYPE_CHANGED(change.from, change.to)}
    data-test-subj="ruleTestTypeChanged"
  />
);

/** One line about a test from a rules import: its last result in the source cluster. */
export const ImportedTestLine = ({ imported }: { imported: RuleTestImported }) => {
  const { exported_result: exportedResult } = imported;
  const text = !exportedResult
    ? i18n.IMPORTED_NOT_RUN
    : exportedResult.rule_version != null
    ? i18n.IMPORTED_RESULT(exportedResult.status, exportedResult.rule_version)
    : i18n.IMPORTED_RESULT_NO_VERSION(exportedResult.status);
  return (
    <EuiText size="xs" color="subdued" data-test-subj="ruleTestImported">
      {text}
    </EuiText>
  );
};
