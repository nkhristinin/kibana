/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { css } from '@emotion/react';
import {
  EuiButton,
  EuiButtonEmpty,
  EuiButtonIcon,
  EuiFieldNumber,
  EuiFieldSearch,
  EuiFieldText,
  EuiFlexGroup,
  EuiFlexItem,
  EuiFlyoutBody,
  EuiFlyoutFooter,
  EuiFlyoutHeader,
  EuiFormRow,
  EuiHorizontalRule,
  EuiPagination,
  EuiSelect,
  EuiSpacer,
  EuiTab,
  EuiTabs,
  EuiText,
  EuiTitle,
  EuiToolTip,
  htmlIdGenerator,
  useEuiTheme,
} from '@elastic/eui';
import type { DataViewBase } from '@kbn/es-query';
import { EsFieldSelector } from '@kbn/securitysolution-autocomplete';
import { JsonCodeEditor } from '@kbn/unified-doc-viewer-plugin/public';
import {
  DAY_MS,
  DEFAULT_INDICATOR_DAYS_BEFORE_RUN,
  MAX_INDICATOR_DAYS_BEFORE_RUN,
  getDocumentValue,
} from '../../../../../common/detection_engine/rule_tests/utils';
import {
  deleteDocumentValue,
  flattenDocument,
  formatDuration,
  getEventTime,
  getInputValueError,
  parseInputValue,
  setDocumentValue,
  setEventGap,
  setEventTime,
  toInputValue,
} from '../../utils/events';
import { MAX_RULE_TEST_EVENTS } from '../../../../../common/detection_engine/rule_tests/constants';
import * as i18n from '../../translations';
import type { TestDocument, TestDocumentKind } from './document_labels';
import { DOCUMENT_LABELS } from './document_labels';

const TIME_UNITS = [
  { value: '1000', text: i18n.UNIT_SECONDS },
  { value: '60000', text: i18n.UNIT_MINUTES },
  { value: '3600000', text: i18n.UNIT_HOURS },
  { value: String(DAY_MS), text: i18n.UNIT_DAYS },
];

/**
 * How the form sets the time of a document:
 * - `gap`: the time after the event before (the default for events);
 * - `before_run`: the time before the rule run (new terms, where history events are days old);
 * - `age`: the age of a threat indicator in days at the run.
 */
export type EventTimeMode = 'gap' | 'before_run' | 'age';

const toGapInput = (gap: number): { amount: string; unit: string } => {
  if (gap > 0 && gap % DAY_MS === 0) {
    return { amount: String(gap / DAY_MS), unit: String(DAY_MS) };
  }
  if (gap > 0 && gap % 3600000 === 0) {
    return { amount: String(gap / 3600000), unit: '3600000' };
  }
  if (gap > 0 && gap % 60000 === 0) {
    return { amount: String(gap / 60000), unit: '60000' };
  }
  return { amount: String(gap / 1000), unit: '1000' };
};

const newRowId = htmlIdGenerator('ruleTestNewField');

interface NewFieldRow {
  id: string;
  field: string | undefined;
  text: string;
}

interface FieldRowProps {
  field: string;
  text: string;
  error: string | undefined;
  isReadOnly: boolean;
  canRemove: boolean;
  autoFocus: boolean;
  onChangeText: (field: string, text: string) => void;
  onRemove: (field: string) => void;
}

/** One field of the event: the field name as the label, and the value in an input. */
const FieldRow = memo(
  ({
    field,
    text,
    error,
    isReadOnly,
    canRemove,
    autoFocus,
    onChangeText,
    onRemove,
  }: FieldRowProps) => {
    const { euiTheme } = useEuiTheme();
    const labelCss = css`
      font-family: ${euiTheme.font.familyCode};
      word-break: break-all;
    `;
    return (
      <EuiFormRow
        display="rowCompressed"
        fullWidth
        label={<span css={labelCss}>{field}</span>}
        labelAppend={
          canRemove && !isReadOnly ? (
            <EuiToolTip content={i18n.REMOVE_FIELD(field)} disableScreenReaderOutput>
              {/* Tab moves from value to value. An empty value also removes the field. */}
              <EuiButtonIcon
                iconType="cross"
                size="xs"
                color="text"
                aria-label={i18n.REMOVE_FIELD(field)}
                onClick={() => onRemove(field)}
              />
            </EuiToolTip>
          ) : undefined
        }
        isInvalid={!!error}
        error={error}
      >
        <EuiFieldText
          compressed
          fullWidth
          value={text}
          placeholder={i18n.ADD_VALUE}
          readOnly={isReadOnly}
          isInvalid={!!error}
          autoFocus={autoFocus}
          onChange={(change) => onChangeText(field, change.target.value)}
          data-test-subj={`ruleTestEventField-${field}`}
        />
      </EuiFormRow>
    );
  }
);
FieldRow.displayName = 'FieldRow';

interface EventEditorProps {
  titleId: string;
  kind: TestDocumentKind;
  timeMode: EventTimeMode;
  events: TestDocument[];
  /** The position of the event. A new event comes after the last event. */
  position: number;
  /** A new event. It goes into the test only when the user adds it. */
  newEvent?: TestDocument;
  ruleFields: string[];
  timestampFields: string[];
  indexPattern: DataViewBase;
  isReadOnly: boolean;
  /** The label of the button in the main flyout that stores the test. */
  saveLabel: string;
  onApply: (events: TestDocument[]) => void;
  onCancel: () => void;
  onSelect: (position: number) => void;
  onCopy: (position: number) => void;
  onDelete: (position: number) => void;
  onDirtyChange: (isDirty: boolean) => void;
  /** True when the test has the most documents of this kind. Copy is then off. */
  isFull: boolean;
}

/**
 * The form of one event, in the child flyout: the time after the event before, the fields
 * that the rule uses, and the other fields with search. The changes go into the test only
 * when the user applies them.
 */
export const EventEditor = ({
  titleId,
  kind,
  timeMode,
  events,
  position,
  newEvent,
  ruleFields,
  timestampFields,
  indexPattern,
  isReadOnly,
  saveLabel,
  onApply,
  onCancel,
  onSelect,
  onCopy,
  onDelete,
  onDirtyChange,
  isFull,
}: EventEditorProps) => {
  const isNew = newEvent != null;
  const event = newEvent ?? events[position];
  const labels = DOCUMENT_LABELS[kind];
  const fieldTypes = useMemo(
    () => new Map(indexPattern.fields.map(({ name, type }) => [name, type])),
    [indexPattern]
  );
  const initialTexts = useMemo(() => {
    const texts: Record<string, string> = {};
    ruleFields.forEach((field) => {
      texts[field] = toInputValue(getDocumentValue(event._source, field));
    });
    flattenDocument(event._source).forEach(({ field, value }) => {
      if (!timestampFields.includes(field)) {
        texts[field] = toInputValue(value);
      }
    });
    return texts;
  }, [event._source, ruleFields, timestampFields]);

  const previousTime =
    position > 0 ? getEventTime(events[position - 1], timestampFields) : undefined;
  const time = getEventTime(event, timestampFields);
  // The rule runs one second after the latest event. The run time stays fixed while the form is open.
  const runTime = useMemo(() => {
    const times = [...events, ...(newEvent ? [newEvent] : [])]
      .map((current) => getEventTime(current, timestampFields))
      .filter((value): value is number => value != null);
    return times.length ? Math.max(...times) + 1000 : undefined;
  }, [events, newEvent, timestampFields]);
  const initialGap = useMemo(() => {
    if (timeMode === 'age') {
      return (event.days_before_run ?? DEFAULT_INDICATOR_DAYS_BEFORE_RUN) * DAY_MS;
    }
    if (timeMode === 'before_run') {
      return time != null && runTime != null ? runTime - time : undefined;
    }
    return time != null && previousTime != null ? time - previousTime : undefined;
  }, [event.days_before_run, previousTime, runTime, time, timeMode]);
  const initialGapInput =
    timeMode === 'age'
      ? { amount: String((initialGap ?? 0) / DAY_MS), unit: String(DAY_MS) }
      : toGapInput(initialGap ?? 0);
  const hasTimeRow = timeMode === 'gap' ? position > 0 : initialGap != null;
  // The rule runs 1 second after the latest event, so the latest event cannot move before the run.
  const isLatestEvent =
    timeMode === 'before_run' &&
    !isNew &&
    time != null &&
    runTime != null &&
    time === runTime - 1000;

  const [tab, setTab] = useState<'fields' | 'json'>('fields');
  const [search, setSearch] = useState('');
  const [texts, setTexts] = useState(initialTexts);
  const [removedFields, setRemovedFields] = useState<string[]>([]);
  const [newRows, setNewRows] = useState<NewFieldRow[]>([]);
  const [gapAmount, setGapAmount] = useState(initialGapInput.amount);
  const [gapUnit, setGapUnit] = useState(initialGapInput.unit);
  const valueInputs = useRef<Record<string, HTMLInputElement | null>>({});

  const gap = Number(gapAmount) * Number(gapUnit);
  const isGapValid =
    timeMode === 'age'
      ? Number.isInteger(Number(gapAmount)) &&
        Number(gapAmount) >= 0 &&
        Number(gapAmount) <= MAX_INDICATOR_DAYS_BEFORE_RUN
      : Number.isFinite(gap) && gap >= 0;
  const isGapChanged = initialGap != null && isGapValid && gap !== initialGap;

  const fieldErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    Object.entries(texts).forEach(([field, text]) => {
      const error = getInputValueError(
        text,
        getDocumentValue(event._source, field),
        fieldTypes.get(field)
      );
      if (error) {
        errors[field] = error;
      }
    });
    return errors;
  }, [event._source, fieldTypes, texts]);

  const getNewRowError = (row: NewFieldRow): string | undefined => {
    if (row.field && texts[row.field] != null && !removedFields.includes(row.field)) {
      return i18n.FIELD_ALREADY_IN_EVENT;
    }
    return row.field
      ? getInputValueError(row.text, undefined, fieldTypes.get(row.field))
      : undefined;
  };

  const draft = useMemo((): TestDocument => {
    let source = event._source;
    Object.entries(texts).forEach(([field, text]) => {
      const previous = getDocumentValue(event._source, field);
      if (removedFields.includes(field) || text === toInputValue(previous)) {
        return;
      }
      const value = parseInputValue(text, previous, fieldTypes.get(field));
      source =
        value === undefined
          ? deleteDocumentValue(source, field)
          : setDocumentValue(source, field, value);
    });
    removedFields.forEach((field) => {
      source = deleteDocumentValue(source, field);
    });
    newRows.forEach(({ field, text }) => {
      const value = field ? parseInputValue(text, undefined, fieldTypes.get(field)) : undefined;
      if (field && value !== undefined) {
        source = setDocumentValue(source, field, value);
      }
    });
    return { ...event, _source: source };
  }, [event, fieldTypes, newRows, removedFields, texts]);

  const isDirty =
    isNew ||
    isGapChanged ||
    removedFields.length > 0 ||
    newRows.some(({ field, text }) => field || text) ||
    Object.entries(texts).some(([field, text]) => text !== initialTexts[field]);
  const hasErrors =
    !isGapValid ||
    Object.keys(fieldErrors).some((field) => !removedFields.includes(field)) ||
    newRows.some((row) => getNewRowError(row) != null);

  useEffect(() => {
    onDirtyChange(isDirty && !isReadOnly);
  }, [isDirty, isReadOnly, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const onChangeText = useCallback(
    (field: string, text: string) => setTexts((current) => ({ ...current, [field]: text })),
    []
  );
  const onRemove = useCallback(
    (field: string) => setRemovedFields((current) => [...current, field]),
    []
  );

  const apply = () => {
    let document: TestDocument = draft;
    if (timeMode === 'age') {
      document = { ...document, days_before_run: Number(gapAmount) };
    }
    if (timeMode === 'before_run' && runTime != null && isGapChanged) {
      document = setEventTime(document, timestampFields, runTime - gap);
    }
    let next = isNew
      ? [...events, document]
      : events.map((current, index) => (index === position ? document : current));
    if (timeMode === 'gap' && position > 0 && isGapValid && (isGapChanged || isNew)) {
      next = setEventGap(next, position, gap, timestampFields);
    }
    onApply(next);
  };

  const otherFields = useMemo(() => {
    const query = search.trim().toLowerCase();
    return Object.keys(initialTexts).filter(
      (field) =>
        !ruleFields.includes(field) &&
        !removedFields.includes(field) &&
        (!query ||
          field.toLowerCase().includes(query) ||
          (texts[field] ?? '').toLowerCase().includes(query))
    );
  }, [initialTexts, removedFields, ruleFields, search, texts]);

  const renderRow = (field: string, canRemove: boolean, autoFocus = false) => (
    <FieldRow
      key={field}
      field={field}
      text={texts[field] ?? ''}
      error={fieldErrors[field]}
      isReadOnly={isReadOnly}
      canRemove={canRemove}
      autoFocus={autoFocus}
      onChangeText={onChangeText}
      onRemove={onRemove}
    />
  );

  const updateNewRow = (id: string, update: Partial<NewFieldRow>) =>
    setNewRows((current) => current.map((row) => (row.id === id ? { ...row, ...update } : row)));

  const renderNewRow = (row: NewFieldRow) => {
    const error = getNewRowError(row);
    return (
      <EuiFormRow
        key={row.id}
        display="rowCompressed"
        fullWidth
        isInvalid={!!error}
        error={error}
        data-test-subj="ruleTestNewField"
      >
        <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false}>
          <EuiFlexItem css={{ minWidth: 0 }}>
            <EsFieldSelector
              indexPattern={indexPattern}
              placeholder={i18n.ADD_FIELD_PLACEHOLDER}
              aria-label={i18n.ADD_FIELD}
              selectedField={
                row.field
                  ? indexPattern.fields.find(({ name }) => name === row.field) ?? {
                      name: row.field,
                      type: 'keyword',
                    }
                  : undefined
              }
              acceptsCustomOptions
              autoFocus
              compressed
              onChange={([selected]) => {
                updateNewRow(row.id, { field: selected?.name });
                if (selected) {
                  // The combo box keeps the focus while it closes. Move the focus after that.
                  setTimeout(() => valueInputs.current[row.id]?.focus());
                }
              }}
            />
          </EuiFlexItem>
          <EuiFlexItem css={{ minWidth: 0 }}>
            <EuiFieldText
              compressed
              fullWidth
              value={row.text}
              placeholder={i18n.ADD_VALUE}
              aria-label={i18n.NEW_FIELD_VALUE}
              isInvalid={!!error}
              inputRef={(input) => {
                valueInputs.current[row.id] = input;
              }}
              onChange={(change) => updateNewRow(row.id, { text: change.target.value })}
              data-test-subj="ruleTestNewFieldValue"
            />
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiToolTip content={i18n.REMOVE_NEW_FIELD} disableScreenReaderOutput>
              <EuiButtonIcon
                iconType="cross"
                size="xs"
                color="text"
                aria-label={i18n.REMOVE_NEW_FIELD}
                onClick={() => setNewRows((current) => current.filter(({ id }) => id !== row.id))}
              />
            </EuiToolTip>
          </EuiFlexItem>
        </EuiFlexGroup>
      </EuiFormRow>
    );
  };

  const renderLatestEventTimeRow = () => (
    <>
      <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false} wrap>
        <EuiFlexItem grow={false}>
          <EuiText size="s">
            <strong>{i18n.TIME_LABEL}</strong>
          </EuiText>
        </EuiFlexItem>
        <EuiFlexItem grow={false}>
          <EuiText size="s">{i18n.BEFORE_THE_RUN(formatDuration(1000))}</EuiText>
        </EuiFlexItem>
      </EuiFlexGroup>
      <EuiText size="xs" color="subdued">
        {i18n.RUN_TIME_FIXED}
      </EuiText>
      <EuiHorizontalRule margin="m" />
    </>
  );

  const renderTimeRow = () => (
    <>
      <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false} wrap>
        <EuiFlexItem grow={false}>
          <EuiText size="s">
            <strong>{timeMode === 'age' ? i18n.INDICATOR_AGE_LABEL : i18n.TIME_LABEL}</strong>
          </EuiText>
        </EuiFlexItem>
        <EuiFlexItem grow={false} css={{ width: 90 }}>
          <EuiFieldNumber
            compressed
            min={0}
            max={timeMode === 'age' ? MAX_INDICATOR_DAYS_BEFORE_RUN : undefined}
            step={timeMode === 'age' ? 1 : 'any'}
            value={gapAmount}
            isInvalid={!isGapValid}
            readOnly={isReadOnly}
            aria-label={timeMode === 'age' ? i18n.INDICATOR_AGE_DAYS : i18n.TIME_AMOUNT}
            onChange={(change) => setGapAmount(change.target.value)}
            data-test-subj="ruleTestEventGap"
          />
        </EuiFlexItem>
        {timeMode !== 'age' && (
          <EuiFlexItem grow={false}>
            <EuiSelect
              compressed
              options={TIME_UNITS}
              value={gapUnit}
              disabled={isReadOnly}
              aria-label={i18n.TIME_UNIT}
              onChange={(change) => setGapUnit(change.target.value)}
              data-test-subj="ruleTestEventGapUnit"
            />
          </EuiFlexItem>
        )}
        <EuiFlexItem grow={false}>
          <EuiText size="s">
            {timeMode === 'gap' && i18n.AFTER_EVENT(position)}
            {timeMode === 'before_run' && i18n.BEFORE_THE_RUN_SUFFIX}
            {timeMode === 'age' && i18n.INDICATOR_AGE_HELP}
          </EuiText>
        </EuiFlexItem>
        {timeMode === 'gap' && previousTime != null && position > 1 && isGapValid && (
          <EuiFlexItem grow={false}>
            <EuiText size="xs" color="subdued">
              {i18n.FROM_START(
                formatDuration(
                  previousTime + gap - (getEventTime(events[0], timestampFields) ?? previousTime)
                )
              )}
            </EuiText>
          </EuiFlexItem>
        )}
      </EuiFlexGroup>
      {timeMode === 'age' && (
        <EuiText size="xs" color="subdued">
          {i18n.INDICATOR_AGE_NOTE}
        </EuiText>
      )}
      <EuiHorizontalRule margin="m" />
    </>
  );

  return (
    <>
      <EuiFlyoutHeader hasBorder>
        <EuiFlexGroup alignItems="center" justifyContent="spaceBetween" responsive={false}>
          <EuiFlexItem grow={false}>
            <EuiTitle size="s">
              <h3 id={titleId}>{isNew ? labels.newTitle : labels.title(position + 1)}</h3>
            </EuiTitle>
          </EuiFlexItem>
          {!isNew && (
            <EuiFlexItem grow={false}>
              <EuiFlexGroup gutterSize="xs" alignItems="center" responsive={false}>
                {events.length > 1 && !isDirty && (
                  <EuiFlexItem grow={false}>
                    <EuiPagination
                      aria-label={i18n.EVENT_PAGINATION}
                      compressed
                      pageCount={events.length}
                      activePage={position}
                      onPageClick={onSelect}
                    />
                  </EuiFlexItem>
                )}
                {!isReadOnly && (
                  <>
                    <EuiFlexItem grow={false}>
                      <EuiToolTip
                        content={
                          isFull
                            ? i18n.MAX_DOCUMENTS_REACHED(MAX_RULE_TEST_EVENTS)
                            : isDirty
                            ? i18n.APPLY_OR_CANCEL_FIRST
                            : labels.copy(position + 1)
                        }
                        disableScreenReaderOutput={!isDirty && !isFull}
                      >
                        <EuiButtonIcon
                          iconType="copy"
                          aria-label={labels.copy(position + 1)}
                          isDisabled={isDirty || isFull}
                          onClick={() => onCopy(position)}
                          data-test-subj="ruleTestCopyEvent"
                        />
                      </EuiToolTip>
                    </EuiFlexItem>
                    <EuiFlexItem grow={false}>
                      <EuiToolTip content={labels.remove(position + 1)} disableScreenReaderOutput>
                        <EuiButtonIcon
                          iconType="trash"
                          color="danger"
                          aria-label={labels.remove(position + 1)}
                          onClick={() => onDelete(position)}
                          data-test-subj="ruleTestDeleteEvent"
                        />
                      </EuiToolTip>
                    </EuiFlexItem>
                  </>
                )}
              </EuiFlexGroup>
            </EuiFlexItem>
          )}
        </EuiFlexGroup>
        <EuiText size="xs" color="subdued">
          {`${event._index ?? i18n.EVENT_INDEX_UNKNOWN} · ${i18n.EVENT_FIELDS_COUNT(
            flattenDocument(draft._source).length
          )}`}
        </EuiText>
        <EuiSpacer size="s" />
        <EuiTabs size="s" bottomBorder={false}>
          <EuiTab isSelected={tab === 'fields'} onClick={() => setTab('fields')}>
            {i18n.EVENT_TAB_FIELDS}
          </EuiTab>
          <EuiTab isSelected={tab === 'json'} onClick={() => setTab('json')}>
            {i18n.EVENT_TAB_JSON}
          </EuiTab>
        </EuiTabs>
      </EuiFlyoutHeader>
      <EuiFlyoutBody>
        {tab === 'json' ? (
          <JsonCodeEditor json={draft._source} height={600} hasLineNumbers />
        ) : (
          <>
            {isLatestEvent ? renderLatestEventTimeRow() : hasTimeRow && renderTimeRow()}
            {ruleFields.length > 0 && (
              <>
                <EuiTitle size="xxs">
                  <h4>{labels.ruleFieldsSection(ruleFields.length)}</h4>
                </EuiTitle>
                <EuiText size="xs" color="subdued">
                  {i18n.REMOVE_FIELD_HINT}
                </EuiText>
                <EuiSpacer size="s" />
                {ruleFields.map((field, index) => renderRow(field, false, isNew && index === 0))}
                <EuiHorizontalRule margin="m" />
              </>
            )}
            <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false} wrap>
              <EuiFlexItem grow={false}>
                <EuiTitle size="xxs">
                  <h4>{i18n.OTHER_FIELDS_SECTION(otherFields.length)}</h4>
                </EuiTitle>
              </EuiFlexItem>
              <EuiFlexItem css={{ minWidth: 160 }}>
                <EuiFieldSearch
                  compressed
                  fullWidth
                  isClearable
                  value={search}
                  placeholder={i18n.EVENT_SEARCH}
                  aria-label={i18n.EVENT_SEARCH}
                  onChange={(change) => setSearch(change.target.value)}
                />
              </EuiFlexItem>
              {!isReadOnly && (
                <EuiFlexItem grow={false}>
                  <EuiButtonEmpty
                    size="s"
                    iconType="plusCircle"
                    onClick={() =>
                      setNewRows((current) => [
                        { id: newRowId(), field: undefined, text: '' },
                        ...current,
                      ])
                    }
                    data-test-subj="ruleTestAddField"
                  >
                    {i18n.ADD_FIELD}
                  </EuiButtonEmpty>
                </EuiFlexItem>
              )}
            </EuiFlexGroup>
            <EuiSpacer size="s" />
            {newRows.map(renderNewRow)}
            {otherFields.map((field) => renderRow(field, true))}
          </>
        )}
      </EuiFlyoutBody>
      <EuiFlyoutFooter>
        {!isReadOnly && (
          <>
            <EuiText size="xs" color="subdued">
              {i18n.APPLY_EVENT_HELP(saveLabel)}
            </EuiText>
            <EuiSpacer size="s" />
          </>
        )}
        <EuiFlexGroup justifyContent="spaceBetween" responsive={false}>
          <EuiFlexItem grow={false}>
            <EuiButtonEmpty onClick={onCancel} data-test-subj="ruleTestEventCancel">
              {isDirty && !isReadOnly ? i18n.CANCEL : i18n.CLOSE}
            </EuiButtonEmpty>
          </EuiFlexItem>
          {!isReadOnly && (
            <EuiFlexItem grow={false}>
              <EuiButton
                fill
                isDisabled={!isDirty || hasErrors}
                onClick={apply}
                data-test-subj="ruleTestEventApply"
              >
                {isNew ? labels.addToTest : i18n.APPLY_EVENT}
              </EuiButton>
            </EuiFlexItem>
          )}
        </EuiFlexGroup>
      </EuiFlyoutFooter>
    </>
  );
};
