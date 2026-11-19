/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { EuiConfirmModal, EuiText, useGeneratedHtmlId } from '@elastic/eui';
import type { SelectBulkRuleTestsRulesResponse } from '../../../../common/api/detection_engine/rule_tests';
import * as i18n from '../translations';

interface BulkRunRuleTestsConfirmationProps {
  selection: SelectBulkRuleTestsRulesResponse;
  onCancel: () => void;
  onConfirm: () => void;
}

/** The confirmation of the "Run tests" bulk action: the rules that run and the rules that are skipped. */
export const BulkRunRuleTestsConfirmation = ({
  selection: { total, skipped },
  onCancel,
  onConfirm,
}: BulkRunRuleTestsConfirmationProps) => {
  const titleId = useGeneratedHtmlId();
  return (
    <EuiConfirmModal
      aria-labelledby={titleId}
      titleProps={{ id: titleId }}
      title={total > 0 ? i18n.BULK_RUN_CONFIRM_TITLE(total) : i18n.BULK_RUN_CONFIRM_NO_RULES_TITLE}
      onCancel={onCancel}
      onConfirm={onConfirm}
      confirmButtonText={i18n.BULK_RUN_CONFIRM_BUTTON}
      cancelButtonText={i18n.BULK_RUN_CANCEL_BUTTON}
      confirmButtonDisabled={total === 0}
      defaultFocusedButton={total > 0 ? 'confirm' : 'cancel'}
      data-test-subj="bulkRunRuleTestsConfirmation"
    >
      <EuiText size="s">
        {total > 0 && <p>{i18n.BULK_RUN_CONFIRM_BODY}</p>}
        {skipped > 0 && <p>{i18n.BULK_RUN_CONFIRM_SKIPPED(skipped)}</p>}
      </EuiText>
    </EuiConfirmModal>
  );
};
