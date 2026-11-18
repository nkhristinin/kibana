/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useCallback, useState } from 'react';
import {
  EuiCheckbox,
  EuiFlexGroup,
  EuiFlexItem,
  EuiRadioGroup,
  EuiSpacer,
  EuiText,
  EuiIconTip,
} from '@elastic/eui';
import type { BulkDuplicateRules } from '../../../../../../common/api/detection_engine/rule_management';
import { DuplicateOptions } from '../../../../../../common/detection_engine/rule_management/constants';
import { useUserPrivileges } from '../../../../../common/components/user_privileges';
import { bulkDuplicateRuleActions as i18n } from './translations';

interface DuplicateOptionsRadioGroupProps {
  rulesCount: number;
  selectedOption: DuplicateOptions;
  disabled?: boolean;
  onChange: (option: DuplicateOptions) => void;
}

export const DuplicateOptionsRadioGroup = ({
  rulesCount,
  selectedOption,
  disabled = false,
  onChange,
}: DuplicateOptionsRadioGroupProps) => {
  const handleRadioChange = useCallback(
    (optionId: string) => {
      onChange(optionId as DuplicateOptions);
    },
    [onChange]
  );

  return (
    <EuiRadioGroup
      name="duplicateExceptionOption"
      options={[
        {
          id: DuplicateOptions.withExceptions,
          disabled,
          label: (
            <EuiFlexGroup gutterSize="xs" alignItems="center" responsive={false}>
              <EuiFlexItem grow={false}>
                <EuiText size="s">
                  {i18n.DUPLICATE_EXCEPTIONS_INCLUDE_EXPIRED_EXCEPTIONS_LABEL(rulesCount)}
                </EuiText>
              </EuiFlexItem>
              <EuiFlexItem grow={false}>
                <EuiIconTip content={i18n.DUPLICATE_TOOLTIP} position="bottom" />
              </EuiFlexItem>
            </EuiFlexGroup>
          ),
          'data-test-subj': DuplicateOptions.withExceptions,
        },
        {
          id: DuplicateOptions.withExceptionsExcludeExpiredExceptions,
          disabled,
          label: (
            <EuiFlexGroup gutterSize="xs" alignItems="center" responsive={false}>
              <EuiFlexItem grow={false}>
                <EuiText size="s">{i18n.DUPLICATE_EXCEPTIONS_TEXT(rulesCount)}</EuiText>
              </EuiFlexItem>
              <EuiFlexItem grow={false}>
                <EuiIconTip content={i18n.DUPLICATE_TOOLTIP} position="bottom" />
              </EuiFlexItem>
            </EuiFlexGroup>
          ),
          'data-test-subj': DuplicateOptions.withExceptionsExcludeExpiredExceptions,
        },
        {
          id: DuplicateOptions.withoutExceptions,
          label: i18n.DUPLICATE_WITHOUT_EXCEPTIONS_TEXT(rulesCount),
          'data-test-subj': DuplicateOptions.withoutExceptions,
        },
      ]}
      idSelected={selectedOption}
      onChange={handleRadioChange}
    />
  );
};

/** The choice of the user in a duplicate confirmation: the exceptions and the rule tests. */
export interface DuplicateConfirmation {
  option: DuplicateOptions;
  includeTests: boolean;
}

/** The `duplicate` options of the bulk action for a duplicate confirmation. */
export const getDuplicatePayload = ({
  option,
  includeTests,
}: DuplicateConfirmation): NonNullable<BulkDuplicateRules['duplicate']> => ({
  include_exceptions:
    option === DuplicateOptions.withExceptions ||
    option === DuplicateOptions.withExceptionsExcludeExpiredExceptions,
  include_expired_exceptions: option !== DuplicateOptions.withExceptionsExcludeExpiredExceptions,
  include_tests: includeTests,
});

/** The duplicate options: the exceptions (radio group) and the rule tests (check box). */
export const useDuplicateOptionsRadioGroup = ({ rulesCount }: { rulesCount: number }) => {
  const {
    exceptions: { edit: canEditExceptions },
  } = useUserPrivileges().rulesPrivileges;

  const [selectedOption, setSelectedOption] = useState(
    canEditExceptions ? DuplicateOptions.withExceptions : DuplicateOptions.withoutExceptions
  );
  const [includeTests, setIncludeTests] = useState(true);
  const toggleTests = useCallback(() => setIncludeTests((current) => !current), []);

  const options = (
    <>
      <DuplicateOptionsRadioGroup
        rulesCount={rulesCount}
        selectedOption={selectedOption}
        disabled={!canEditExceptions}
        onChange={setSelectedOption}
      />
      <EuiSpacer size="m" />
      <EuiCheckbox
        id="duplicateRuleTests"
        data-test-subj="duplicateRuleTests"
        label={i18n.DUPLICATE_RULE_TESTS_LABEL}
        checked={includeTests}
        onChange={toggleTests}
      />
      {includeTests && (
        <EuiText size="xs" color="subdued">
          {i18n.DUPLICATE_RULE_TESTS_HELP}
        </EuiText>
      )}
    </>
  );

  const confirmation: DuplicateConfirmation = { option: selectedOption, includeTests };
  return { confirmation, options };
};
