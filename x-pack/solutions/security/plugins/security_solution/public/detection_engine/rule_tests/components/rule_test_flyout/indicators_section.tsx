/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { EuiFlexGroup, EuiFlexItem, EuiPanel, EuiSpacer, EuiText, EuiTitle } from '@elastic/eui';
import type { RuleResponse } from '../../../../../common/api/detection_engine/model/rule_schema';
import type {
  RuleTestEventCheck,
  RuleTestIndicator,
} from '../../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TEST_EVENTS } from '../../../../../common/detection_engine/rule_tests/constants';
import { INDICATOR_TIMESTAMP_FIELD } from '../../../../../common/detection_engine/rule_tests/utils';
import * as i18n from '../../translations';
import { SplitActionButton } from '../split_action_button';
import { EventsTimeline } from './events_timeline';

const INDICATOR_TIMESTAMP_FIELDS = [INDICATOR_TIMESTAMP_FIELD];

interface IndicatorsSectionProps {
  rule: RuleResponse;
  indicators: RuleTestIndicator[];
  indicatorFields: string[];
  /** The checks of the last run against the threat query, when the run used these indicators. */
  checks: RuleTestEventCheck[] | undefined;
  selectedPosition: number | undefined;
  isReadOnly: boolean;
  isLocked: boolean;
  onNew: () => void;
  onPaste: () => void;
  onOpen: (position: number) => void;
  onCopy: (position: number) => void;
  onDelete: (position: number) => void;
}

/** The threat indicators of a test of an indicator match rule, under the events. */
export const IndicatorsSection = ({
  rule,
  indicators,
  indicatorFields,
  checks,
  selectedPosition,
  isReadOnly,
  isLocked,
  onNew,
  onPaste,
  onOpen,
  onCopy,
  onDelete,
}: IndicatorsSectionProps) => {
  return (
    <section data-test-subj="ruleTestIndicators">
      <EuiFlexGroup alignItems="center" justifyContent="spaceBetween" responsive={false}>
        <EuiFlexItem>
          <EuiTitle size="xs">
            <h3>{i18n.INDICATORS_TITLE(indicators.length)}</h3>
          </EuiTitle>
        </EuiFlexItem>
        {!isReadOnly && (
          <EuiFlexItem grow={false}>
            <SplitActionButton
              size="s"
              label={i18n.ADD_INDICATOR}
              iconType="plusCircle"
              onClick={onNew}
              isDisabled={isLocked || indicators.length >= MAX_RULE_TEST_EVENTS}
              menuLabel={i18n.MORE_WAYS_TO_ADD_INDICATORS}
              items={[
                {
                  id: 'paste',
                  label: i18n.ADD_EVENTS_PASTE,
                  icon: 'copy',
                  onClick: onPaste,
                  'data-test-subj': 'ruleTestAddIndicatorsPaste',
                },
              ]}
              data-test-subj="ruleTestAddIndicatorsButton"
            />
          </EuiFlexItem>
        )}
      </EuiFlexGroup>
      <EuiText size="xs" color="subdued">
        {i18n.INDICATORS_HELP}
      </EuiText>
      <EuiSpacer size="m" />
      {indicators.length === 0 ? (
        <EuiPanel color="subdued" paddingSize="m" hasShadow={false}>
          <EuiText size="s" color="subdued">
            {i18n.INDICATORS_EMPTY}
          </EuiText>
        </EuiPanel>
      ) : (
        <EventsTimeline
          rule={rule}
          kind="indicator"
          events={indicators}
          ruleFields={indicatorFields}
          timestampFields={INDICATOR_TIMESTAMP_FIELDS}
          checks={checks}
          selectedPosition={selectedPosition}
          isReadOnly={isReadOnly}
          isLocked={isLocked}
          isFull={indicators.length >= MAX_RULE_TEST_EVENTS}
          onOpen={onOpen}
          onCopy={onCopy}
          onDelete={onDelete}
        />
      )}
    </section>
  );
};
