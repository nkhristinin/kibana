/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  EuiButtonEmpty,
  EuiCallOut,
  EuiCheckbox,
  EuiFlexGroup,
  EuiFlexItem,
  EuiHealth,
  EuiPanel,
  EuiSpacer,
  EuiText,
  useEuiTheme,
} from '@elastic/eui';
import { css } from '@emotion/react';
import type { ApplicationStart } from '@kbn/core-application-browser';
import type { Attachment } from '@kbn/agent-builder-common/attachments';
import type {
  AttachmentRenderProps,
  InlineRenderCallbacks,
} from '@kbn/agent-builder-browser/attachments';
import { ActionButtonType } from '@kbn/agent-builder-browser/attachments';
import { APP_UI_ID } from '../../../../common/constants';
import type { SecurityAgentBuilderAttachments } from '../../../../common/constants';
import type {
  RuleTestCoverageItem,
  RuleTestDraftItem,
  RuleTestDraftsAttachmentData,
} from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { getRuleTestPath } from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { useRule } from '../../../detection_engine/rule_management/logic/use_rule';
import { bulkCreateRuleTests, runRuleTests } from '../../../detection_engine/rule_tests/api/api';
import {
  useFindRuleTestsQuery,
  useInvalidateFindRuleTestsQuery,
} from '../../../detection_engine/rule_tests/api/use_rule_tests';
import { RuleTestFlyout } from '../../../detection_engine/rule_tests/components/rule_test_flyout';
import {
  ExpectedBadge,
  STATUS_COLOR,
  STATUS_LABEL,
} from '../../../detection_engine/rule_tests/components/rule_test_status';
import { useAppToasts } from '../../../common/hooks/use_app_toasts';
import * as i18n from './translations';

export type RuleTestDraftsAttachment = Attachment<
  SecurityAgentBuilderAttachments.ruleTestDrafts,
  RuleTestDraftsAttachmentData
>;

const listCss = { listStyle: 'none', margin: 0, padding: 0 } as const;

const COVERAGE_KINDS: ReadonlyArray<{
  kind: RuleTestCoverageItem['kind'];
  label: (covered: number, total: number) => string;
}> = [
  { kind: 'condition', label: i18n.COVERAGE_CONDITIONS },
  { kind: 'exception', label: i18n.COVERAGE_EXCEPTIONS },
  { kind: 'decision', label: i18n.COVERAGE_DECISIONS },
];

/** One short line: for each kind, the covered items of all items, and the items not covered. */
const getCoverageText = (coverage: RuleTestCoverageItem[]): string => {
  const parts = COVERAGE_KINDS.flatMap(({ kind, label }) => {
    const items = coverage.filter((item) => item.kind === kind);
    return items.length ? [label(items.filter(({ covered }) => covered).length, items.length)] : [];
  });
  const missing = coverage.filter(({ covered }) => !covered).map(({ item }) => item);
  return `${i18n.COVERAGE}: ${parts.join(', ')}.${
    missing.length ? ` ${i18n.NOT_COVERED(missing.join(', '))}` : ''
  }`;
};

const toTestProps = (draft: RuleTestDraftItem) => ({
  name: draft.name,
  ...(draft.description ? { description: draft.description } : {}),
  expected: draft.expected,
  events: draft.events,
  ...(draft.indicators?.length ? { indicators: draft.indicators } : {}),
  source: draft.source,
});

/**
 * Tests that the AI agent proposes, with the result of each one on the saved rule. Nothing is
 * saved until the user saves the selected drafts, or saves one draft in the test flyout. A
 * draft that fails is not selected at first.
 */
export const RuleTestDraftsInlineContent: React.FC<
  AttachmentRenderProps<RuleTestDraftsAttachment> & {
    application: ApplicationStart;
    registerActionButtons?: InlineRenderCallbacks['registerActionButtons'];
  }
> = ({ attachment, application, registerActionButtons }) => {
  const {
    drafts,
    rule_id: ruleId,
    rule_object_id: ruleObjectId,
    free_slots: freeSlots,
    note,
    existing_tests: existingTests,
    gap,
    coverage,
  } = attachment.data;
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        drafts
          .filter(({ result, warning }) => result?.status === 'passed' && !warning)
          .map(({ draft_id: id }) => id)
      )
  );
  /** The saved test of each saved draft. */
  const [savedTests, setSavedTests] = useState<Readonly<Record<string, string>>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [editedDraft, setEditedDraft] = useState<RuleTestDraftItem | null>(null);
  const { data: rule } = useRule(ruleObjectId, false);
  const { data: tests } = useFindRuleTestsQuery(ruleId);
  const invalidateRuleTests = useInvalidateFindRuleTestsQuery();
  const { addError, addSuccess } = useAppToasts();
  const { euiTheme } = useEuiTheme();
  // Each item of the first line of a draft is as high as the "Edit" button, so the checkbox, the
  // name and the status stay on one line.
  const lineCss = css({ minHeight: euiTheme.size.l, justifyContent: 'center' });

  // A draft that a test of the rule has by name is saved: for example after a page reload.
  const savedByName = useMemo(() => {
    const testsByName = new Map((tests ?? []).map((test) => [test.name, test.id]));
    return Object.fromEntries(
      drafts.flatMap(({ draft_id: draftId, name }) => {
        const testId = testsByName.get(name);
        return testId ? [[draftId, testId]] : [];
      })
    );
  }, [drafts, tests]);
  const savedOf = useCallback(
    (draftId: string): string | undefined => savedTests[draftId] ?? savedByName[draftId],
    [savedByName, savedTests]
  );

  const toSave = drafts.filter(
    ({ draft_id: draftId }) => selected.has(draftId) && !savedOf(draftId)
  );
  const savedCount = drafts.filter(({ draft_id: draftId }) => savedOf(draftId)).length;
  const remainingSlots = Math.max(0, freeSlots - Object.keys(savedTests).length);

  const saveSelected = useCallback(async () => {
    if (toSave.length === 0 || toSave.length > remainingSlots) {
      return;
    }
    setIsSaving(true);
    const saved: Record<string, string> = {};
    const errors: unknown[] = [];
    try {
      const { results } = await bulkCreateRuleTests({
        rule_id: ruleId,
        tests: toSave.map(toTestProps),
      });
      results.forEach(({ id, error }, index) => {
        if (error) {
          errors.push(new Error(error.message));
        } else {
          saved[toSave[index].draft_id] = id;
        }
      });
    } catch (error) {
      errors.push(error);
    }
    setSavedTests((current) => ({ ...current, ...saved }));
    setIsSaving(false);
    if (errors.length) {
      addError(errors[0], { title: i18n.SAVE_ERROR });
    }
    const savedIds = Object.values(saved);
    if (savedIds.length) {
      addSuccess(i18n.SAVE_SELECTED(savedIds.length));
      // The saved tests get a stored result. The drafts ran already, so this is quick.
      await runRuleTests({ rule_id: ruleId, test_ids: savedIds }).catch(() => undefined);
    }
    await invalidateRuleTests();
  }, [addError, addSuccess, invalidateRuleTests, remainingSlots, ruleId, toSave]);

  // The header keeps the buttons in its state: register them again only when they change, with a
  // handler that always calls the latest save.
  const saveSelectedRef = useRef(saveSelected);
  saveSelectedRef.current = saveSelected;
  const toSaveCount = toSave.length;
  useEffect(() => {
    registerActionButtons?.([
      {
        label: isSaving ? i18n.SAVING : i18n.SAVE_SELECTED(toSaveCount),
        icon: 'save',
        type: ActionButtonType.PRIMARY,
        color: 'primary',
        disabled: isSaving || toSaveCount === 0 || toSaveCount > remainingSlots,
        ...(toSaveCount === 0
          ? { disabledReason: i18n.NOTHING_SELECTED }
          : toSaveCount > remainingSlots
          ? { disabledReason: i18n.TOO_MANY_SELECTED(remainingSlots) }
          : {}),
        handler: () => saveSelectedRef.current(),
      },
    ]);
  }, [isSaving, registerActionButtons, remainingSlots, toSaveCount]);

  const toggle = (draftId: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(draftId)) {
        next.delete(draftId);
      } else {
        next.add(draftId);
      }
      return next;
    });

  const getHref = (testId: string) =>
    application.getUrlForApp(APP_UI_ID, { path: getRuleTestPath(ruleObjectId, testId) });

  return (
    <EuiPanel
      hasShadow={false}
      hasBorder={false}
      paddingSize="s"
      data-test-subj="securityRuleTestDraftsAttachment"
    >
      <EuiText size="s">
        <strong>
          {savedCount === drafts.length
            ? i18n.ALL_DRAFTS_SAVED(drafts.length)
            : i18n.DRAFTS_SUMMARY(drafts.length - savedCount)}
        </strong>
      </EuiText>
      {existingTests != null && savedCount === 0 && (
        <EuiText size="xs" data-test-subj="securityRuleTestDraftsCount">
          {gap
            ? i18n.EXISTING_AND_PROPOSED_FOR_GAP(existingTests, drafts.length, gap)
            : i18n.EXISTING_AND_PROPOSED(existingTests, drafts.length)}
        </EuiText>
      )}
      {coverage?.length ? (
        <EuiText size="xs" data-test-subj="securityRuleTestDraftsCoverage">
          {getCoverageText(coverage)}
        </EuiText>
      ) : null}
      {note && (
        <EuiText size="xs" color="subdued">
          {note}
        </EuiText>
      )}
      <EuiSpacer size="m" />
      <ul css={listCss}>
        {drafts.map((draft) => {
          const {
            draft_id: draftId,
            name,
            expected,
            result,
            warning,
            events,
            source,
            origin,
          } = draft;
          const savedTestId = savedOf(draftId);
          return (
            <li key={draftId} data-test-subj="securityRuleTestDraft">
              <EuiFlexGroup gutterSize="s" alignItems="flexStart" responsive={false}>
                <EuiFlexItem grow={false} css={lineCss}>
                  <EuiCheckbox
                    id={`rule-test-draft-${draftId}`}
                    checked={!!savedTestId || selected.has(draftId)}
                    disabled={!!savedTestId || isSaving}
                    onChange={() => toggle(draftId)}
                    aria-label={i18n.SELECT_DRAFT(name)}
                  />
                </EuiFlexItem>
                <EuiFlexItem css={{ minWidth: 0 }}>
                  <EuiFlexGroup gutterSize="s" alignItems="flexStart" responsive={false}>
                    <EuiFlexItem css={[lineCss, { minWidth: 0 }]}>
                      <EuiText size="s">
                        <strong>{name}</strong>
                      </EuiText>
                    </EuiFlexItem>
                    <EuiFlexItem grow={false} css={lineCss}>
                      {savedTestId ? (
                        <EuiHealth color="success">{i18n.SAVED}</EuiHealth>
                      ) : result ? (
                        <EuiHealth color={STATUS_COLOR[result.status]}>
                          {STATUS_LABEL[result.status]}
                        </EuiHealth>
                      ) : (
                        <EuiHealth color="subdued">{i18n.NOT_RUN}</EuiHealth>
                      )}
                    </EuiFlexItem>
                    <EuiFlexItem grow={false} css={lineCss}>
                      {savedTestId ? (
                        <EuiButtonEmpty
                          size="xs"
                          iconType="eye"
                          href={getHref(savedTestId)}
                          aria-label={i18n.OPEN_SAVED_TEST_LABEL(name)}
                        >
                          {i18n.OPEN_SAVED_TEST}
                        </EuiButtonEmpty>
                      ) : (
                        <EuiButtonEmpty
                          size="xs"
                          iconType="pencil"
                          isDisabled={!rule || isSaving}
                          onClick={() => setEditedDraft(draft)}
                          aria-label={i18n.EDIT_DRAFT_LABEL(name)}
                          data-test-subj="securityRuleTestDraftEdit"
                        >
                          {i18n.EDIT_DRAFT}
                        </EuiButtonEmpty>
                      )}
                    </EuiFlexItem>
                  </EuiFlexGroup>
                  <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false}>
                    <EuiFlexItem grow={false}>
                      <ExpectedBadge expected={expected} />
                    </EuiFlexItem>
                    {origin && (
                      <EuiFlexItem css={{ minWidth: 0 }}>
                        <EuiText size="xs" data-test-subj="securityRuleTestDraftOrigin">
                          {origin}
                        </EuiText>
                      </EuiFlexItem>
                    )}
                  </EuiFlexGroup>
                  <EuiText size="xs" color="subdued">
                    {i18n.EVENTS_COUNT(events.length)}
                    {source.alert_id ? ` · ${i18n.FROM_ALERT}` : ''}
                    {result && !savedTestId ? ` · ${result.reason}` : ''}
                  </EuiText>
                  {!savedTestId && result && result.status !== 'passed' && result.why?.length ? (
                    <EuiText size="xs">
                      <ul>
                        {result.why.map((sentence, index) => (
                          <li key={index}>{sentence}</li>
                        ))}
                      </ul>
                    </EuiText>
                  ) : null}
                  {!savedTestId && warning && (
                    <>
                      <EuiSpacer size="xs" />
                      <EuiCallOut
                        announceOnMount
                        color="warning"
                        iconType="warning"
                        size="s"
                        title={warning}
                      />
                    </>
                  )}
                </EuiFlexItem>
              </EuiFlexGroup>
              <EuiSpacer size="s" />
            </li>
          );
        })}
      </ul>
      {editedDraft && rule && (
        <RuleTestFlyout
          rule={rule}
          draft={editedDraft}
          isReadOnly={false}
          hideAskAi
          onClose={() => setEditedDraft(null)}
          onSaved={(test) => {
            setSavedTests((current) => ({ ...current, [editedDraft.draft_id]: test.id }));
            setEditedDraft(null);
          }}
        />
      )}
    </EuiPanel>
  );
};
