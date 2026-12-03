/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import type { ReactNode } from 'react';
import {
  EuiBadge,
  EuiButton,
  EuiButtonEmpty,
  EuiCallOut,
  EuiEmptyPrompt,
  EuiFlexGroup,
  EuiFlexItem,
  EuiHealth,
  EuiLink,
  EuiLoadingSpinner,
  EuiModal,
  EuiModalBody,
  EuiModalFooter,
  EuiModalHeader,
  EuiModalHeaderTitle,
  EuiNotificationBadge,
  EuiProgress,
  EuiSpacer,
  EuiTab,
  EuiTabs,
  EuiText,
  EuiTitle,
  EuiToolTip,
  useGeneratedHtmlId,
} from '@elastic/eui';
import { KbnInfoCallout } from '@kbn/ui-callout';
import type {
  RuleTestResult,
  RuleTestSummary,
} from '../../../../common/api/detection_engine/rule_tests';
import { SecurityPageName } from '../../../../common/constants';
import { getRuleDetailsTabUrl } from '../../../common/components/link_to/redirect_to_detection_engine';
import { useSecuritySolutionLinkProps } from '../../../common/components/links/link_props';
import { RuleDetailTabs } from '../../rule_details_ui/pages/rule_details/use_rule_details_tabs';
import type { RuleEditTestState, RuleEditTestsRun } from '../hooks/use_rule_edit_tests';
import { getShortWhy } from '../utils/short_why';
import * as i18n from '../translations';
import { STATUS_COLOR, STATUS_LABEL } from './rule_test_status';

export type RulePreviewPanelTab = 'preview' | 'tests';

const listCss = { listStyle: 'none', margin: 0, padding: 0 } as const;

/** The right panel of the rule edit page: "Preview" (rule preview) and "Tests". */
export const RulePreviewPanelTabs = ({
  selectedTab,
  onSelectTab,
  failedCount,
  preview,
  tests,
}: {
  selectedTab: RulePreviewPanelTab;
  onSelectTab: (tab: RulePreviewPanelTab) => void;
  failedCount: number;
  preview: ReactNode;
  tests: ReactNode;
}) => (
  <>
    <EuiTabs size="s" bottomBorder>
      <EuiTab
        isSelected={selectedTab === 'preview'}
        onClick={() => onSelectTab('preview')}
        data-test-subj="rulePreviewPanelTabPreview"
      >
        {i18n.PANEL_TAB_PREVIEW}
      </EuiTab>
      <EuiTab
        isSelected={selectedTab === 'tests'}
        onClick={() => onSelectTab('tests')}
        append={
          failedCount > 0 ? (
            <EuiNotificationBadge color="accent">{failedCount}</EuiNotificationBadge>
          ) : undefined
        }
        data-test-subj="rulePreviewPanelTabTests"
      >
        {i18n.PANEL_TAB_TESTS}
      </EuiTab>
    </EuiTabs>
    <EuiSpacer size="m" />
    {/* The preview keeps its state while the Tests tab shows. */}
    <div hidden={selectedTab !== 'preview'}>{preview}</div>
    {selectedTab === 'tests' && tests}
  </>
);

/** A link to one test on the Tests tab of the rule. It opens a new browser tab: the form keeps its changes. */
const TestLink = ({ ruleObjectId, test }: { ruleObjectId: string; test: RuleTestSummary }) => {
  const { href } = useSecuritySolutionLinkProps({
    deepLinkId: SecurityPageName.rules,
    path: getRuleDetailsTabUrl(
      ruleObjectId,
      RuleDetailTabs.tests,
      `?test=${encodeURIComponent(test.id)}`
    ),
  });
  return (
    <EuiLink href={href} target="_blank" data-test-subj="ruleEditTestLink">
      {test.name}
    </EuiLink>
  );
};

const ResultLine = ({ result }: { result: RuleTestResult | undefined }) =>
  result ? (
    <EuiHealth color={STATUS_COLOR[result.status]}>{STATUS_LABEL[result.status]}</EuiHealth>
  ) : (
    <EuiHealth color="subdued">{i18n.STATUS_NOT_RUN}</EuiHealth>
  );

/** The state of one test: waiting, running (with a spinner), or its result. */
const TestStateLine = ({ state }: { state: RuleEditTestState | undefined }) => {
  if (state?.state === 'running') {
    return (
      <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false}>
        <EuiFlexItem grow={false}>
          <EuiLoadingSpinner size="s" />
        </EuiFlexItem>
        <EuiFlexItem grow={false}>
          <EuiText size="s">{i18n.STATUS_RUNNING}</EuiText>
        </EuiFlexItem>
      </EuiFlexGroup>
    );
  }
  if (state?.state === 'done') {
    return <ResultLine result={state.result} />;
  }
  return <EuiHealth color="subdued">{i18n.STATUS_WAITING}</EuiHealth>;
};

/** The Tests tab of the right panel of the rule edit page. */
export const RuleEditTestsPanel = ({
  ruleObjectId,
  tests,
  run,
  isRunning,
  isRunOutdated,
  progress,
  error,
  onRun,
}: {
  ruleObjectId: string;
  tests: RuleTestSummary[];
  run: RuleEditTestsRun | null;
  isRunning: boolean;
  isRunOutdated: boolean;
  progress: Record<string, RuleEditTestState>;
  error: Error | null;
  onRun: () => void;
}) => {
  if (tests.length === 0) {
    return (
      <EuiEmptyPrompt
        color="subdued"
        iconType="flask"
        titleSize="xs"
        title={<h3>{i18n.EDIT_TESTS_EMPTY_TITLE}</h3>}
        body={<p>{i18n.EDIT_TESTS_EMPTY_BODY}</p>}
        data-test-subj="ruleEditTestsEmpty"
      />
    );
  }
  const resultOf = (testId: string) =>
    run?.results.find(({ test_id: id }) => id === testId)?.result;
  return (
    <div data-test-subj="ruleEditTests">
      <EuiFlexGroup alignItems="center" justifyContent="spaceBetween" responsive={false}>
        <EuiFlexItem>
          <EuiTitle size="xs">
            <h3>{i18n.EDIT_TESTS_TITLE(tests.length)}</h3>
          </EuiTitle>
        </EuiFlexItem>
        <EuiFlexItem grow={false}>
          <EuiButton
            size="s"
            iconType="play"
            isLoading={isRunning}
            onClick={onRun}
            data-test-subj="ruleEditRunTests"
          >
            {i18n.EDIT_TESTS_RUN}
          </EuiButton>
        </EuiFlexItem>
      </EuiFlexGroup>
      <EuiText size="xs" color="subdued">
        {i18n.EDIT_TESTS_HELP}
      </EuiText>
      {isRunOutdated && !isRunning && (
        <>
          <EuiSpacer size="s" />
          <KbnInfoCallout size="s" title={i18n.EDIT_TESTS_OUTDATED} />
        </>
      )}
      {error && !isRunning && (
        <>
          <EuiSpacer size="s" />
          <EuiCallOut
            announceOnMount
            color="danger"
            iconType="error"
            size="s"
            title={i18n.RUN_ERROR}
          >
            <p>{error.message}</p>
          </EuiCallOut>
        </>
      )}
      <EuiSpacer size="m" />
      {tests.map((test) => {
        // During a run, each row shows the state of its test.
        const result = isRunning || isRunOutdated ? undefined : resultOf(test.id);
        const why = result && result.status !== 'passed' ? getShortWhy(result) : undefined;
        return (
          <div key={test.id} data-test-subj="ruleEditTestRow">
            {/* In a narrow panel, the name goes below the status. */}
            <EuiFlexGroup gutterSize="s" alignItems="flexStart" responsive={false} wrap>
              <EuiFlexItem grow={false} css={{ minWidth: 110 }}>
                {isRunning ? (
                  <TestStateLine state={progress[test.id]} />
                ) : (
                  <ResultLine result={result} />
                )}
              </EuiFlexItem>
              <EuiFlexItem css={{ minWidth: 160 }}>
                <TestLink ruleObjectId={ruleObjectId} test={test} />
                {result && result.status !== 'passed' && (
                  <EuiText size="xs" color="subdued">
                    {result.reason}
                    {why && ` ${why}`}
                  </EuiText>
                )}
              </EuiFlexItem>
            </EuiFlexGroup>
            <EuiSpacer size="s" />
          </div>
        );
      })}
    </div>
  );
};

/**
 * "Run N tests and save": shows each test while it runs, with a progress line and "Cancel".
 * When all tests pass, it shows that the rule saves. When a test fails or does not run, the modal
 * stays open with the "Why" of these tests, "Review the tests" and "Save anyway".
 */
export const RuleTestsRunModal = ({
  tests,
  progress,
  isRunning,
  error,
  failedCount,
  isSaving,
  onCancel,
  onClose,
  onReview,
  onSaveAnyway,
  onAskAi,
}: {
  tests: RuleTestSummary[];
  progress: Record<string, RuleEditTestState>;
  isRunning: boolean;
  error: Error | null;
  /** Tests that failed or did not run. More than 0: the user decides. */
  failedCount: number;
  /** All tests passed and the rule saves. */
  isSaving: boolean;
  onCancel: () => void;
  onClose: () => void;
  onReview: () => void;
  onSaveAnyway: () => void;
  /** Opens the AI agent chat about the failed tests. Not set when the chat is not available. */
  onAskAi?: () => void;
}) => {
  const titleId = useGeneratedHtmlId();
  const done = tests.filter(({ id }) => progress[id]?.state === 'done').length;
  const hasFailures = !isRunning && !error && failedCount > 0;
  return (
    <EuiModal
      aria-labelledby={titleId}
      onClose={isRunning ? onCancel : hasFailures ? onReview : isSaving ? () => {} : onClose}
      maxWidth={640}
      data-test-subj="ruleEditTestsRunModal"
    >
      <EuiModalHeader>
        <EuiModalHeaderTitle id={titleId}>
          {hasFailures
            ? i18n.FAILED_TESTS_MODAL_TITLE(failedCount)
            : isSaving
            ? i18n.ALL_TESTS_PASS_TITLE(tests.length)
            : i18n.RUN_MODAL_TITLE}
        </EuiModalHeaderTitle>
      </EuiModalHeader>
      <EuiModalBody>
        {error && (
          <>
            <EuiCallOut
              announceOnMount
              color="danger"
              iconType="error"
              size="s"
              title={i18n.RUN_MODAL_ERROR_TITLE}
            >
              <p>{error.message}</p>
            </EuiCallOut>
            <EuiSpacer size="m" />
          </>
        )}
        <EuiText size="s" color="subdued">
          <p>{hasFailures ? i18n.FAILED_TESTS_MODAL_BODY : i18n.RUN_MODAL_HELP}</p>
        </EuiText>
        <EuiSpacer size="m" />
        <EuiProgress
          value={done}
          max={tests.length}
          size="s"
          color={hasFailures ? 'danger' : isSaving ? 'success' : 'primary'}
          label={i18n.RUN_MODAL_PROGRESS_LABEL}
          valueText={i18n.RUN_MODAL_PROGRESS(done, tests.length)}
          data-test-subj="ruleEditTestsRunProgress"
        />
        <EuiSpacer size="m" />
        <ul css={listCss} aria-live="polite">
          {tests.map((test) => {
            const state = progress[test.id];
            const result = state?.state === 'done' ? state.result : undefined;
            const why = result && result.status !== 'passed' ? getShortWhy(result) : undefined;
            return (
              <li key={test.id} data-test-subj="ruleEditTestsRunRow">
                <EuiFlexGroup gutterSize="s" alignItems="flexStart" responsive={false} wrap>
                  <EuiFlexItem grow={false} css={{ minWidth: 110 }}>
                    <TestStateLine state={state} />
                  </EuiFlexItem>
                  <EuiFlexItem css={{ minWidth: 200 }}>
                    <EuiText size="s">
                      {test.name}
                      {result?.status === 'failed' && test.last_result?.status === 'failed' && (
                        <>
                          {' '}
                          <EuiBadge color="hollow">{i18n.FAILED_BEFORE}</EuiBadge>
                        </>
                      )}
                    </EuiText>
                    {result && result.status !== 'passed' && (
                      <EuiText size="xs" color="subdued">
                        {result.reason}
                        {why && ` ${why}`}
                      </EuiText>
                    )}
                  </EuiFlexItem>
                </EuiFlexGroup>
                <EuiSpacer size="s" />
              </li>
            );
          })}
        </ul>
      </EuiModalBody>
      <EuiModalFooter>
        {isRunning && (
          <EuiToolTip content={i18n.RUN_MODAL_CANCEL_HELP}>
            <EuiButtonEmpty onClick={onCancel} data-test-subj="ruleEditTestsRunCancel">
              {i18n.RUN_MODAL_CANCEL}
            </EuiButtonEmpty>
          </EuiToolTip>
        )}
        {isSaving && (
          <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false}>
            <EuiFlexItem grow={false}>
              <EuiLoadingSpinner size="m" />
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiText size="s">{i18n.SAVING_RULE}</EuiText>
            </EuiFlexItem>
          </EuiFlexGroup>
        )}
        {hasFailures && (
          <>
            {onAskAi && (
              <EuiButtonEmpty
                iconType="sparkles"
                onClick={onAskAi}
                data-test-subj="ruleEditTestsRunAskAi"
              >
                {i18n.ASK_AI}
              </EuiButtonEmpty>
            )}
            <EuiButtonEmpty onClick={onReview} data-test-subj="ruleEditTestsRunReview">
              {i18n.REVIEW_THE_TESTS}
            </EuiButtonEmpty>
            {/* The same color as "Add anyway" and "Save anyway" in the exception flyouts. */}
            <EuiButton fill onClick={onSaveAnyway} data-test-subj="ruleEditTestsRunSaveAnyway">
              {i18n.SAVE_ANYWAY}
            </EuiButton>
          </>
        )}
        {!isRunning && error && (
          <EuiButton onClick={onClose} data-test-subj="ruleEditTestsRunClose">
            {i18n.RUN_MODAL_CLOSE}
          </EuiButton>
        )}
      </EuiModalFooter>
    </EuiModal>
  );
};
