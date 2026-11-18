/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useMemo, useState } from 'react';
import {
  EuiButton,
  EuiButtonEmpty,
  EuiContextMenuItem,
  EuiContextMenuPanel,
  EuiEmptyPrompt,
  EuiFlexGroup,
  EuiFlexItem,
  EuiPopover,
  EuiSpacer,
  EuiText,
  EuiTitle,
} from '@elastic/eui';
import { CodeEditor } from '@kbn/code-editor';
import { KbnDangerCallout, KbnInfoCallout } from '@kbn/ui-callout';
import type { RuleResponse } from '../../../../../common/api/detection_engine/model/rule_schema';
import type {
  RuleTestEvent,
  RuleTestEventCheck,
} from '../../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TEST_EVENTS } from '../../../../../common/detection_engine/rule_tests/constants';
import { canRuleAlertsGiveSourceEvents } from '../../../../../common/detection_engine/rule_tests/utils';
import { hasNewTermsHistoryEvent, parseEvents } from '../../utils/events';
import * as i18n from '../../translations';
import { EventsTimeline } from './events_timeline';

const JSON_EDITOR_OPTIONS = {
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  wordWrap: 'on' as const,
};

interface EventsSectionProps {
  rule: RuleResponse;
  events: RuleTestEvent[];
  ruleFields: string[];
  timestampFields: string[];
  checks: RuleTestEventCheck[] | undefined;
  selectedPosition: number | undefined;
  isReadOnly: boolean;
  /** True when the event form has changes that are not applied. */
  isLocked: boolean;
  showRequiredError: boolean;
  /** The JSON of all events while the user edits them as JSON, else null. */
  eventsJson: string | null;
  onEventsJsonChange: (json: string | null) => void;
  onApplyJson: (events: RuleTestEvent[]) => void;
  onNew: () => void;
  onPaste: () => void;
  onFromAlert: () => void;
  onOpen: (position: number) => void;
  onCopy: (position: number) => void;
  onDelete: (position: number) => void;
}

/** The events of a test: the title and the actions, the timeline, or the JSON of all events. */
export const EventsSection = ({
  rule,
  events,
  ruleFields,
  timestampFields,
  checks,
  selectedPosition,
  isReadOnly,
  isLocked,
  showRequiredError,
  eventsJson,
  onEventsJsonChange,
  onApplyJson,
  onNew,
  onPaste,
  onFromAlert,
  onOpen,
  onCopy,
  onDelete,
}: EventsSectionProps) => {
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const canUseAlerts = canRuleAlertsGiveSourceEvents(rule);
  const isEditingJson = eventsJson != null;
  const parsedJson = useMemo(
    () => (eventsJson != null ? parseEvents(eventsJson) : null),
    [eventsJson]
  );
  const jsonError =
    parsedJson?.error ??
    (parsedJson && parsedJson.events.length > MAX_RULE_TEST_EVENTS
      ? i18n.TOO_MANY_EVENTS(MAX_RULE_TEST_EVENTS)
      : undefined);

  const select = (action: () => void) => () => {
    setIsAddMenuOpen(false);
    action();
  };

  const addEventsButton = (
    <EuiPopover
      isOpen={isAddMenuOpen}
      closePopover={() => setIsAddMenuOpen(false)}
      panelPaddingSize="none"
      anchorPosition="downRight"
      aria-label={i18n.ADD_EVENTS}
      button={
        <EuiButton
          size="s"
          iconType="chevronSingleDown"
          iconSide="right"
          onClick={() => setIsAddMenuOpen((open) => !open)}
          isDisabled={
            isReadOnly || isEditingJson || isLocked || events.length >= MAX_RULE_TEST_EVENTS
          }
          data-test-subj="ruleTestAddEventsButton"
        >
          {i18n.ADD_EVENTS}
        </EuiButton>
      }
    >
      <EuiContextMenuPanel
        items={[
          <EuiContextMenuItem
            key="new"
            icon="plusCircle"
            onClick={select(onNew)}
            data-test-subj="ruleTestAddEventsNew"
          >
            {i18n.NEW_EVENT}
          </EuiContextMenuItem>,
          <EuiContextMenuItem
            key="paste"
            icon="copy"
            onClick={select(onPaste)}
            data-test-subj="ruleTestAddEventsPaste"
          >
            {i18n.ADD_EVENTS_PASTE}
          </EuiContextMenuItem>,
          <EuiContextMenuItem
            key="alert"
            icon="bell"
            disabled={!canUseAlerts}
            toolTipContent={canUseAlerts ? undefined : i18n.ALERT_EVENTS_NOT_AVAILABLE}
            onClick={select(onFromAlert)}
            data-test-subj="ruleTestAddEventsAlert"
          >
            {i18n.ADD_EVENTS_ALERT}
          </EuiContextMenuItem>,
        ]}
      />
    </EuiPopover>
  );

  const renderBody = () => {
    if (eventsJson != null) {
      return (
        <>
          <CodeEditor
            languageId="json"
            value={eventsJson}
            onChange={onEventsJsonChange}
            height={400}
            aria-label={i18n.PASTE_EDITOR_LABEL}
            options={JSON_EDITOR_OPTIONS}
            dataTestSubj="ruleTestEventsJsonEditor"
          />
          <EuiSpacer size="s" />
          {jsonError && <KbnDangerCallout size="s" title={i18n.INVALID_JSON} text={jsonError} />}
          <EuiSpacer size="s" />
          <EuiFlexGroup gutterSize="s" justifyContent="flexEnd" responsive={false}>
            <EuiFlexItem grow={false}>
              <EuiButtonEmpty size="s" onClick={() => onEventsJsonChange(null)}>
                {i18n.CANCEL}
              </EuiButtonEmpty>
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiButton
                size="s"
                fill
                onClick={() => parsedJson && !jsonError && onApplyJson(parsedJson.events)}
                isDisabled={!!jsonError}
                data-test-subj="ruleTestEventsJsonApply"
              >
                {i18n.APPLY}
              </EuiButton>
            </EuiFlexItem>
          </EuiFlexGroup>
        </>
      );
    }
    if (events.length === 0) {
      return (
        <EuiEmptyPrompt
          color="subdued"
          iconType="document"
          titleSize="xs"
          title={<h4>{i18n.EVENTS_EMPTY_TITLE}</h4>}
          body={<p>{i18n.EVENTS_EMPTY_BODY}</p>}
          actions={
            isReadOnly
              ? undefined
              : [
                  <EuiButton key="new" size="s" fill iconType="plusCircle" onClick={onNew}>
                    {i18n.NEW_EVENT}
                  </EuiButton>,
                  addEventsButton,
                ]
          }
        />
      );
    }
    return (
      <EventsTimeline
        rule={rule}
        kind="event"
        events={events}
        ruleFields={ruleFields}
        timestampFields={timestampFields}
        checks={checks}
        selectedPosition={selectedPosition}
        isReadOnly={isReadOnly}
        isLocked={isLocked}
        isFull={events.length >= MAX_RULE_TEST_EVENTS}
        onOpen={onOpen}
        onCopy={onCopy}
        onDelete={onDelete}
      />
    );
  };

  return (
    <section data-test-subj="ruleTestEvents">
      <EuiFlexGroup alignItems="flexEnd" justifyContent="spaceBetween" responsive={false}>
        <EuiFlexItem>
          <EuiTitle size="xs">
            <h3>{i18n.EVENTS_TITLE(events.length)}</h3>
          </EuiTitle>
          <EuiText size="xs" color="subdued">
            {i18n.EVENTS_HELP}
          </EuiText>
        </EuiFlexItem>
        {events.length > 0 && !isReadOnly && !isEditingJson && (
          <>
            <EuiFlexItem grow={false}>
              <EuiButtonEmpty
                size="s"
                iconType="code"
                isDisabled={isLocked}
                onClick={() => onEventsJsonChange(JSON.stringify(events, null, 2))}
                data-test-subj="ruleTestEditAsJson"
              >
                {i18n.EDIT_AS_JSON}
              </EuiButtonEmpty>
            </EuiFlexItem>
            <EuiFlexItem grow={false}>{addEventsButton}</EuiFlexItem>
          </>
        )}
      </EuiFlexGroup>
      <EuiSpacer size="m" />
      {showRequiredError && (
        <>
          <EuiText size="xs" color="danger">
            {i18n.EVENTS_REQUIRED}
          </EuiText>
          <EuiSpacer size="s" />
        </>
      )}
      {rule.type === 'new_terms' &&
        events.length > 0 &&
        !isEditingJson &&
        !hasNewTermsHistoryEvent(rule, events, timestampFields) && (
          <>
            <KbnInfoCallout
              size="s"
              title={i18n.NEW_TERMS_NO_HISTORY_TITLE}
              text={i18n.NEW_TERMS_NO_HISTORY_BODY}
              data-test-subj="ruleTestNewTermsNoHistory"
            />
            <EuiSpacer size="m" />
          </>
        )}
      {renderBody()}
    </section>
  );
};
