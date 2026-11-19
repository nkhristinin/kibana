/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useMemo } from 'react';
import type { EuiBasicTableColumn } from '@elastic/eui';
import {
  EuiBadge,
  EuiBasicTable,
  EuiButtonEmpty,
  EuiCopy,
  EuiEmptyPrompt,
  EuiFlexGroup,
  EuiFlexItem,
  EuiLink,
  EuiLoadingSpinner,
  EuiSpacer,
  EuiStat,
  EuiText,
  EuiTitle,
} from '@elastic/eui';
import {
  KbnDangerCallout,
  KbnInfoCallout,
  KbnSuccessCallout,
  KbnWarningCallout,
} from '@kbn/ui-callout';
import type { RuleResponse } from '../../../../../common/api/detection_engine/model/rule_schema';
import type {
  RuleTestAlert,
  RuleTestEventCheck,
  RuleTestExceptionMatch,
  RuleTestExpected,
  RuleTestResult,
} from '../../../../../common/api/detection_engine/rule_tests';
import { SecurityPageName } from '../../../../../common/constants';
import { FormattedRelativePreferenceDate } from '../../../../common/components/formatted_date';
import { useSecuritySolutionLinkProps } from '../../../../common/components/links/link_props';
import { getRuleDetailsTabUrl } from '../../../../common/components/link_to/redirect_to_detection_engine';
import { RuleDetailTabs } from '../../../rule_details_ui/pages/rule_details/use_rule_details_tabs';
import { formatPositions } from '../../../../../common/detection_engine/rule_tests/utils';
import { buildResultText } from '../../utils/result_text';
import { STATUS_LABEL } from '../rule_test_status';
import * as i18n from '../../translations';

const RESULT_CALLOUT: Readonly<Record<RuleTestResult['status'], typeof KbnSuccessCallout>> = {
  passed: KbnSuccessCallout,
  failed: KbnDangerCallout,
  error: KbnWarningCallout,
};

/** Readable names for the alert fields that the server adds to the result. */
const ALERT_COLUMN_NAMES: Readonly<Record<string, string>> = {
  'kibana.alert.threshold_result.count': i18n.COLUMN_THRESHOLD_COUNT,
};

const needsAttention = (check: RuleTestEventCheck): boolean =>
  check.matches_query === false || (check.in_lookback === false && check.in_history_window == null);

const EventCheckBadge = ({ check }: { check: RuleTestEventCheck }) =>
  check.matches_query === false ? (
    <EuiBadge color="danger" iconType="cross">
      {i18n.EVENT_CHECK(check.position, i18n.CHECK_NOT_MATCHES)}
    </EuiBadge>
  ) : (
    <EuiBadge color="warning" iconType="clock">
      {i18n.EVENT_CHECK(check.position, i18n.CHECK_OUTSIDE_LOOKBACK)}
    </EuiBadge>
  );

const getExceptionMatchText = ({
  list_type: listType,
  list_name: listName,
  item_name: name,
  conditions,
  positions,
}: RuleTestExceptionMatch): string => {
  const positionsText = formatPositions(positions);
  if (listType === 'detection') {
    return i18n.EXCEPTION_MATCH_SHARED(name, listName, conditions, positionsText, positions.length);
  }
  if (listType === 'endpoint') {
    return i18n.EXCEPTION_MATCH_ENDPOINT(name, conditions, positionsText, positions.length);
  }
  return i18n.EXCEPTION_MATCH_RULE_DEFAULT(name, conditions, positionsText, positions.length);
};

/** The link opens a new browser tab, so that the changes of the test that are not saved stay. */
const ExceptionMatch = ({ ruleId, match }: { ruleId: string; match: RuleTestExceptionMatch }) => {
  const isEndpoint = match.list_type === 'endpoint';
  const { href } = useSecuritySolutionLinkProps({
    deepLinkId: SecurityPageName.rules,
    path: getRuleDetailsTabUrl(
      ruleId,
      isEndpoint ? RuleDetailTabs.endpointExceptions : RuleDetailTabs.exceptions
    ),
  });
  return (
    <li data-test-subj="ruleTestExceptionMatch">
      {getExceptionMatchText(match)}{' '}
      <EuiLink href={href} target="_blank">
        {isEndpoint ? i18n.OPEN_ENDPOINT_EXCEPTIONS : i18n.OPEN_RULE_EXCEPTIONS}
      </EuiLink>
    </li>
  );
};

const getExpectedText = ({ outcome, count }: RuleTestExpected): string => {
  if (outcome === 'no_alert') {
    return i18n.EXPECT_NO_ALERT;
  }
  return count != null ? i18n.EXPECT_EXACT(count) : i18n.EXPECT_ALERT;
};

/** What the test expects and what the rule created, side by side, in words. */
const ResultSummary = ({
  result,
  expected,
}: {
  result: RuleTestResult;
  expected: RuleTestExpected;
}) => (
  <EuiFlexGroup gutterSize="xl" responsive={false} wrap>
    <EuiFlexItem grow={false}>
      <EuiStat
        titleSize="xs"
        title={getExpectedText(expected)}
        description={i18n.RESULT_EXPECTED}
        data-test-subj="ruleTestResultExpected"
      />
    </EuiFlexItem>
    <EuiFlexItem grow={false}>
      <EuiStat
        titleSize="xs"
        title={i18n.CREATED_ALERTS(result.alerts_count)}
        titleColor={result.status === 'failed' ? 'danger' : 'default'}
        description={i18n.RESULT_CREATED}
        data-test-subj="ruleTestResultCreated"
      />
    </EuiFlexItem>
  </EuiFlexGroup>
);

interface TestResultProps {
  rule: RuleResponse;
  testName: string;
  result: RuleTestResult | null;
  /** The expected result that the run checked. */
  expected: RuleTestExpected;
  /** False when the result comes from a run of changes that are not saved. */
  isStored: boolean;
  isRunning: boolean;
}

export const TestResult = ({
  rule,
  testName,
  result,
  expected,
  isStored,
  isRunning,
}: TestResultProps) => {
  const alertColumns = useMemo<Array<EuiBasicTableColumn<RuleTestAlert>>>(() => {
    const alerts = result?.alerts ?? [];
    const fields = [...new Set(alerts.flatMap(({ fields: values }) => Object.keys(values ?? {})))];
    const hasSuppressed = alerts.some(({ suppressed_count: suppressed }) => suppressed != null);
    return [
      ...fields.map(
        (field): EuiBasicTableColumn<RuleTestAlert> => ({
          name: ALERT_COLUMN_NAMES[field] ?? field,
          truncateText: { lines: 2 },
          render: (alert: RuleTestAlert) => alert.fields?.[field] ?? '',
        })
      ),
      ...(fields.length === 0
        ? [
            {
              name: i18n.COLUMN_REASON,
              render: (alert: RuleTestAlert) => alert.reason ?? '',
            },
          ]
        : []),
      ...(hasSuppressed
        ? [
            {
              name: i18n.COLUMN_SUPPRESSED,
              width: '140px',
              render: (alert: RuleTestAlert) => alert.suppressed_count ?? 0,
            },
          ]
        : []),
    ];
  }, [result]);

  if (isRunning) {
    return (
      <EuiEmptyPrompt
        icon={<EuiLoadingSpinner size="xl" />}
        titleSize="xs"
        title={<h3>{i18n.RESULT_RUNNING_TITLE}</h3>}
        body={<p>{i18n.RESULT_RUNNING_BODY}</p>}
        data-test-subj="ruleTestResultRunning"
      />
    );
  }

  // No button here: "Run test" is in the footer, under this text.
  if (!result) {
    return (
      <EuiEmptyPrompt
        iconType="play"
        titleSize="xs"
        title={<h3>{i18n.RESULT_EMPTY_TITLE}</h3>}
        body={<p>{i18n.RESULT_EMPTY_BODY}</p>}
      />
    );
  }

  const ResultCallout = RESULT_CALLOUT[result.status];
  // Only the events that need attention get a badge: the sentences under the badges say the rest.
  const checks = (result.event_checks ?? []).filter(needsAttention);
  const exceptionMatches = result.exception_matches ?? [];
  // Only the indicators that the rule cannot use need a badge. The sentences name the others.
  const unusableIndicators = (result.indicator_checks ?? []).filter(
    ({ matches_query: matches }) => matches === false
  );
  return (
    <div data-test-subj="ruleTestResult">
      {result.status === 'error' ? (
        <ResultCallout
          announceOnMount
          title={STATUS_LABEL[result.status]}
          text={result.reason}
          data-test-subj={`ruleTestResult-${result.status}`}
        />
      ) : (
        // The summary says the same as the reason of the result, in two short values.
        <ResultCallout
          announceOnMount
          title={STATUS_LABEL[result.status]}
          data-test-subj={`ruleTestResult-${result.status}`}
        >
          <ResultSummary result={result} expected={expected} />
        </ResultCallout>
      )}
      <EuiSpacer size="s" />
      <EuiFlexGroup gutterSize="m" alignItems="center" responsive={false} wrap>
        <EuiFlexItem>
          <EuiText size="s" color="subdued">
            <FormattedRelativePreferenceDate value={result.executed_at} />
            {result.executed_by && ` · ${i18n.RUN_BY(result.executed_by)}`}
            {result.rule_revision != null &&
              ` · ${i18n.RESULT_RULE_REVISION(result.rule_revision)}`}
          </EuiText>
        </EuiFlexItem>
        <EuiFlexItem grow={false}>
          <EuiCopy textToCopy={buildResultText({ rule, testName, result })}>
            {(copy) => (
              <EuiButtonEmpty size="s" iconType="copy" onClick={copy}>
                {i18n.COPY_RESULT}
              </EuiButtonEmpty>
            )}
          </EuiCopy>
        </EuiFlexItem>
      </EuiFlexGroup>
      {!isStored && (
        <>
          <EuiSpacer size="s" />
          <KbnInfoCallout size="s" title={i18n.RESULT_NOT_STORED} />
        </>
      )}

      {result.errors.length > 0 && (
        <>
          <EuiSpacer size="m" />
          <KbnDangerCallout size="s" title={i18n.ERRORS_TITLE}>
            <ul>
              {result.errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          </KbnDangerCallout>
        </>
      )}
      {result.warnings.length > 0 && (
        <>
          <EuiSpacer size="m" />
          <KbnWarningCallout size="s" title={i18n.WARNINGS_TITLE}>
            <ul>
              {result.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </KbnWarningCallout>
        </>
      )}

      {((result.explanation?.length ?? 0) > 0 ||
        checks.length > 0 ||
        unusableIndicators.length > 0 ||
        exceptionMatches.length > 0) && (
        <>
          <EuiSpacer size="l" />
          <EuiTitle size="xs">
            <h4>{i18n.WHY_TITLE}</h4>
          </EuiTitle>
          <EuiSpacer size="s" />
          {(checks.length > 0 || unusableIndicators.length > 0) && (
            <>
              <EuiFlexGroup gutterSize="xs" wrap responsive={false}>
                {checks.map((check) => (
                  <EuiFlexItem grow={false} key={check.position}>
                    <EventCheckBadge check={check} />
                  </EuiFlexItem>
                ))}
                {unusableIndicators.map(({ position }) => (
                  <EuiFlexItem grow={false} key={`indicator-${position}`}>
                    <EuiBadge color="warning" iconType="cross">
                      {i18n.INDICATOR_CHECK(position, i18n.CHECK_NOT_MATCHES_THREAT_QUERY)}
                    </EuiBadge>
                  </EuiFlexItem>
                ))}
              </EuiFlexGroup>
              <EuiSpacer size="s" />
            </>
          )}
          <EuiText size="s" data-test-subj="ruleTestResultWhy">
            <ul>
              {(result.explanation ?? []).map((sentence, index) => (
                <li key={index}>{sentence}</li>
              ))}
              {exceptionMatches.map((match) => (
                <ExceptionMatch
                  key={`${match.list_id}-${match.item_id}`}
                  ruleId={rule.id}
                  match={match}
                />
              ))}
            </ul>
          </EuiText>
        </>
      )}

      {/* With no alert, the summary at the top already says "No alert". */}
      {result.status !== 'error' && result.alerts.length > 0 && (
        <>
          <EuiSpacer size="l" />
          <EuiTitle size="xs">
            <h4>{i18n.ALERTS_TITLE(result.alerts_count)}</h4>
          </EuiTitle>
          <EuiText size="s" color="subdued">
            {i18n.ALERTS_HELP}
            {result.alerts_count > result.alerts.length &&
              ` ${i18n.ALERTS_SHOWN(result.alerts.length)}`}
          </EuiText>
          <EuiSpacer size="s" />
          <EuiBasicTable<RuleTestAlert>
            tableCaption={i18n.RESULT_ALERTS_CAPTION}
            items={result.alerts}
            columns={alertColumns}
            data-test-subj="ruleTestResultAlerts"
          />
        </>
      )}
    </div>
  );
};
