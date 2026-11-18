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
  EuiFilePicker,
  EuiFlexGroup,
  EuiFlexItem,
  EuiFlyoutBody,
  EuiFlyoutFooter,
  EuiFlyoutHeader,
  EuiIcon,
  EuiSpacer,
  EuiText,
  EuiTitle,
} from '@elastic/eui';
import { CodeEditor } from '@kbn/code-editor';
import { KbnDangerCallout } from '@kbn/ui-callout';
import type { RuleTestEvent } from '../../../../../common/api/detection_engine/rule_tests';
import { getDocumentValue } from '../../../../../common/detection_engine/rule_tests/utils';
import { flattenDocument, parseEvents } from '../../utils/events';
import { MAX_RULE_TEST_EVENTS_BYTES } from '../../../../../common/detection_engine/rule_tests/constants';
import * as i18n from '../../translations';
import type { TestDocumentKind } from './document_labels';
import { DOCUMENT_LABELS } from './document_labels';

const MAX_LISTED_DOCUMENTS = 20;

interface PasteEventsPanelProps {
  titleId: string;
  kind: TestDocumentKind;
  ruleFields: string[];
  maxEvents: number;
  onCancel: () => void;
  onAdd: (events: RuleTestEvent[]) => void;
}

/** Adds events or indicators from pasted JSON or from a file, in the child flyout. */
export const PasteEventsPanel = ({
  titleId,
  kind,
  ruleFields,
  maxEvents,
  onCancel,
  onAdd,
}: PasteEventsPanelProps) => {
  const [text, setText] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const { events, error: parseError } = useMemo(() => parseEvents(text), [text]);
  const error = fileError ?? parseError;
  const isTooMany = events.length > maxEvents;

  const readFile = (files: FileList | null) => {
    const file = files?.[0];
    setFileError(null);
    if (!file) {
      return;
    }
    if (file.size > MAX_RULE_TEST_EVENTS_BYTES) {
      setFileError(i18n.FILE_TOO_LARGE(MAX_RULE_TEST_EVENTS_BYTES / 1_000_000));
      return;
    }
    file
      .text()
      .then(setText)
      .catch(() => setFileError(i18n.FILE_NOT_READ));
  };

  return (
    <>
      <EuiFlyoutHeader hasBorder>
        <EuiTitle size="s">
          <h3 id={titleId}>{DOCUMENT_LABELS[kind].pasteTitle}</h3>
        </EuiTitle>
      </EuiFlyoutHeader>
      <EuiFlyoutBody>
        <EuiText size="s" color="subdued">
          <p>{DOCUMENT_LABELS[kind].pasteHelp}</p>
        </EuiText>
        <EuiSpacer size="m" />
        <EuiFilePicker
          compressed
          fullWidth
          display="default"
          accept=".json,.ndjson,.jsonl,.txt"
          initialPromptText={i18n.PASTE_FILE_PROMPT}
          onChange={readFile}
        />
        <EuiSpacer size="s" />
        <CodeEditor
          languageId="json"
          value={text}
          onChange={(value) => {
            setFileError(null);
            setText(value);
          }}
          height={320}
          aria-label={i18n.PASTE_EDITOR_LABEL}
          options={{ minimap: { enabled: false }, scrollBeyondLastLine: false, wordWrap: 'on' }}
          dataTestSubj="ruleTestPasteEditor"
        />
        <EuiSpacer size="m" />
        {error && <KbnDangerCallout size="s" title={i18n.INVALID_JSON} text={error} />}
        {!error && events.length > 0 && (
          <>
            <EuiText size="s">
              <strong>{i18n.DOCUMENTS_FOUND(events.length)}</strong>
            </EuiText>
            {isTooMany && (
              <EuiText size="s" color="danger">
                {i18n.TOO_MANY_EVENTS(maxEvents)}
              </EuiText>
            )}
            <EuiSpacer size="s" />
            {events.slice(0, MAX_LISTED_DOCUMENTS).map((event, position) => {
              const missing = ruleFields.filter(
                (field) => getDocumentValue(event._source, field) == null
              );
              return (
                <EuiFlexGroup key={position} gutterSize="s" alignItems="center" responsive={false}>
                  <EuiFlexItem grow={false}>
                    <EuiIcon
                      type={missing.length ? 'warning' : 'checkCircleFill'}
                      color={missing.length ? 'warning' : 'success'}
                      aria-hidden={true}
                    />
                  </EuiFlexItem>
                  <EuiFlexItem>
                    <EuiText size="xs">
                      {i18n.PASTED_DOCUMENT(
                        position + 1,
                        flattenDocument(event._source).length,
                        ruleFields.length - missing.length,
                        ruleFields.length
                      )}
                      {missing.length > 0 && ` ${i18n.MISSING_RULE_FIELDS(missing.join(', '))}`}
                    </EuiText>
                  </EuiFlexItem>
                </EuiFlexGroup>
              );
            })}
          </>
        )}
      </EuiFlyoutBody>
      <EuiFlyoutFooter>
        <EuiFlexGroup justifyContent="spaceBetween" responsive={false}>
          <EuiFlexItem grow={false}>
            <EuiButtonEmpty onClick={onCancel}>{i18n.CANCEL}</EuiButtonEmpty>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiButton
              fill
              isDisabled={!!error || events.length === 0 || isTooMany}
              onClick={() => onAdd(events)}
              data-test-subj="ruleTestPasteAddButton"
            >
              {DOCUMENT_LABELS[kind].addN(events.length)}
            </EuiButton>
          </EuiFlexItem>
        </EuiFlexGroup>
      </EuiFlyoutFooter>
    </>
  );
};
