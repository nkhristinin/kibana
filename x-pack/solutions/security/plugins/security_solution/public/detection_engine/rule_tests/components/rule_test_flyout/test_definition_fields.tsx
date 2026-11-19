/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import {
  EuiButtonEmpty,
  EuiButtonGroup,
  EuiCheckbox,
  EuiFieldNumber,
  EuiFieldText,
  EuiFlexGroup,
  EuiFlexItem,
  EuiFormRow,
  EuiSpacer,
  EuiText,
  EuiTextArea,
  EuiToolTip,
} from '@elastic/eui';
import type {
  RuleTest,
  RuleTestExpected,
  RuleTestExpectedOutcome,
} from '../../../../../common/api/detection_engine/rule_tests';
import * as i18n from '../../translations';

const MAX_EXPECTED_COUNT = 1000;

/** The name, the description and the expected result of a test, as the form edits them. */
export interface TestDefinition {
  name: string;
  description: string;
  isDescriptionOpen: boolean;
  outcome: RuleTestExpectedOutcome;
  isExactCount: boolean;
  /** The text of the count input. */
  count: string;
}

export const toTestDefinition = (
  test: Pick<RuleTest, 'name' | 'description' | 'expected'> | undefined
): TestDefinition => ({
  name: test?.name ?? '',
  description: test?.description ?? '',
  isDescriptionOpen: !!test?.description,
  outcome: test?.expected.outcome ?? 'alert',
  isExactCount: test?.expected.count != null,
  count: test?.expected.count?.toString() ?? '1',
});

export const isValidCount = (count: string): boolean => {
  const value = Number(count);
  return Number.isInteger(value) && value >= 1 && value <= MAX_EXPECTED_COUNT;
};

export const getExpected = ({
  outcome,
  isExactCount,
  count,
}: TestDefinition): RuleTestExpected => ({
  outcome,
  ...(outcome === 'alert' && isExactCount && isValidCount(count) ? { count: Number(count) } : {}),
});

interface TestDefinitionFieldsProps {
  idPrefix: string;
  definition: TestDefinition;
  isReadOnly: boolean;
  nameError: string | undefined;
  countError: boolean;
  showErrors: boolean;
  onChange: (patch: Partial<TestDefinition>) => void;
}

/**
 * The top of the test form, in one column: the name, an optional description and the expected
 * result. The main flyout is about 40% of the window wide.
 */
export const TestDefinitionFields = ({
  idPrefix,
  definition: { name, description, isDescriptionOpen, outcome, isExactCount, count },
  isReadOnly,
  nameError,
  countError,
  showErrors,
  onChange,
}: TestDefinitionFieldsProps) => (
  <>
    <EuiFormRow
      label={i18n.NAME_LABEL}
      fullWidth
      isInvalid={showErrors && !!nameError}
      error={nameError}
    >
      <EuiFieldText
        fullWidth
        value={name}
        placeholder={i18n.NAME_PLACEHOLDER}
        isInvalid={showErrors && !!nameError}
        disabled={isReadOnly}
        maxLength={256}
        onChange={(change) => onChange({ name: change.target.value })}
        data-test-subj="ruleTestNameInput"
      />
    </EuiFormRow>
    {isDescriptionOpen ? (
      <EuiFormRow label={i18n.DESCRIPTION_LABEL} fullWidth>
        <EuiTextArea
          fullWidth
          rows={2}
          value={description}
          placeholder={i18n.DESCRIPTION_PLACEHOLDER}
          disabled={isReadOnly}
          maxLength={2000}
          onChange={(change) => onChange({ description: change.target.value })}
          data-test-subj="ruleTestDescriptionInput"
        />
      </EuiFormRow>
    ) : (
      !isReadOnly && (
        <div>
          <EuiButtonEmpty
            size="xs"
            flush="left"
            iconType="plusCircle"
            onClick={() => onChange({ isDescriptionOpen: true })}
            data-test-subj="ruleTestAddDescription"
          >
            {i18n.ADD_DESCRIPTION}
          </EuiButtonEmpty>
          <EuiSpacer size="s" />
        </div>
      )
    )}
    <EuiFormRow
      label={i18n.EXPECTED_LABEL}
      fullWidth
      isInvalid={countError}
      error={countError ? i18n.COUNT_INVALID : undefined}
    >
      <EuiFlexGroup gutterSize="m" alignItems="center" responsive={false} wrap>
        <EuiFlexItem grow={false}>
          <EuiButtonGroup
            legend={i18n.EXPECTED_LABEL}
            isDisabled={isReadOnly}
            idSelected={outcome}
            onChange={(id) => onChange({ outcome: id as RuleTestExpectedOutcome })}
            options={[
              { id: 'alert', label: i18n.EXPECT_ALERT, iconType: 'bell' },
              { id: 'no_alert', label: i18n.EXPECT_NO_ALERT, iconType: 'bellSlash' },
            ]}
            data-test-subj="ruleTestExpectedOutcome"
          />
        </EuiFlexItem>
        {outcome === 'alert' && (
          <EuiFlexItem grow={false}>
            <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false}>
              <EuiFlexItem grow={false}>
                <EuiToolTip content={i18n.COUNT_HELP}>
                  <EuiCheckbox
                    id={`${idPrefix}-exact`}
                    label={i18n.EXACT_COUNT_LABEL}
                    checked={isExactCount}
                    disabled={isReadOnly}
                    onChange={(change) => onChange({ isExactCount: change.target.checked })}
                    data-test-subj="ruleTestExactCount"
                  />
                </EuiToolTip>
              </EuiFlexItem>
              <EuiFlexItem grow={false}>
                <EuiFieldNumber
                  compressed
                  min={1}
                  max={MAX_EXPECTED_COUNT}
                  step={1}
                  value={count}
                  isInvalid={countError}
                  disabled={isReadOnly || !isExactCount}
                  aria-label={i18n.COUNT_LABEL}
                  onChange={(change) => onChange({ count: change.target.value })}
                  css={{ width: 80 }}
                  data-test-subj="ruleTestCountInput"
                />
              </EuiFlexItem>
              <EuiFlexItem grow={false}>
                <EuiText size="s" color={isExactCount ? 'default' : 'subdued'}>
                  {i18n.ALERTS_UNIT}
                </EuiText>
              </EuiFlexItem>
            </EuiFlexGroup>
          </EuiFlexItem>
        )}
      </EuiFlexGroup>
    </EuiFormRow>
  </>
);
