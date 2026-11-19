/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { css } from '@emotion/react';
import React, { useState } from 'react';
import {
  EuiAvatar,
  EuiBadge,
  EuiButtonEmpty,
  EuiButtonIcon,
  EuiDescriptionList,
  EuiFlexGroup,
  EuiFlexItem,
  EuiPanel,
  EuiSpacer,
  EuiText,
  EuiTimeline,
  EuiTimelineItem,
  EuiToolTip,
  useEuiTheme,
} from '@elastic/eui';
import dateMath from '@kbn/datemath';
import type { RuleResponse } from '../../../../../common/api/detection_engine/model/rule_schema';
import type { RuleTestEventCheck } from '../../../../../common/api/detection_engine/rule_tests';
import {
  DEFAULT_INDICATOR_DAYS_BEFORE_RUN,
  getDocumentValue,
} from '../../../../../common/detection_engine/rule_tests/utils';
import { flattenDocument, formatDuration, formatValue, getEventTime } from '../../utils/events';
import { MAX_RULE_TEST_EVENTS } from '../../../../../common/detection_engine/rule_tests/constants';
import * as i18n from '../../translations';
import type { TestDocument, TestDocumentKind } from './document_labels';
import { DOCUMENT_LABELS } from './document_labels';

/** With more events, the list shows this many and "Show N more events". */
const fieldNameCss = css`
  white-space: nowrap;
`;

const VISIBLE_EVENTS = 10;
const MAX_VALUE_LENGTH = 80;
const FALLBACK_FIELDS = 3;

const shorten = (value: string) =>
  value.length > MAX_VALUE_LENGTH ? `${value.slice(0, MAX_VALUE_LENGTH)}…` : value;

/** Where a new terms rule reads an event: in the run window, in the history window, or not. */
type NewTermsPhase = 'run' | 'history' | 'too_old';

const CheckBadges = ({
  check,
  kind,
  isRemovedByException,
}: {
  check: RuleTestEventCheck | undefined;
  kind: TestDocumentKind;
  isRemovedByException: boolean;
}) => {
  if (!check) {
    return null;
  }
  const isIndicator = kind === 'indicator';
  // A green "Matches the query" on an event that an exception removed hides why a test fails.
  if (isRemovedByException) {
    return (
      <EuiFlexItem grow={false}>
        <EuiBadge
          color="warning"
          iconType="minusCircle"
          data-test-subj="ruleTestRemovedByException"
        >
          {i18n.CHECK_REMOVED_BY_EXCEPTION}
        </EuiBadge>
      </EuiFlexItem>
    );
  }
  return (
    <>
      {check.matches_query === true && (
        <EuiFlexItem grow={false}>
          <EuiBadge color="success" iconType="check">
            {isIndicator ? i18n.CHECK_MATCHES_THREAT_QUERY : i18n.CHECK_MATCHES}
          </EuiBadge>
        </EuiFlexItem>
      )}
      {check.matches_query === false && (
        <EuiFlexItem grow={false}>
          <EuiBadge color="danger" iconType="cross">
            {isIndicator ? i18n.CHECK_NOT_MATCHES_THREAT_QUERY : i18n.CHECK_NOT_MATCHES}
          </EuiBadge>
        </EuiFlexItem>
      )}
      {check.in_lookback === false && !check.in_history_window && (
        <EuiFlexItem grow={false}>
          <EuiBadge color="warning" iconType="clock">
            {i18n.CHECK_OUTSIDE_LOOKBACK}
          </EuiBadge>
        </EuiFlexItem>
      )}
    </>
  );
};

const PHASE_BADGE: Readonly<Record<NewTermsPhase, { color: string; label: string }>> = {
  run: { color: 'primary', label: i18n.PHASE_RUN_WINDOW },
  history: { color: 'default', label: i18n.PHASE_HISTORY },
  too_old: { color: 'warning', label: i18n.PHASE_TOO_OLD },
};

interface EventsTimelineProps {
  rule: RuleResponse;
  kind: TestDocumentKind;
  events: TestDocument[];
  ruleFields: string[];
  timestampFields: string[];
  /** The checks of the last run, when the run used these documents. */
  checks: RuleTestEventCheck[] | undefined;
  /** The positions (from 1) of the events that a rule exception removed in the last run. */
  removedPositions?: number[];
  selectedPosition: number | undefined;
  isReadOnly: boolean;
  /** True when the event form has changes that are not applied. The actions wait for them. */
  isLocked: boolean;
  /** True when the test has the most documents of this kind. Copy is then off. */
  isFull: boolean;
  onOpen: (position: number) => void;
  onCopy: (position: number) => void;
  onDelete: (position: number) => void;
}

/**
 * The events of a test in time order, with the values of the fields that the rule uses.
 * The last item is the rule run. Threat indicators show their age at the run. A new terms
 * rule shows which events are history and which are in the run window.
 */
export const EventsTimeline = ({
  rule,
  kind,
  events,
  ruleFields,
  timestampFields,
  checks,
  removedPositions,
  selectedPosition,
  isReadOnly,
  isLocked,
  isFull,
  onOpen,
  onCopy,
  onDelete,
}: EventsTimelineProps) => {
  const { euiTheme } = useEuiTheme();
  const [showAll, setShowAll] = useState(false);
  const labels = DOCUMENT_LABELS[kind];
  const isIndicator = kind === 'indicator';
  const times = events.map((event) => getEventTime(event, timestampFields));
  const knownTimes = times.filter((time): time is number => time != null);
  const runTime = knownTimes.length ? Math.max(...knownTimes) + 1000 : undefined;
  const parseRelative = (value: string) =>
    runTime != null ? dateMath.parse(value, { forceNow: new Date(runTime) })?.valueOf() : undefined;
  const lookbackStart = parseRelative(rule.from);
  const historyStart =
    rule.type === 'new_terms' ? parseRelative(rule.history_window_start) : undefined;
  const lookback =
    runTime != null && lookbackStart != null ? formatDuration(runTime - lookbackStart) : rule.from;
  const getPhase = (time: number | undefined): NewTermsPhase | undefined => {
    if (historyStart == null || lookbackStart == null || time == null) {
      return undefined;
    }
    if (time >= lookbackStart) {
      return 'run';
    }
    return time >= historyStart ? 'history' : 'too_old';
  };
  // History events of a new terms rule are before the look-back on purpose.
  const outside = times.flatMap((time, position) =>
    time != null && lookbackStart != null && time < lookbackStart && getPhase(time) !== 'history'
      ? [position + 1]
      : []
  );
  const visibleEvents = showAll ? events : events.slice(0, VISIBLE_EVENTS);

  const getTimeText = (event: TestDocument, position: number): string => {
    if (isIndicator) {
      return i18n.DAYS_BEFORE_RUN(event.days_before_run ?? DEFAULT_INDICATOR_DAYS_BEFORE_RUN);
    }
    const time = times[position];
    if (historyStart != null && time != null && runTime != null) {
      return i18n.BEFORE_THE_RUN(formatDuration(runTime - time));
    }
    const previousTime = position > 0 ? times[position - 1] : undefined;
    if (position === 0) {
      return i18n.EVENT_START;
    }
    return time != null && previousTime != null ? `+${formatDuration(time - previousTime)}` : '';
  };

  return (
    <EuiTimeline aria-label={labels.timelineLabel} data-test-subj={`ruleTestTimeline-${kind}`}>
      {visibleEvents.map((event, position) => {
        const present = ruleFields.filter(
          (field) => getDocumentValue(event._source, field) != null
        );
        const missing = ruleFields.filter((field) => !present.includes(field));
        const shownFields = ruleFields.length
          ? present
          : flattenDocument(event._source)
              .map(({ field }) => field)
              .filter((field) => !timestampFields.includes(field))
              .slice(0, FALLBACK_FIELDS);
        const isSelected = selectedPosition === position;
        const phase = isIndicator ? undefined : getPhase(times[position]);

        return (
          <EuiTimelineItem
            key={position}
            verticalAlign="top"
            icon={
              <EuiAvatar
                name={labels.title(position + 1)}
                initials={String(position + 1)}
                initialsLength={2}
                size="m"
                type={isIndicator ? 'space' : 'user'}
                color={isSelected ? euiTheme.colors.primary : 'subdued'}
              />
            }
          >
            <EuiPanel
              hasBorder
              paddingSize="s"
              color={isSelected ? 'primary' : 'plain'}
              data-test-subj={isIndicator ? 'ruleTestIndicatorItem' : 'ruleTestEventItem'}
            >
              <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false} wrap>
                <EuiFlexItem grow={false}>
                  <EuiText size="s">
                    <strong>{labels.title(position + 1)}</strong>
                  </EuiText>
                </EuiFlexItem>
                {phase && (
                  <EuiFlexItem grow={false}>
                    <EuiBadge color={PHASE_BADGE[phase].color}>{PHASE_BADGE[phase].label}</EuiBadge>
                  </EuiFlexItem>
                )}
                <EuiFlexItem grow={false}>
                  <EuiBadge color="hollow" iconType="clock">
                    {getTimeText(event, position)}
                  </EuiBadge>
                </EuiFlexItem>
                <CheckBadges
                  check={checks?.[position]}
                  kind={kind}
                  isRemovedByException={removedPositions?.includes(position + 1) ?? false}
                />
                <EuiFlexItem />
                {/* Edit, copy and delete are icons, so a long check badge leaves them on one line. */}
                <EuiFlexItem grow={false}>
                  <EuiFlexGroup gutterSize="xs" responsive={false}>
                    <EuiFlexItem grow={false}>
                      <EuiToolTip
                        content={
                          isLocked
                            ? i18n.APPLY_OR_CANCEL_FIRST
                            : `${isReadOnly ? i18n.VIEW_EVENT : i18n.EDIT_EVENT} ${labels.title(
                                position + 1
                              )}`
                        }
                        disableScreenReaderOutput={!isLocked}
                      >
                        <EuiButtonIcon
                          size="xs"
                          iconType={isReadOnly ? 'eye' : 'pencil'}
                          isDisabled={isLocked}
                          onClick={() => onOpen(position)}
                          aria-label={`${
                            isReadOnly ? i18n.VIEW_EVENT : i18n.EDIT_EVENT
                          } ${labels.title(position + 1)}`}
                          data-test-subj="ruleTestEditEvent"
                        />
                      </EuiToolTip>
                    </EuiFlexItem>
                    {!isReadOnly && (
                      <>
                        <EuiFlexItem grow={false}>
                          <EuiToolTip
                            content={
                              isFull
                                ? i18n.MAX_DOCUMENTS_REACHED(MAX_RULE_TEST_EVENTS)
                                : isLocked
                                ? i18n.APPLY_OR_CANCEL_FIRST
                                : labels.copy(position + 1)
                            }
                            disableScreenReaderOutput={!isLocked && !isFull}
                          >
                            <EuiButtonIcon
                              iconType="copy"
                              size="xs"
                              isDisabled={isLocked || isFull}
                              aria-label={labels.copy(position + 1)}
                              onClick={() => onCopy(position)}
                              data-test-subj="ruleTestTimelineCopyEvent"
                            />
                          </EuiToolTip>
                        </EuiFlexItem>
                        <EuiFlexItem grow={false}>
                          <EuiToolTip
                            content={
                              isLocked ? i18n.APPLY_OR_CANCEL_FIRST : labels.remove(position + 1)
                            }
                            disableScreenReaderOutput={!isLocked}
                          >
                            <EuiButtonIcon
                              iconType="trash"
                              size="xs"
                              color="danger"
                              isDisabled={isLocked}
                              aria-label={labels.remove(position + 1)}
                              onClick={() => onDelete(position)}
                              data-test-subj="ruleTestTimelineDeleteEvent"
                            />
                          </EuiToolTip>
                        </EuiFlexItem>
                      </>
                    )}
                  </EuiFlexGroup>
                </EuiFlexItem>
              </EuiFlexGroup>
              {shownFields.length > 0 && (
                <>
                  <EuiSpacer size="xs" />
                  <EuiDescriptionList
                    type="inline"
                    compressed
                    listItems={shownFields.map((field) => ({
                      // A field name stays on one line. Long values can still wrap.
                      title: <span css={fieldNameCss}>{field}</span>,
                      description: shorten(formatValue(getDocumentValue(event._source, field))),
                    }))}
                  />
                </>
              )}
              {missing.length > 0 && (
                <EuiText size="xs" color="subdued">
                  {i18n.MISSING_RULE_FIELDS(missing.join(', '))}
                </EuiText>
              )}
            </EuiPanel>
          </EuiTimelineItem>
        );
      })}
      {visibleEvents.length < events.length && (
        <EuiTimelineItem verticalAlign="center" icon="ellipsis">
          <EuiButtonEmpty size="xs" onClick={() => setShowAll(true)}>
            {i18n.SHOW_MORE_EVENTS(events.length - visibleEvents.length)}
          </EuiButtonEmpty>
        </EuiTimelineItem>
      )}
      {!isIndicator && runTime != null && (
        <EuiTimelineItem
          verticalAlign="center"
          icon={outside.length ? 'warning' : 'play'}
          iconAriaLabel={i18n.RULE_RUN}
          data-test-subj="ruleTestRunSummary"
        >
          <EuiText size="s" color={outside.length ? 'warning' : 'default'}>
            <strong>{i18n.RULE_RUN}</strong> {i18n.EVENTS_RUN_SUMMARY(lookback)}
            {historyStart != null && lookbackStart != null && (
              <> {i18n.NEW_TERMS_RUN_SUMMARY(formatDuration(lookbackStart - historyStart))}</>
            )}
            {outside.length > 0 && (
              <> {i18n.RUN_OUTSIDE_TITLE(outside.join(', '), outside.length, lookback)}</>
            )}
          </EuiText>
        </EuiTimelineItem>
      )}
    </EuiTimeline>
  );
};
