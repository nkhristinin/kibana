/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  EuiBadge,
  EuiCallOut,
  EuiFlexGroup,
  EuiFlexItem,
  EuiHealth,
  EuiLink,
  EuiLoadingSpinner,
  EuiPanel,
  EuiProgress,
  EuiSpacer,
  EuiText,
} from '@elastic/eui';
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
  RuleTestsAttachmentData,
  RuleTestsAttachmentResult,
} from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { getRuleTestPath } from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { runRuleTestsStream } from '../../../detection_engine/rule_tests/api/api';
import {
  ExpectedBadge,
  STATUS_COLOR,
  STATUS_LABEL,
} from '../../../detection_engine/rule_tests/components/rule_test_status';
import { getExceptionMatchText } from '../../../detection_engine/rule_tests/utils/short_why';
import * as testsI18n from '../../../detection_engine/rule_tests/translations';
import * as i18n from './translations';

export type RuleTestsAttachment = Attachment<
  SecurityAgentBuilderAttachments.ruleTests,
  RuleTestsAttachmentData
>;

const listCss = { listStyle: 'none', margin: 0, padding: 0 } as const;

/** The state of a row during "Run again": waiting, running, or its new result. */
type RowState = 'waiting' | 'running' | RuleTestsAttachmentResult;

/**
 * The results of a run of the rule tests from the AI agent, with a link to each test. "Run
 * again" runs the tests of the card in one streamed request: each row changes when its test
 * starts and ends.
 */
export const RuleTestsInlineContent: React.FC<
  AttachmentRenderProps<RuleTestsAttachment> & {
    application: ApplicationStart;
    registerActionButtons?: InlineRenderCallbacks['registerActionButtons'];
  }
> = ({ attachment, application, registerActionButtons }) => {
  const {
    results: cardResults,
    changed_rule: isChangedRule,
    proposed_exception: proposedException,
    exception_items: exceptionItems,
    rule_id: ruleId,
    rule_name: ruleName,
    rule_object_id: ruleObjectId,
  } = attachment.data;
  const [results, setResults] = useState(cardResults);
  const [rowStates, setRowStates] = useState<Record<string, RowState> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const isRunning = rowStates != null;

  const runAgain = useCallback(async () => {
    const testIds = results.flatMap(({ test_id: id }) => (id ? [id] : []));
    if (testIds.length === 0 || controllerRef.current) {
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setError(null);
    setRowStates(Object.fromEntries(testIds.map((id) => [id, 'waiting'])));
    try {
      const response = await runRuleTestsStream(
        {
          rule_id: ruleId,
          test_ids: testIds,
          ...(exceptionItems ? { exception_items: exceptionItems } : {}),
        },
        controller,
        {
          onTestStart: (testId) => setRowStates((current) => ({ ...current, [testId]: 'running' })),
          onTestResult: ({ test_id: testId, result }) => {
            const row = results.find(({ test_id: id }) => id === testId);
            if (!testId || !row) {
              return;
            }
            setRowStates((current) => ({
              ...current,
              [testId]: {
                ...row,
                status: result.status,
                reason: result.reason,
                why: [
                  ...(result.exception_matches ?? []).map(getExceptionMatchText),
                  ...(result.explanation ?? []),
                ],
              },
            }));
          },
        }
      );
      setResults((current) =>
        current.map((row) => {
          const next = response.results.find(({ test_id: id }) => id === row.test_id);
          return next
            ? {
                ...row,
                status: next.result.status,
                reason: next.result.reason,
                why: [
                  ...(next.result.exception_matches ?? []).map(getExceptionMatchText),
                  ...(next.result.explanation ?? []),
                ],
              }
            : row;
        })
      );
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : String(runError));
    } finally {
      setRowStates(null);
    }
    // A new run can start now. This run is the one in the ref: runs do not overlap.
    if (controllerRef.current === controller) {
      controllerRef.current = null;
    }
  }, [exceptionItems, results, ruleId]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  // The header keeps the buttons in its state: register them again only when they change, with a
  // handler that always calls the latest run.
  const runAgainRef = useRef(runAgain);
  runAgainRef.current = runAgain;
  useEffect(() => {
    registerActionButtons?.([
      {
        label: isRunning ? i18n.RUNNING : i18n.RUN_AGAIN,
        icon: 'play',
        type: ActionButtonType.PRIMARY,
        disabled: isRunning || isChangedRule,
        // A changed rule from the chat is not in the card: the agent runs the tests on it.
        ...(isChangedRule ? { disabledReason: i18n.RUN_AGAIN_CHANGED_RULE } : {}),
        handler: () => runAgainRef.current(),
      },
    ]);
  }, [isChangedRule, isRunning, registerActionButtons]);

  const getHref = useCallback(
    (testId?: string) =>
      application.getUrlForApp(APP_UI_ID, { path: getRuleTestPath(ruleObjectId, testId) }),
    [application, ruleObjectId]
  );
  const onLinkClick = useCallback(
    (event: React.MouseEvent, testId?: string) => {
      event.preventDefault();
      application.navigateToApp(APP_UI_ID, { path: getRuleTestPath(ruleObjectId, testId) });
    },
    [application, ruleObjectId]
  );

  const shownRows = results.map((row) => {
    const state = row.test_id ? rowStates?.[row.test_id] : undefined;
    return { row: typeof state === 'object' ? state : row, state };
  });
  const done = shownRows.filter(({ state }) => typeof state === 'object').length;
  const passed = shownRows.filter(({ row }) => row.status === 'passed').length;

  return (
    <EuiPanel
      hasShadow={false}
      hasBorder={false}
      paddingSize="s"
      data-test-subj="securityRuleTestsAttachment"
    >
      <EuiFlexGroup gutterSize="s" alignItems="center" wrap responsive={false}>
        <EuiFlexItem grow={false}>
          <EuiText size="s">
            <strong>
              {isRunning
                ? i18n.RUN_PROGRESS(done, results.length)
                : results.length
                ? i18n.SUMMARY(passed, results.length)
                : i18n.NO_TESTS}
            </strong>
          </EuiText>
        </EuiFlexItem>
        {isChangedRule && (
          <EuiFlexItem grow={false}>
            <EuiBadge color="warning" title={i18n.CHANGED_RULE_HELP}>
              {i18n.CHANGED_RULE}
            </EuiBadge>
          </EuiFlexItem>
        )}
        {proposedException && (
          <EuiFlexItem grow={false}>
            <EuiBadge
              color="accent"
              iconType="filterExclude"
              title={i18n.PROPOSED_EXCEPTION_HELP(proposedException)}
              data-test-subj="securityRuleTestsAttachmentProposedException"
            >
              {i18n.WITH_PROPOSED_EXCEPTION}
            </EuiBadge>
          </EuiFlexItem>
        )}
      </EuiFlexGroup>
      <EuiText size="xs" color="subdued">
        {ruleName}
      </EuiText>
      {isRunning && (
        <>
          <EuiSpacer size="s" />
          <EuiProgress value={done} max={results.length} size="xs" color="primary" />
        </>
      )}
      {error && (
        <>
          <EuiSpacer size="s" />
          <EuiCallOut announceOnMount color="danger" iconType="error" size="s" title={error} />
        </>
      )}
      <EuiSpacer size="m" />
      <ul css={listCss} data-test-subj="securityRuleTestsAttachmentResults">
        {shownRows.map(({ row, state }) => {
          const { test_id: testId, test_name: testName, expected, status, reason, why } = row;
          return (
            <li key={testId ?? testName} data-test-subj="securityRuleTestsAttachmentResult">
              <EuiFlexGroup gutterSize="s" alignItems="flexStart" responsive={false}>
                <EuiFlexItem grow={false} css={{ minWidth: 72 }}>
                  {state === 'running' ? (
                    <EuiFlexGroup gutterSize="xs" alignItems="center" responsive={false}>
                      <EuiFlexItem grow={false}>
                        <EuiLoadingSpinner size="s" />
                      </EuiFlexItem>
                      <EuiFlexItem grow={false}>
                        <EuiText size="s">{testsI18n.STATUS_RUNNING}</EuiText>
                      </EuiFlexItem>
                    </EuiFlexGroup>
                  ) : state === 'waiting' ? (
                    <EuiHealth color="subdued">{testsI18n.STATUS_WAITING}</EuiHealth>
                  ) : (
                    <EuiHealth color={STATUS_COLOR[status]}>{STATUS_LABEL[status]}</EuiHealth>
                  )}
                </EuiFlexItem>
                <EuiFlexItem>
                  <EuiFlexGroup gutterSize="s" alignItems="center" wrap responsive={false}>
                    <EuiFlexItem grow={false}>
                      <EuiText size="s">
                        {testId ? (
                          <EuiLink
                            href={getHref(testId)}
                            onClick={(event: React.MouseEvent) => onLinkClick(event, testId)}
                          >
                            {testName}
                          </EuiLink>
                        ) : (
                          testName
                        )}
                      </EuiText>
                    </EuiFlexItem>
                    <EuiFlexItem grow={false}>
                      <ExpectedBadge expected={expected} />
                    </EuiFlexItem>
                  </EuiFlexGroup>
                  {typeof state !== 'string' && (
                    <EuiText size="xs" color="subdued">
                      {reason}
                    </EuiText>
                  )}
                  {typeof state !== 'string' && status !== 'passed' && why?.length ? (
                    <EuiText size="xs">
                      <ul>
                        {why.map((sentence, index) => (
                          <li key={index}>{sentence}</li>
                        ))}
                      </ul>
                    </EuiText>
                  ) : null}
                </EuiFlexItem>
              </EuiFlexGroup>
              <EuiSpacer size="s" />
            </li>
          );
        })}
      </ul>
      <EuiText size="xs">
        <EuiLink href={getHref()} onClick={(event: React.MouseEvent) => onLinkClick(event)}>
          {i18n.OPEN_TESTS_TAB}
        </EuiLink>
      </EuiText>
    </EuiPanel>
  );
};
