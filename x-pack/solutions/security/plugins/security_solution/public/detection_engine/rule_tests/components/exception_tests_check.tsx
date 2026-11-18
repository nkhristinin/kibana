/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { EuiCheckbox, EuiSpacer, EuiText, useGeneratedHtmlId } from '@elastic/eui';
import { KbnWarningCallout } from '@kbn/ui-callout';
import type { BrokenRuleTest } from '../hooks/use_exception_test_check';
import * as i18n from '../translations';

/**
 * The tests that a new or changed exception breaks, in the exception flyout. A shared exception
 * list can belong to more rules. Only the rule of the flyout is tested.
 */
export const ExceptionTestsCallout = ({
  broken,
  isSharedList,
}: {
  broken: BrokenRuleTest[];
  isSharedList: boolean;
}) => {
  if (broken.length === 0 && !isSharedList) {
    return null;
  }
  return (
    <>
      {broken.length > 0 && (
        <KbnWarningCallout
          size="s"
          title={i18n.EXCEPTION_BREAKS_TESTS(broken.length)}
          data-test-subj="exceptionBreaksRuleTests"
        >
          <ul>
            {broken.map(({ testId, testName, why }) => (
              <li key={testId}>
                <strong>{testName}</strong>
                {`: ${why}`}
              </li>
            ))}
          </ul>
          <p>{i18n.EXCEPTION_BREAKS_TESTS_HINT}</p>
        </KbnWarningCallout>
      )}
      {isSharedList && (
        <>
          {broken.length > 0 && <EuiSpacer size="s" />}
          <EuiText size="xs" color="subdued" data-test-subj="exceptionSharedListTestsNote">
            {i18n.EXCEPTION_SHARED_LIST_NOTE}
          </EuiText>
        </>
      )}
      <EuiSpacer size="m" />
    </>
  );
};

/** In the add exception flyout from an alert: save the events of the alert as a "no alert" test. */
export const SaveAlertAsTestCheckbox = ({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => {
  const id = useGeneratedHtmlId({ prefix: 'saveAlertAsRuleTest' });
  return (
    <EuiCheckbox
      id={id}
      label={i18n.SAVE_ALERT_AS_TEST}
      checked={checked}
      onChange={(change) => onChange(change.target.checked)}
      data-test-subj="saveAlertAsRuleTest"
    />
  );
};
