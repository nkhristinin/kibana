/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useState } from 'react';
import {
  EuiButton,
  EuiContextMenuItem,
  EuiContextMenuPanel,
  EuiFlexGroup,
  EuiFlexItem,
  EuiPanel,
  EuiPopover,
  EuiSpacer,
  EuiText,
  EuiTitle,
} from '@elastic/eui';
import type { RuleResponse } from '../../../../../common/api/detection_engine/model/rule_schema';
import type {
  RuleTestEventCheck,
  RuleTestIndicator,
} from '../../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TEST_EVENTS } from '../../../../../common/detection_engine/rule_tests/constants';
import { INDICATOR_TIMESTAMP_FIELD } from '../../../../../common/detection_engine/rule_tests/utils';
import * as i18n from '../../translations';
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
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const select = (action: () => void) => () => {
    setIsMenuOpen(false);
    action();
  };

  return (
    <section data-test-subj="ruleTestIndicators">
      <EuiFlexGroup alignItems="flexEnd" justifyContent="spaceBetween" responsive={false}>
        <EuiFlexItem>
          <EuiTitle size="xs">
            <h3>{i18n.INDICATORS_TITLE(indicators.length)}</h3>
          </EuiTitle>
          <EuiText size="xs" color="subdued">
            {i18n.INDICATORS_HELP}
          </EuiText>
        </EuiFlexItem>
        {!isReadOnly && (
          <EuiFlexItem grow={false}>
            <EuiPopover
              isOpen={isMenuOpen}
              closePopover={() => setIsMenuOpen(false)}
              panelPaddingSize="none"
              anchorPosition="downRight"
              aria-label={i18n.ADD_INDICATORS}
              button={
                <EuiButton
                  size="s"
                  iconType="chevronSingleDown"
                  iconSide="right"
                  isDisabled={isLocked || indicators.length >= MAX_RULE_TEST_EVENTS}
                  onClick={() => setIsMenuOpen((open) => !open)}
                  data-test-subj="ruleTestAddIndicatorsButton"
                >
                  {i18n.ADD_INDICATORS}
                </EuiButton>
              }
            >
              <EuiContextMenuPanel
                items={[
                  <EuiContextMenuItem
                    key="new"
                    icon="plusCircle"
                    onClick={select(onNew)}
                    data-test-subj="ruleTestAddIndicatorNew"
                  >
                    {i18n.NEW_INDICATOR}
                  </EuiContextMenuItem>,
                  <EuiContextMenuItem
                    key="paste"
                    icon="copy"
                    onClick={select(onPaste)}
                    data-test-subj="ruleTestAddIndicatorsPaste"
                  >
                    {i18n.ADD_EVENTS_PASTE}
                  </EuiContextMenuItem>,
                ]}
              />
            </EuiPopover>
          </EuiFlexItem>
        )}
      </EuiFlexGroup>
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
