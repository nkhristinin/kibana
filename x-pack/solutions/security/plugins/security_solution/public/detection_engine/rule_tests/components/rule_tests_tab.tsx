/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { useLocation } from 'react-router-dom';
import { css } from '@emotion/react';
import type { EuiBasicTableColumn } from '@elastic/eui';
import {
  EuiBasicTable,
  EuiButton,
  EuiButtonEmpty,
  EuiConfirmModal,
  EuiEmptyPrompt,
  EuiFieldSearch,
  EuiFilterButton,
  EuiFilterGroup,
  EuiFlexGroup,
  EuiFlexItem,
  EuiIcon,
  EuiLink,
  EuiPanel,
  EuiSkeletonText,
  EuiSpacer,
  EuiText,
  useGeneratedHtmlId,
} from '@elastic/eui';
import type { RuleResponse } from '../../../../common/api/detection_engine/model/rule_schema';
import type { RuleTest, RuleTestSummary } from '../../../../common/api/detection_engine/rule_tests';
import {
  canRuleAlertsGiveSourceEvents,
  isRuleTypeSupportedByTests,
} from '../../../../common/detection_engine/rule_tests/utils';
import { useUserPrivileges } from '../../../common/components/user_privileges';
import { FormattedRelativePreferenceDate } from '../../../common/components/formatted_date';
import { useAppToasts } from '../../../common/hooks/use_app_toasts';
import { useDeleteRuleTestMutation, useFindRuleTestsQuery } from '../api/use_rule_tests';
import { fetchRuleTest } from '../api/api';
import { useRunRuleTests } from '../hooks/use_run_rule_tests';
import { useAskAiAboutRuleTests } from '../hooks/use_ask_ai_about_rule_tests';
import { RuleTestDetails } from './rule_test_details';
import * as i18n from '../translations';
import { ExpectedBadge, getTestStatusFilter, RuleTestStatus } from './rule_test_status';
import { getRuleTypeChange, RuleTypeChangedCallout } from './rule_test_review';
import type { RuleTestStatusFilter } from './rule_test_status';
import type { RuleTestChildPanel } from './rule_test_flyout';
import { RuleTestFlyout } from './rule_test_flyout';
import type { SplitActionMenuItem } from './split_action_button';
import { SplitActionButton } from './split_action_button';

// The prompt sits in the middle of the free space of the tab, not at its top.
const centeredStateCss = css`
  min-height: 60vh;
`;

const CenteredState = ({ children }: PropsWithChildren) => (
  <EuiFlexGroup justifyContent="center" alignItems="center" css={centeredStateCss}>
    <EuiFlexItem grow={false}>{children}</EuiFlexItem>
  </EuiFlexGroup>
);

interface RuleTestsTabProps {
  rule: RuleResponse | null;
  /** True when the rule is not saved in this space (for example, a deleted rule). */
  isReadOnly: boolean;
  /** Each row shows the events and the "Why" of its test, for example in the AI agent chat. */
  showDetails?: boolean;
  /** No "Ask AI" buttons, for example in the AI agent chat itself. */
  hideAskAi?: boolean;
}

type FlyoutState =
  | { mode: 'closed' }
  | { mode: 'create'; initialChild?: RuleTestChildPanel }
  | { mode: 'edit'; test: RuleTest; initialTab?: 'test' | 'result' };

const SOURCE_LABEL: Readonly<Record<RuleTestSummary['source']['type'], string>> = {
  manual: i18n.SOURCE_MANUAL,
  paste: i18n.SOURCE_PASTE,
  alert: i18n.SOURCE_ALERT,
  agent: i18n.SOURCE_AGENT,
};

const STATUS_FILTERS: ReadonlyArray<{ id: RuleTestStatusFilter; label: string }> = [
  { id: 'failed', label: i18n.FILTER_FAILED },
  { id: 'not_run', label: i18n.FILTER_NOT_RUN },
  { id: 'passed', label: i18n.FILTER_PASSED },
];

export const RuleTestsTab = ({
  rule,
  isReadOnly,
  showDetails = false,
  hideAskAi = false,
}: RuleTestsTabProps) => {
  const canEditRules = useUserPrivileges().rulesPrivileges.rules.edit && !isReadOnly;
  const askAiHook = useAskAiAboutRuleTests(rule);
  const isAskAiAvailable = askAiHook.isAvailable && !hideAskAi;
  const { askAi } = askAiHook;
  const ruleId = rule?.rule_id;
  const { data: tests, isLoading, isError, refetch } = useFindRuleTestsQuery(ruleId);
  const { runTests, runningIds, startedIds, getLatestResult } = useRunRuleTests(ruleId);
  const { mutateAsync: deleteTest, isLoading: isDeleting } = useDeleteRuleTestMutation();
  const { addError, addSuccess } = useAppToasts();
  const [search, setSearch] = useState('');
  const [statusFilters, setStatusFilters] = useState<ReadonlySet<RuleTestStatusFilter>>(new Set());
  const [flyout, setFlyout] = useState<FlyoutState>({ mode: 'closed' });
  const [testToDelete, setTestToDelete] = useState<RuleTestSummary | null>(null);
  const deleteModalTitleId = useGeneratedHtmlId();
  const revision = rule?.revision ?? 0;
  const ruleObjectId = rule?.id ?? '';
  const ruleRef = useMemo(() => ({ id: ruleObjectId, revision }), [ruleObjectId, revision]);

  const statusCounts = useMemo(() => {
    const counts: Record<RuleTestStatusFilter, number> = { failed: 0, not_run: 0, passed: 0 };
    (tests ?? []).forEach((test) => {
      counts[getTestStatusFilter(getLatestResult(test.id, test.last_result), ruleRef)]++;
    });
    return counts;
  }, [getLatestResult, ruleRef, tests]);

  // The first result that ran on another rule type: its tests need review.
  const ruleType = rule?.type;
  const typeChange = useMemo(
    () =>
      ruleType
        ? (tests ?? [])
            .map((test) => getRuleTypeChange(getLatestResult(test.id, test.last_result), ruleType))
            .find((change) => change != null) ?? null
        : null,
    [getLatestResult, ruleType, tests]
  );

  const shownTests = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (tests ?? []).filter(
      (test) =>
        (!query || `${test.name} ${test.description ?? ''}`.toLowerCase().includes(query)) &&
        (statusFilters.size === 0 ||
          statusFilters.has(
            getTestStatusFilter(getLatestResult(test.id, test.last_result), ruleRef)
          ))
    );
  }, [getLatestResult, ruleRef, search, statusFilters, tests]);

  const toggleStatusFilter = (filter: RuleTestStatusFilter) =>
    setStatusFilters((current) => {
      const next = new Set(current);
      if (next.has(filter)) {
        next.delete(filter);
      } else {
        next.add(filter);
      }
      return next;
    });

  const onSaved = useCallback(
    (test: RuleTest) => {
      setFlyout({ mode: 'closed' });
      addSuccess(i18n.SAVED);
      runTests([test.id], { showSummary: false });
    },
    [addSuccess, runTests]
  );

  /** The list has no events. The flyout gets the full test. */
  const openTest = useCallback(
    async (summary: Pick<RuleTestSummary, 'id'>, initialTab?: 'test' | 'result') => {
      try {
        const test = await fetchRuleTest(summary.id);
        setFlyout({ mode: 'edit', test, initialTab });
      } catch (error) {
        addError(error, { title: i18n.LOAD_TEST_ERROR });
      }
    },
    [addError]
  );

  // A link to one test (`?test=<id>`), for example from the rule edit page, opens its flyout.
  const { search: urlSearch } = useLocation();
  const linkedTestId = useMemo(() => new URLSearchParams(urlSearch).get('test'), [urlSearch]);
  const openedLinkedTestRef = useRef<string | null>(null);
  useEffect(() => {
    if (linkedTestId && openedLinkedTestRef.current !== linkedTestId && rule) {
      openedLinkedTestRef.current = linkedTestId;
      openTest({ id: linkedTestId }, 'result');
    }
  }, [linkedTestId, openTest, rule]);

  const onConfirmDelete = useCallback(async () => {
    if (!testToDelete) {
      return;
    }
    try {
      await deleteTest(testToDelete.id);
    } catch (error) {
      addError(error, { title: i18n.DELETE_ERROR });
    } finally {
      setTestToDelete(null);
    }
  }, [addError, deleteTest, testToDelete]);

  const columns = useMemo<Array<EuiBasicTableColumn<RuleTestSummary>>>(
    () => [
      {
        name: i18n.COLUMN_RESULT,
        minWidth: '9em',
        // The time of the last run is in this cell, not in its own column: the table must fit in
        // the canvas of the AI chat and at 800 px, where the sticky actions column covers the end.
        render: (test: RuleTestSummary) => {
          const result = getLatestResult(test.id, test.last_result);
          return (
            <div>
              <RuleTestStatus
                result={result}
                rule={ruleRef}
                isRunning={startedIds.has(test.id)}
                isWaiting={runningIds.has(test.id)}
              />
              {result && ruleType && getRuleTypeChange(result, ruleType) && (
                <EuiText size="xs" color="warning" data-test-subj="ruleTestNeedsReview">
                  {i18n.NEEDS_REVIEW}
                </EuiText>
              )}
              {result && (
                <EuiText size="xs" color="subdued" data-test-subj="ruleTestLastRun">
                  <FormattedRelativePreferenceDate value={result.executed_at} />
                  {result.executed_by ? ` ${i18n.RUN_BY(result.executed_by)}` : null}
                </EuiText>
              )}
            </div>
          );
        },
      },
      {
        name: i18n.COLUMN_TEST,
        // The test name and description take the free space, and never less than 240 px.
        minWidth: '240px',
        // A failed test opens on its result: the reason is the first thing to read.
        render: (test: RuleTestSummary) => (
          <div>
            <EuiLink
              onClick={() =>
                openTest(
                  test,
                  getTestStatusFilter(getLatestResult(test.id, test.last_result), ruleRef) ===
                    'failed'
                    ? 'result'
                    : undefined
                )
              }
              data-test-subj="ruleTestName"
            >
              {test.name}
            </EuiLink>
            {test.description && (
              <EuiText size="xs" color="subdued">
                {test.description}
              </EuiText>
            )}
          </div>
        ),
      },
      {
        name: i18n.COLUMN_EXPECTED,
        minWidth: '9em',
        render: (test: RuleTestSummary) => <ExpectedBadge expected={test.expected} />,
      },
      {
        name: i18n.COLUMN_EVENTS,
        // The source label ("Written by AI") wraps in a narrow table.
        minWidth: '6em',
        maxWidth: '10em',
        render: (test: RuleTestSummary) => (
          <div>
            <EuiText size="s">
              {test.indicators_count
                ? i18n.EVENTS_AND_INDICATORS_COUNT(test.events_count, test.indicators_count)
                : i18n.EVENTS_COUNT(test.events_count)}
            </EuiText>
            <EuiText size="xs" color="subdued">
              {test.source.type === 'agent' && (
                <>
                  <EuiIcon type="sparkles" size="s" aria-hidden={true} />{' '}
                </>
              )}
              {SOURCE_LABEL[test.source.type]}
            </EuiText>
          </div>
        ),
      },
      {
        name: i18n.COLUMN_ACTIONS,
        sticky: true,
        actions: [
          {
            name: i18n.RUN_TEST,
            description: i18n.RUN_TEST,
            icon: 'play',
            type: 'icon',
            isPrimary: true,
            enabled: (test: RuleTestSummary) => !runningIds.has(test.id),
            onClick: (test: RuleTestSummary) => runTests([test.id], { showSummary: false }),
            'data-test-subj': 'ruleTestRunButton',
          },
          {
            name: canEditRules ? i18n.EDIT_TEST : i18n.VIEW_TEST,
            description: canEditRules ? i18n.EDIT_TEST : i18n.VIEW_TEST,
            icon: canEditRules ? 'pencil' : 'eye',
            type: 'icon',
            isPrimary: true,
            onClick: (test: RuleTestSummary) => openTest(test),
          },
          {
            name: i18n.ASK_AI_WHY_IT_FAILS,
            description: i18n.ASK_AI_WHY_IT_FAILS,
            icon: 'sparkles',
            type: 'icon',
            available: (test: RuleTestSummary) =>
              isAskAiAvailable && getLatestResult(test.id, test.last_result)?.status === 'failed',
            onClick: (test: RuleTestSummary) => askAi(i18n.ASK_AI_WHY_FAILS_QUESTION(test.name)),
            'data-test-subj': 'ruleTestAskAiButton',
          },
          {
            name: i18n.VIEW_RESULT,
            description: i18n.VIEW_RESULT,
            icon: 'inspect',
            type: 'icon',
            available: (test: RuleTestSummary) =>
              getLatestResult(test.id, test.last_result) != null,
            onClick: (test: RuleTestSummary) => openTest(test, 'result'),
          },
          {
            name: i18n.DELETE_TEST,
            description: i18n.DELETE_TEST,
            icon: 'trash',
            type: 'icon',
            color: 'danger',
            available: () => canEditRules,
            onClick: (test: RuleTestSummary) => setTestToDelete(test),
            'data-test-subj': 'ruleTestDeleteButton',
          },
        ],
      },
    ],
    [
      askAi,
      canEditRules,
      getLatestResult,
      isAskAiAvailable,
      openTest,
      ruleRef,
      ruleType,
      runTests,
      runningIds,
      startedIds,
    ]
  );

  if (!rule || isLoading) {
    return (
      <EuiPanel hasBorder={false} hasShadow={false}>
        <EuiSkeletonText lines={4} />
      </EuiPanel>
    );
  }

  if (!isRuleTypeSupportedByTests(rule.type)) {
    return (
      <CenteredState>
        <EuiEmptyPrompt
          color="subdued"
          iconType="flask"
          title={<h3>{i18n.NOT_SUPPORTED_TITLE}</h3>}
          body={<p>{i18n.NOT_SUPPORTED_BODY}</p>}
          data-test-subj="ruleTestsNotSupported"
        />
      </CenteredState>
    );
  }

  if (isError) {
    return (
      <CenteredState>
        <EuiEmptyPrompt
          color="danger"
          iconType="error"
          title={<h3>{i18n.LOAD_ERROR_TITLE}</h3>}
          actions={
            <EuiButton color="danger" iconType="refresh" onClick={() => refetch()}>
              {i18n.TRY_AGAIN}
            </EuiButton>
          }
        />
      </CenteredState>
    );
  }

  const allTests = tests ?? [];
  const canUseAlerts = canRuleAlertsGiveSourceEvents(rule);
  const askAiItem = (
    label: string,
    question: string,
    dataTestSubj: string
  ): SplitActionMenuItem => ({
    id: 'ai',
    label,
    icon: 'sparkles',
    hasSeparator: true,
    onClick: () => askAi(question),
    'data-test-subj': dataTestSubj,
  });
  const writeWithAiItem =
    allTests.length === 0
      ? askAiItem(
          i18n.WRITE_TESTS_WITH_AI,
          i18n.ASK_AI_WRITE_TESTS_QUESTION,
          'ruleTestsWriteWithAi'
        )
      : askAiItem(
          i18n.WRITE_MORE_TESTS_WITH_AI,
          i18n.ASK_AI_WRITE_MORE_TESTS_QUESTION,
          'ruleTestsWriteMoreWithAi'
        );
  // "Create test" is the main action. The menu has the other ways to start a test.
  const createTestButton = (
    <SplitActionButton
      fill
      label={i18n.CREATE_TEST}
      iconType="plusCircle"
      onClick={() => setFlyout({ mode: 'create' })}
      menuLabel={i18n.MORE_WAYS_TO_CREATE_TEST}
      items={[
        {
          id: 'alert',
          label: i18n.START_FROM_ALERT,
          icon: 'bell',
          disabled: !canUseAlerts,
          toolTipContent: canUseAlerts ? undefined : i18n.ALERT_EVENTS_NOT_AVAILABLE,
          onClick: () => setFlyout({ mode: 'create', initialChild: { type: 'alert' } }),
          'data-test-subj': 'ruleTestsStartFromAlert',
        },
        {
          id: 'paste',
          label: i18n.CREATE_FROM_JSON,
          icon: 'copy',
          onClick: () =>
            setFlyout({ mode: 'create', initialChild: { type: 'paste', kind: 'event' } }),
          'data-test-subj': 'ruleTestsCreateFromJson',
        },
        ...(isAskAiAvailable ? [writeWithAiItem] : []),
      ]}
      data-test-subj="ruleTestsCreateButton"
    />
  );
  // With details, every row shows the events and the "Why" of its test under it.
  const expandedRows = showDetails
    ? Object.fromEntries(
        shownTests.map((test) => [
          test.id,
          <RuleTestDetails
            rule={rule}
            testId={test.id}
            result={getLatestResult(test.id, test.last_result)}
          />,
        ])
      )
    : undefined;
  const flyoutElement =
    flyout.mode !== 'closed' ? (
      <RuleTestFlyout
        rule={rule}
        test={flyout.mode === 'edit' ? flyout.test : undefined}
        initialTab={flyout.mode === 'edit' ? flyout.initialTab : undefined}
        initialChild={flyout.mode === 'create' ? flyout.initialChild : undefined}
        isReadOnly={!canEditRules}
        hideAskAi={hideAskAi}
        onClose={() => setFlyout({ mode: 'closed' })}
        onSaved={onSaved}
      />
    ) : null;

  if (allTests.length === 0) {
    return (
      <>
        <CenteredState>
          <EuiEmptyPrompt
            color="subdued"
            iconType="flask"
            title={<h3>{i18n.EMPTY_TITLE}</h3>}
            body={
              <>
                <p>{i18n.EMPTY_BODY_1}</p>
                <p>{i18n.EMPTY_BODY_2}</p>
              </>
            }
            actions={canEditRules ? createTestButton : undefined}
            data-test-subj="ruleTestsEmpty"
          />
        </CenteredState>
        {flyoutElement}
      </>
    );
  }

  return (
    <EuiPanel hasBorder={false} hasShadow={false} data-test-subj="ruleTestsTab">
      <EuiText size="s">
        <p>{i18n.TAB_ABOUT}</p>
      </EuiText>
      {typeChange && (
        <>
          <EuiSpacer size="m" />
          <RuleTypeChangedCallout change={typeChange} />
        </>
      )}
      <EuiSpacer size="l" />
      <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false} wrap>
        {/* On a narrow screen, the buttons go to the next line before the search box shrinks. */}
        <EuiFlexItem css={{ minWidth: 240 }}>
          <EuiFieldSearch
            fullWidth
            isClearable
            placeholder={i18n.SEARCH_PLACEHOLDER}
            aria-label={i18n.SEARCH_LABEL}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </EuiFlexItem>
        <EuiFlexItem grow={false}>
          <EuiFilterGroup aria-label={i18n.FILTER_LABEL}>
            {STATUS_FILTERS.map(({ id, label }) => (
              <EuiFilterButton
                key={id}
                isToggle
                isSelected={statusFilters.has(id)}
                hasActiveFilters={statusFilters.has(id)}
                numFilters={statusCounts[id]}
                onClick={() => toggleStatusFilter(id)}
                data-test-subj={`ruleTestsFilter-${id}`}
              >
                {label}
              </EuiFilterButton>
            ))}
          </EuiFilterGroup>
        </EuiFlexItem>
        <EuiFlexItem grow={false}>
          <EuiButton
            iconType="play"
            isDisabled={runningIds.size > 0}
            isLoading={runningIds.size > 0}
            onClick={() =>
              runTests(
                allTests.map(({ id }) => id),
                { showSummary: true }
              )
            }
            data-test-subj="ruleTestsRunAllButton"
          >
            {i18n.RUN_ALL_TESTS}
          </EuiButton>
        </EuiFlexItem>
        {canEditRules && <EuiFlexItem grow={false}>{createTestButton}</EuiFlexItem>}
        {!canEditRules && isAskAiAvailable && (
          <EuiFlexItem grow={false}>
            <EuiButtonEmpty
              iconType="sparkles"
              onClick={() => askAi(i18n.ASK_AI_WRITE_MORE_TESTS_QUESTION)}
              data-test-subj="ruleTestsWriteMoreWithAi"
            >
              {i18n.WRITE_MORE_TESTS_WITH_AI}
            </EuiButtonEmpty>
          </EuiFlexItem>
        )}
      </EuiFlexGroup>
      <EuiSpacer size="m" />
      <EuiText size="xs">{i18n.SHOWING_TESTS(shownTests.length, allTests.length)}</EuiText>
      <EuiSpacer size="s" />
      <EuiBasicTable<RuleTestSummary>
        tableCaption={i18n.TABLE_CAPTION}
        items={shownTests}
        itemId="id"
        columns={columns}
        itemIdToExpandedRowMap={showDetails ? expandedRows : undefined}
        // Columns size to their content and the Test column takes the free space, as in the rules
        // table. A narrow window scrolls the table, not the page.
        tableLayout="auto"
        scrollableInline
        responsiveBreakpoint={false}
        noItemsMessage={i18n.NO_MATCHING_TESTS}
        data-test-subj="ruleTestsTable"
      />
      {flyoutElement}
      {testToDelete && (
        <EuiConfirmModal
          title={i18n.DELETE_CONFIRM_TITLE}
          aria-labelledby={deleteModalTitleId}
          titleProps={{ id: deleteModalTitleId }}
          onCancel={() => setTestToDelete(null)}
          onConfirm={onConfirmDelete}
          cancelButtonText={i18n.CANCEL}
          confirmButtonText={i18n.DELETE}
          buttonColor="danger"
          isLoading={isDeleting}
          defaultFocusedButton="confirm"
        >
          <p>{i18n.DELETE_CONFIRM_BODY}</p>
        </EuiConfirmModal>
      )}
    </EuiPanel>
  );
};
