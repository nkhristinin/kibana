/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { memo, useCallback, useState } from 'react';
import { EuiButton, EuiFlexItem } from '@elastic/eui';
import { waitForNextPaint } from '../../../../common/utils/wait_for_next_paint';
import * as ruleTestsI18n from '../../../rule_tests/translations';
import * as i18n from './translations';

interface EditRuleFormButtonsProps {
  onCancel: (ev: React.SyntheticEvent) => void;
  /** Saves the rule. With `withTests`, the rule tests run on the changes first. */
  onSubmit: (options: { withTests: boolean }) => Promise<void>;
  isLoading: boolean;
  isDisabled: boolean;
  /**
   * The number of rule tests. With tests, the page has "Run N tests and save" and
   * "Save without tests". Without tests (the default), it has "Save changes".
   */
  testsCount?: number;
}

/* Keeps the submitting state local, so toggling it doesn't re-render the whole page */
export const EditRuleFormButtons = memo(function EditRuleFormButtons({
  onCancel,
  onSubmit,
  isLoading,
  isDisabled,
  testsCount = 0,
}: EditRuleFormButtonsProps): JSX.Element {
  const [isSubmitting, setIsSubmitting] = useState(false);
  // onSubmit starts with CPU-heavy synchronous form validation, which blocks the browser from
  // painting until it finishes. Waiting for the next paint first shows the loading state right away.
  const submit = useCallback(
    async (withTests: boolean) => {
      setIsSubmitting(true);

      try {
        await waitForNextPaint();
        await onSubmit({ withTests });
      } finally {
        setIsSubmitting(false);
      }
    },
    [onSubmit]
  );
  const isSaving = isSubmitting || isLoading;
  const hasTests = testsCount > 0;

  return (
    <>
      <EuiFlexItem grow={false}>
        <EuiButton iconType="cross" onClick={onCancel} isDisabled={isSaving}>
          {i18n.CANCEL}
        </EuiButton>
      </EuiFlexItem>

      {hasTests && (
        <EuiFlexItem grow={false}>
          <EuiButton
            data-test-subj="ruleEditSaveWithoutTestsButton"
            iconType="save"
            onClick={() => submit(false)}
            isDisabled={isDisabled || isSaving}
          >
            {ruleTestsI18n.SAVE_WITHOUT_TESTS}
          </EuiButton>
        </EuiFlexItem>
      )}

      <EuiFlexItem grow={false}>
        <EuiButton
          data-test-subj="ruleEditSubmitButton"
          fill
          onClick={() => submit(hasTests)}
          iconType={hasTests ? 'play' : 'save'}
          isLoading={isSaving}
          isDisabled={isDisabled}
        >
          {hasTests ? ruleTestsI18n.RUN_TESTS_AND_SAVE(testsCount) : i18n.SAVE_CHANGES}
        </EuiButton>
      </EuiFlexItem>
    </>
  );
});
