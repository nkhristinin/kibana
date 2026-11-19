/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  EuiBadge,
  EuiButton,
  EuiButtonEmpty,
  EuiConfirmModal,
  EuiFlexGroup,
  EuiFlexItem,
  EuiFlyout,
  EuiFlyoutBody,
  EuiFlyoutFooter,
  EuiFlyoutHeader,
  EuiSpacer,
  EuiTab,
  EuiTabs,
  EuiText,
  EuiTitle,
  EuiToolTip,
  useGeneratedHtmlId,
} from '@elastic/eui';
import { APP_MAIN_SCROLL_CONTAINER_ID } from '@kbn/core-chrome-layout-constants';
import type { RuleResponse } from '../../../../../common/api/detection_engine/model/rule_schema';
import type {
  RuleTest,
  RuleTestEvent,
  RuleTestExpected,
  RuleTestIndicator,
  RuleTestResult,
  RuleTestSource,
  RuleTestUpdateProps,
} from '../../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TEST_EVENTS } from '../../../../../common/detection_engine/rule_tests/constants';
import {
  INDICATOR_TIMESTAMP_FIELD,
  getEqlEventCategory,
  getRuleIndicatorFields,
  getRuleTestFields,
  getRuleTimestampFields,
} from '../../../../../common/detection_engine/rule_tests/utils';
import { useFetchIndex } from '../../../../common/containers/source';
import { useRuleIndexPatterns } from '../../hooks/use_rule_index_patterns';
import { useAppToasts } from '../../../../common/hooks/use_app_toasts';
import { runRuleTests } from '../../api/api';
import {
  runSavedRuleTests,
  useCreateRuleTestMutation,
  useInvalidateFindRuleTestsQuery,
  useUpdateRuleTestMutation,
} from '../../api/use_rule_tests';
import {
  buildNewIndicator,
  copyEvent,
  getEventTime,
  prepareNewEvents,
  setDocumentValue,
  setEventTime,
  toTestIndicators,
} from '../../utils/events';
import { useAskAiAboutRuleTests } from '../../hooks/use_ask_ai_about_rule_tests';
import * as i18n from '../../translations';
import { getStaleReason, isResultStale, STATUS_COLOR, STATUS_LABEL } from '../rule_test_status';
import { getRuleTypeChange, ImportedTestLine, RuleTypeChangedCallout } from '../rule_test_review';
import { AlertEventsPanel } from './alert_events_panel';
import type { TestDocument, TestDocumentKind } from './document_labels';
import { EventEditor } from './event_editor';
import { EventsSection } from './events_section';
import { IndicatorsSection } from './indicators_section';
import { PasteEventsPanel } from './paste_events_panel';
import type { TestDefinition } from './test_definition_fields';
import {
  TestDefinitionFields,
  getExpected,
  isValidCount,
  toTestDefinition,
} from './test_definition_fields';
import { TestResult } from './test_result';

/**
 * Sizes of the main flyout and the child flyout. EUI gives a child of the named size "m" 50% of
 * the reference width (the Kibana app container), and keeps a resizable main flyout at its width
 * only up to 90% of the reference width minus the child. So the main flyout opens at 40% of the
 * reference width: the child gets 50%, and the main flyout does not move or shrink when the
 * child opens. The width stays the same while the flyout is open: EUI closes the child flyout
 * when the size of the main flyout changes.
 */
const MAIN_FLYOUT_SHARE = 0.4;
const FLYOUT_MIN_WIDTH = 480;
const FLYOUT_MAX_WIDTH = 960;
/** The child width is rounded by EUI. A small margin keeps the main flyout below the limit. */
const FLYOUT_WIDTH_MARGIN = 4;

const getMainFlyoutWidth = (): number => {
  const referenceWidth =
    document.getElementById(APP_MAIN_SCROLL_CONTAINER_ID)?.clientWidth || window.innerWidth;
  return Math.min(
    FLYOUT_MAX_WIDTH,
    Math.max(FLYOUT_MIN_WIDTH, Math.floor(referenceWidth * MAIN_FLYOUT_SHARE) - FLYOUT_WIDTH_MARGIN)
  );
};

export type RuleTestChildPanel =
  | { type: 'event'; kind: TestDocumentKind; position: number; newEvent?: TestDocument }
  | { type: 'paste'; kind: TestDocumentKind }
  | { type: 'alert' };

const INDICATOR_TIMESTAMP_FIELDS = [INDICATOR_TIMESTAMP_FIELD];
const NO_INDICATORS: RuleTestIndicator[] = [];

interface RuleTestFlyoutProps {
  rule: RuleResponse;
  /** The test to edit. Without it, the flyout creates a new test. */
  test?: RuleTest;
  /** The first values of a new test, for example a test that the AI agent proposed. */
  draft?: RuleTestUpdateProps;
  /** No "Ask AI" button, for example in the AI agent chat itself. */
  hideAskAi?: boolean;
  isReadOnly: boolean;
  initialTab?: 'test' | 'result';
  initialChild?: RuleTestChildPanel;
  onClose: () => void;
  onSaved: (test: RuleTest) => void;
}

interface TestRun {
  result: RuleTestResult;
  /** The expected result that the run checked. The form can change it after the run. */
  expected: RuleTestExpected;
  isStored: boolean;
  /** The events and indicators of the run. The checks of the run apply only to these. */
  events: RuleTestEvent[];
  indicators: RuleTestIndicator[];
}

/** The source of the events after an add: an alert wins, then a paste. */
const nextSource = (current: RuleTestSource, added: RuleTestSource): RuleTestSource =>
  current.type === 'alert' ? current : added;

export const RuleTestFlyout = ({
  rule,
  test,
  draft,
  hideAskAi = false,
  isReadOnly,
  initialTab = 'test',
  initialChild,
  onClose,
  onSaved,
}: RuleTestFlyoutProps) => {
  const flyoutTitleId = useGeneratedHtmlId();
  const askAiHook = useAskAiAboutRuleTests(rule);
  const isAskAiAvailable = askAiHook.isAvailable && !hideAskAi;
  const { askAi } = askAiHook;
  const childTitleId = useGeneratedHtmlId();
  const discardTitleId = useGeneratedHtmlId();
  const [flyoutWidth] = useState(getMainFlyoutWidth);
  const { addError, addWarning } = useAppToasts();
  const invalidateRuleTests = useInvalidateFindRuleTestsQuery();
  const { mutateAsync: createTest, isLoading: isCreating } = useCreateRuleTestMutation();
  const { mutateAsync: updateTest, isLoading: isUpdating } = useUpdateRuleTestMutation();

  const [definition, setDefinition] = useState<TestDefinition>(() =>
    toTestDefinition(test ?? draft)
  );
  const updateDefinition = useCallback(
    (patch: Partial<TestDefinition>) => setDefinition((current) => ({ ...current, ...patch })),
    []
  );
  const { name, description, outcome, isExactCount, count } = definition;
  const [events, setEvents] = useState<RuleTestEvent[]>(test?.events ?? draft?.events ?? []);
  const [indicators, setIndicators] = useState<RuleTestIndicator[]>(
    test?.indicators ?? draft?.indicators ?? NO_INDICATORS
  );
  const [source, setSource] = useState<RuleTestSource>(
    test?.source ?? draft?.source ?? { type: 'manual' }
  );

  const [selectedTab, setSelectedTab] = useState<'test' | 'result'>(initialTab);
  const [child, setChild] = useState<RuleTestChildPanel | null>(initialChild ?? null);
  /** True when the event form in the child flyout has changes that are not applied. */
  const [isEventDirty, setIsEventDirty] = useState(false);
  const [eventsJson, setEventsJson] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [run, setRun] = useState<TestRun | null>(
    test?.last_result
      ? {
          result: test.last_result,
          expected: test.expected,
          isStored: true,
          events: test.events,
          indicators: test.indicators ?? NO_INDICATORS,
        }
      : null
  );

  const ruleFields = useMemo(() => getRuleTestFields(rule), [rule]);
  const timestampFields = useMemo(() => getRuleTimestampFields(rule), [rule]);
  const ruleIndexPatterns = useRuleIndexPatterns(rule);
  const [, { indexPatterns: indexPattern }] = useFetchIndex(ruleIndexPatterns);
  const isIndicatorMatch = rule.type === 'threat_match';
  const indicatorFields = useMemo(() => getRuleIndicatorFields(rule), [rule]);
  const threatIndexPatterns = useMemo(
    () => (rule.type === 'threat_match' ? rule.threat_index : []),
    [rule]
  );
  const [, { indexPatterns: threatIndexPattern }] = useFetchIndex(threatIndexPatterns);

  const props: RuleTestUpdateProps = useMemo(
    () => ({
      name: name.trim(),
      ...(description.trim() ? { description: description.trim() } : {}),
      expected: getExpected(definition),
      events,
      ...(isIndicatorMatch ? { indicators } : {}),
      source,
    }),
    [definition, description, events, indicators, isIndicatorMatch, name, source]
  );

  // Events and indicators are compared by reference: each change makes a new array. A JSON compare
  // of 1 MB of events on each key press makes typing slow.
  const isDirty = useMemo(() => {
    if (!test) {
      return true;
    }
    return (
      events !== test.events ||
      (isIndicatorMatch && indicators !== (test.indicators ?? NO_INDICATORS)) ||
      source !== test.source ||
      props.name !== test.name ||
      (props.description ?? '') !== (test.description ?? '') ||
      props.expected.outcome !== test.expected.outcome ||
      props.expected.count !== test.expected.count
    );
  }, [events, indicators, isIndicatorMatch, props, source, test]);
  const hasUnsavedChanges =
    !isReadOnly &&
    (isEventDirty ||
      (test ? isDirty : name.trim() !== '' || events.length > 0 || indicators.length > 0));
  const [isDiscardModalOpen, setIsDiscardModalOpen] = useState(false);
  /** A new value mounts the flyout again. See `onFlyoutClose`. */
  const [flyoutInstance, setFlyoutInstance] = useState(0);
  const requestClose = useCallback(() => {
    if (hasUnsavedChanges) {
      setIsDiscardModalOpen(true);
    } else {
      onClose();
    }
  }, [hasUnsavedChanges, onClose]);
  /**
   * Escape and the close button of a managed EUI flyout close its session before `onClose` runs,
   * so the flyout cannot stay open. With changes that are not saved, the flyout mounts again
   * (the state of the test lives here) and the user confirms the discard.
   */
  const onFlyoutClose = useCallback(
    (_event: unknown, meta?: { reason?: string }) => {
      if (!hasUnsavedChanges || meta?.reason === 'navigation-cascade') {
        onClose();
        return;
      }
      setChild(null);
      setFlyoutInstance((current) => current + 1);
      setIsDiscardModalOpen(true);
    },
    [hasUnsavedChanges, onClose]
  );

  const nameError = !name.trim() ? i18n.NAME_REQUIRED : undefined;
  const countError = outcome === 'alert' && isExactCount && !isValidCount(count);
  const eventsError = events.length === 0;
  const canRun = !countError && !eventsError && eventsJson == null;

  // The checks of a run are valid only for the documents of that run, on the current rule revision.
  const isRunCurrent =
    run != null &&
    !isRunning &&
    run.events === events &&
    run.indicators === indicators &&
    !isResultStale(run.result, rule);
  const checks = isRunCurrent ? run?.result.event_checks : undefined;
  const removedPositions = useMemo(
    () =>
      isRunCurrent
        ? run?.result.exception_matches?.flatMap(({ positions }) => positions)
        : undefined,
    [isRunCurrent, run]
  );
  // The last result ran on another rule type: the events may not fit the rule now.
  const typeChange = getRuleTypeChange(run?.result, rule.type);
  // A result of another rule object or revision is not shown as the current status.
  const staleReason = run ? getStaleReason(run.result, rule) : null;
  const indicatorChecks = isRunCurrent ? run?.result.indicator_checks : undefined;

  const addIndicators = useCallback((documents: RuleTestEvent[]) => {
    setIndicators((current) =>
      [...current, ...toTestIndicators(documents)].slice(0, MAX_RULE_TEST_EVENTS)
    );
    setChild(null);
  }, []);

  const addEvents = useCallback(
    (newEvents: RuleTestEvent[], addedSource: RuleTestSource) => {
      setEvents((current) => {
        const lastTime = current.length
          ? getEventTime(current[current.length - 1], timestampFields)
          : undefined;
        return [...current, ...prepareNewEvents(newEvents, timestampFields, lastTime)].slice(
          0,
          MAX_RULE_TEST_EVENTS
        );
      });
      setSource((current) => nextSource(current, addedSource));
      setChild(null);
    },
    [timestampFields]
  );

  /**
   * A new event has only a time, one second after the last event. The form shows the rule
   * fields. The event goes into the test when the user adds it.
   */
  const addNewEvent = useCallback(() => {
    const lastTime = events.length
      ? getEventTime(events[events.length - 1], timestampFields)
      : undefined;
    const category = getEqlEventCategory(rule);
    const event = { _source: category ? setDocumentValue({}, 'event.category', category) : {} };
    setChild({
      type: 'event',
      kind: 'event',
      position: events.length,
      newEvent: setEventTime(
        event,
        timestampFields,
        lastTime != null ? lastTime + 1000 : Date.now()
      ),
    });
  }, [events, rule, timestampFields]);

  /** A new indicator has the values of the events for the fields of the threat mapping. */
  const addNewIndicator = useCallback(() => {
    setChild({
      type: 'event',
      kind: 'indicator',
      position: indicators.length,
      newEvent: buildNewIndicator(rule, events),
    });
  }, [events, indicators.length, rule]);

  const copyDocumentAt = useCallback(
    (kind: TestDocumentKind, position: number) => {
      if (kind === 'indicator') {
        setIndicators((current) =>
          [...current.slice(0, position + 1), ...current.slice(position)].slice(
            0,
            MAX_RULE_TEST_EVENTS
          )
        );
      } else {
        setEvents((current) =>
          copyEvent(current, position, timestampFields).slice(0, MAX_RULE_TEST_EVENTS)
        );
      }
      // The documents after the copy move one position down.
      setChild((current) =>
        current?.type === 'event' &&
        current.kind === kind &&
        !current.newEvent &&
        current.position > position
          ? { ...current, position: current.position + 1 }
          : current
      );
    },
    [timestampFields]
  );

  const deleteDocumentAt = useCallback((kind: TestDocumentKind, position: number) => {
    const remove = <T,>(current: T[]) => current.filter((_, index) => index !== position);
    if (kind === 'indicator') {
      setIndicators(remove);
    } else {
      setEvents(remove);
    }
    setChild((current) => {
      if (current?.type !== 'event' || current.kind !== kind || current.newEvent) {
        return current;
      }
      if (current.position === position) {
        return null;
      }
      return current.position > position ? { ...current, position: current.position - 1 } : current;
    });
  }, []);

  const onRun = useCallback(async () => {
    if (!canRun) {
      setShowErrors(true);
      setSelectedTab('test');
      return;
    }
    setSelectedTab('result');
    setIsRunning(true);
    try {
      if (test && !isDirty) {
        const [{ result }] = await runSavedRuleTests(rule.rule_id, [test.id]);
        setRun({ result, expected: test.expected, isStored: true, events, indicators });
        await invalidateRuleTests();
      } else {
        const { results } = await runRuleTests({
          rule_id: rule.rule_id,
          draft: {
            expected: props.expected,
            events,
            ...(isIndicatorMatch ? { indicators } : {}),
          },
        });
        setRun({
          result: results[0].result,
          expected: props.expected,
          isStored: false,
          events,
          indicators,
        });
      }
    } catch (error) {
      addError(error, { title: i18n.RUN_ERROR });
    } finally {
      setIsRunning(false);
    }
  }, [
    addError,
    canRun,
    events,
    indicators,
    invalidateRuleTests,
    isDirty,
    isIndicatorMatch,
    props.expected,
    rule.rule_id,
    test,
  ]);

  const onSave = useCallback(async () => {
    setShowErrors(true);
    if (nameError || countError || eventsError || eventsJson != null) {
      setSelectedTab('test');
      return;
    }
    try {
      const saved = test
        ? await updateTest({ id: test.id, body: props })
        : await createTest({ rule_id: rule.rule_id, ...props });
      onSaved(saved);
    } catch (error) {
      addError(error, { title: i18n.SAVE_ERROR });
    }
  }, [
    addError,
    countError,
    createTest,
    eventsError,
    eventsJson,
    nameError,
    onSaved,
    props,
    rule.rule_id,
    test,
    updateTest,
  ]);

  const renderTestForm = () => (
    <>
      <TestDefinitionFields
        idPrefix={flyoutTitleId}
        definition={definition}
        isReadOnly={isReadOnly}
        nameError={nameError}
        countError={countError}
        showErrors={showErrors}
        onChange={updateDefinition}
      />
      <EuiSpacer size="l" />
      <EventsSection
        rule={rule}
        events={events}
        ruleFields={ruleFields}
        timestampFields={timestampFields}
        checks={checks}
        removedPositions={removedPositions}
        selectedPosition={
          child?.type === 'event' && child.kind === 'event' ? child.position : undefined
        }
        isReadOnly={isReadOnly}
        isLocked={isEventDirty}
        showRequiredError={showErrors && eventsError}
        eventsJson={eventsJson}
        onEventsJsonChange={(json) => {
          setChild(null);
          setEventsJson(json);
        }}
        onApplyJson={(jsonEvents) => {
          setEvents(prepareNewEvents(jsonEvents, timestampFields, undefined));
          setEventsJson(null);
        }}
        onNew={addNewEvent}
        onPaste={() => setChild({ type: 'paste', kind: 'event' })}
        onFromAlert={() => setChild({ type: 'alert' })}
        onOpen={(position) => setChild({ type: 'event', kind: 'event', position })}
        onCopy={(position) => copyDocumentAt('event', position)}
        onDelete={(position) => deleteDocumentAt('event', position)}
      />
      {isIndicatorMatch && (
        <>
          <EuiSpacer size="xl" />
          <IndicatorsSection
            rule={rule}
            indicators={indicators}
            indicatorFields={indicatorFields}
            checks={indicatorChecks}
            selectedPosition={
              child?.type === 'event' && child.kind === 'indicator' ? child.position : undefined
            }
            isReadOnly={isReadOnly}
            isLocked={isEventDirty || eventsJson != null}
            onNew={addNewIndicator}
            onPaste={() => setChild({ type: 'paste', kind: 'indicator' })}
            onOpen={(position) => setChild({ type: 'event', kind: 'indicator', position })}
            onCopy={(position) => copyDocumentAt('indicator', position)}
            onDelete={(position) => deleteDocumentAt('indicator', position)}
          />
        </>
      )}
    </>
  );

  const renderChild = () => {
    if (!child) {
      return null;
    }
    if (child.type === 'event') {
      const { kind } = child;
      const isIndicator = kind === 'indicator';
      const documents: TestDocument[] = isIndicator ? indicators : events;
      if (!child.newEvent && !documents[child.position]) {
        return null;
      }
      return (
        <EventEditor
          key={`${kind}-${child.newEvent ? 'new' : child.position}`}
          titleId={childTitleId}
          kind={kind}
          timeMode={isIndicator ? 'age' : rule.type === 'new_terms' ? 'before_run' : 'gap'}
          events={documents}
          position={child.position}
          newEvent={child.newEvent}
          ruleFields={isIndicator ? indicatorFields : ruleFields}
          timestampFields={isIndicator ? INDICATOR_TIMESTAMP_FIELDS : timestampFields}
          indexPattern={isIndicator ? threatIndexPattern : indexPattern}
          isReadOnly={isReadOnly}
          saveLabel={test ? i18n.SAVE_TEST : i18n.CREATE_TEST}
          onApply={(next) => {
            if (isIndicator) {
              setIndicators(next.slice(0, MAX_RULE_TEST_EVENTS));
            } else {
              setEvents(next.slice(0, MAX_RULE_TEST_EVENTS));
            }
            setChild(null);
          }}
          onCancel={() => setChild(null)}
          onSelect={(position) => setChild({ type: 'event', kind, position })}
          onCopy={(position) => {
            copyDocumentAt(kind, position);
            setChild({ type: 'event', kind, position: position + 1 });
          }}
          onDelete={(position) => deleteDocumentAt(kind, position)}
          onDirtyChange={setIsEventDirty}
          isFull={documents.length >= MAX_RULE_TEST_EVENTS}
        />
      );
    }
    if (child.type === 'paste') {
      const isIndicator = child.kind === 'indicator';
      return (
        <PasteEventsPanel
          titleId={childTitleId}
          kind={child.kind}
          ruleFields={isIndicator ? indicatorFields : ruleFields}
          maxEvents={MAX_RULE_TEST_EVENTS - (isIndicator ? indicators : events).length}
          onCancel={() => setChild(null)}
          onAdd={(documents) =>
            isIndicator ? addIndicators(documents) : addEvents(documents, { type: 'paste' })
          }
        />
      );
    }
    if (child.type === 'alert') {
      return (
        <AlertEventsPanel
          titleId={childTitleId}
          ruleId={rule.rule_id}
          ruleFields={ruleFields}
          note={rule.type === 'new_terms' ? i18n.NEW_TERMS_ALERT_NOTE : undefined}
          onCancel={() => setChild(null)}
          onAdd={(newEvents, alertId, alertIndicators, missingDocuments) => {
            addEvents(newEvents, { type: 'alert', alert_id: alertId });
            if (missingDocuments > 0) {
              addWarning(i18n.MISSING_DOCUMENTS(missingDocuments));
            }
            if (isIndicatorMatch && alertIndicators.length) {
              setIndicators((current) =>
                [...current, ...alertIndicators].slice(0, MAX_RULE_TEST_EVENTS)
              );
            }
          }}
        />
      );
    }
    return null;
  };

  const childContent = renderChild();
  const saveButton = (
    <EuiButton
      fill
      onClick={onSave}
      isLoading={isCreating || isUpdating}
      isDisabled={(!!test && !isDirty) || isEventDirty}
      data-test-subj="ruleTestFlyoutSave"
    >
      {test ? i18n.SAVE_TEST : i18n.CREATE_TEST}
    </EuiButton>
  );

  return (
    <>
      {childContent && (
        <EuiFlyout
          session="inherit"
          id="ruleTestChildFlyout"
          size="m"
          resizable
          onClose={() => setChild(null)}
          aria-labelledby={childTitleId}
          data-test-subj="ruleTestChildFlyout"
        >
          {childContent}
        </EuiFlyout>
      )}
      <EuiFlyout
        key={flyoutInstance}
        session="start"
        id="ruleTestFlyout"
        size={flyoutWidth}
        minWidth={FLYOUT_MIN_WIDTH}
        resizable
        onClose={onFlyoutClose}
        aria-labelledby={flyoutTitleId}
        data-test-subj="ruleTestFlyout"
      >
        <EuiFlyoutHeader hasBorder>
          <EuiTitle size="m">
            <h2 id={flyoutTitleId}>{test ? i18n.FLYOUT_EDIT_TITLE : i18n.FLYOUT_CREATE_TITLE}</h2>
          </EuiTitle>
          <EuiText size="s" color="subdued">
            {i18n.FLYOUT_SUBTITLE(rule.name, rule.revision)}
          </EuiText>
          {test?.imported && <ImportedTestLine imported={test.imported} />}
          {typeChange && (
            <>
              <EuiSpacer size="s" />
              <RuleTypeChangedCallout change={typeChange} />
            </>
          )}
          <EuiSpacer size="s" />
          <EuiTabs bottomBorder={false}>
            <EuiTab
              isSelected={selectedTab === 'test'}
              onClick={() => setSelectedTab('test')}
              data-test-subj="ruleTestTabTest"
            >
              {i18n.TAB_TEST}
            </EuiTab>
            <EuiTab
              isSelected={selectedTab === 'result'}
              onClick={() => setSelectedTab('result')}
              append={
                run && !isRunning ? (
                  staleReason ? (
                    <EuiBadge color="default">
                      {staleReason === 'rule'
                        ? i18n.STATUS_STALE_RULE
                        : i18n.STATUS_STALE(rule.revision)}
                    </EuiBadge>
                  ) : (
                    <EuiBadge color={STATUS_COLOR[run.result.status]}>
                      {STATUS_LABEL[run.result.status]}
                    </EuiBadge>
                  )
                ) : undefined
              }
              data-test-subj="ruleTestTabResult"
            >
              {i18n.TAB_RESULT}
            </EuiTab>
          </EuiTabs>
        </EuiFlyoutHeader>
        <EuiFlyoutBody>
          {selectedTab === 'result' ? (
            <TestResult
              rule={rule}
              testName={name}
              result={run?.result ?? null}
              expected={run?.expected ?? props.expected}
              isStored={run?.isStored ?? true}
              isRunning={isRunning}
            />
          ) : (
            renderTestForm()
          )}
        </EuiFlyoutBody>
        <EuiFlyoutFooter>
          <EuiFlexGroup justifyContent="spaceBetween" responsive={false}>
            <EuiFlexItem grow={false}>
              <EuiFlexGroup gutterSize="s" responsive={false}>
                <EuiFlexItem grow={false}>
                  <EuiButtonEmpty onClick={requestClose} data-test-subj="ruleTestFlyoutClose">
                    {hasUnsavedChanges ? i18n.CANCEL : i18n.CLOSE}
                  </EuiButtonEmpty>
                </EuiFlexItem>
                {isAskAiAvailable && test && run?.result.status === 'failed' && (
                  <EuiFlexItem grow={false}>
                    <EuiButtonEmpty
                      iconType="sparkles"
                      onClick={() => {
                        // The chat opens in its own flyout: this flyout closes first.
                        onClose();
                        askAi(i18n.ASK_AI_WHY_FAILS_QUESTION(test.name));
                      }}
                      data-test-subj="ruleTestFlyoutAskAi"
                    >
                      {i18n.ASK_AI_WHY_IT_FAILS}
                    </EuiButtonEmpty>
                  </EuiFlexItem>
                )}
              </EuiFlexGroup>
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiFlexGroup gutterSize="s" responsive={false}>
                <EuiFlexItem grow={false}>
                  <EuiButton
                    iconType="play"
                    onClick={onRun}
                    isLoading={isRunning}
                    data-test-subj="ruleTestFlyoutRun"
                  >
                    {i18n.RUN_TEST}
                  </EuiButton>
                </EuiFlexItem>
                {!isReadOnly && (
                  <EuiFlexItem grow={false}>
                    {isEventDirty || (test && !isDirty) ? (
                      <EuiToolTip
                        content={
                          isEventDirty ? i18n.APPLY_OR_CANCEL_FIRST : i18n.NO_CHANGES_TO_SAVE
                        }
                      >
                        {saveButton}
                      </EuiToolTip>
                    ) : (
                      saveButton
                    )}
                  </EuiFlexItem>
                )}
              </EuiFlexGroup>
            </EuiFlexItem>
          </EuiFlexGroup>
        </EuiFlyoutFooter>
      </EuiFlyout>
      {isDiscardModalOpen && (
        <EuiConfirmModal
          title={i18n.DISCARD_TITLE}
          aria-labelledby={discardTitleId}
          titleProps={{ id: discardTitleId }}
          onCancel={() => setIsDiscardModalOpen(false)}
          onConfirm={onClose}
          cancelButtonText={i18n.KEEP_EDITING}
          confirmButtonText={i18n.DISCARD_CONFIRM}
          buttonColor="danger"
          defaultFocusedButton="cancel"
          data-test-subj="ruleTestDiscardModal"
        >
          <p>{i18n.DISCARD_BODY}</p>
        </EuiConfirmModal>
      )}
    </>
  );
};
