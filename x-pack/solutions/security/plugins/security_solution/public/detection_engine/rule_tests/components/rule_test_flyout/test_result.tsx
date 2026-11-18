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
  EuiButton,
  EuiButtonEmpty,
  EuiCopy,
  EuiEmptyPrompt,
  EuiFlexGroup,
  EuiFlexItem,
  EuiLink,
  EuiLoadingSpinner,
  EuiPanel,
  EuiSpacer,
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

/** With more checks, the "Why" section shows only the badges of events that need attention. */
const MAX_CHECK_BADGES = 10;

/** Readable names for the alert fields that the server adds to the result. */
const ALERT_COLUMN_NAMES: Readonly<Record<string, string>> = {
  'kibana.alert.threshold_result.count': i18n.COLUMN_THRESHOLD_COUNT,
};

const EventCheckBadge = ({ check }: { check: RuleTestEventCheck }) => {
  if (check.in_lookback === false && check.in_history_window) {
    return (
      <EuiBadge color="hollow" iconType="clock">
        {i18n.EVENT_CHECK(check.position, i18n.PHASE_HISTORY)}
      </EuiBadge>
    );
  }
  if (check.in_lookback === false) {
    return (
      <EuiBadge color="warning" iconType="clock">
        {i18n.EVENT_CHECK(check.position, i18n.CHECK_OUTSIDE_LOOKBACK)}
      </EuiBadge>
    );
  }
  if (check.matches_query === true) {
    return (
      <EuiBadge color="success" iconType="check">
        {i18n.EVENT_CHECK(check.position, i18n.CHECK_MATCHES)}
      </EuiBadge>
    );
  }
  if (check.matches_query === false) {
    return (
      <EuiBadge color="danger" iconType="cross">
        {i18n.EVENT_CHECK(check.position, i18n.CHECK_NOT_MATCHES)}
      </EuiBadge>
    );
  }
  return null;
};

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

interface TestResultProps {
  rule: RuleResponse;
  testName: string;
  result: RuleTestResult | null;
  /** False when the result comes from a run of changes that are not saved. */
  isStored: boolean;
  isRunning: boolean;
  onRun: () => void;
}

export const TestResult = ({
  rule,
  testName,
  result,
  isStored,
  isRunning,
  onRun,
}: TestResultProps) => {
  const alertColumns = useMemo<Array<EuiBasicTableColumn<RuleTestAlert>>>(() => {
    const alerts = result?.alerts ?? [];
    const fields = [...new Set(alerts.flatMap(({ fields: values }) => Object.keys(values ?? {})))];
    const hasSuppressed = alerts.some(({ suppressed_count: suppressed }) => suppressed != null);
    return [
      ...fields.map(
        (field): EuiBasicTableColumn<RuleTestAlert> => ({
          name: ALERT_COLUMN_NAMES[field] ?? field,
          truncateText: true,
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

  if (!result) {
    return (
      <EuiEmptyPrompt
        iconType="play"
        titleSize="xs"
        title={<h3>{i18n.RESULT_EMPTY_TITLE}</h3>}
        body={<p>{i18n.RESULT_EMPTY_BODY}</p>}
        actions={
          <EuiButton iconType="play" onClick={onRun}>
            {i18n.RUN_TEST}
          </EuiButton>
        }
      />
    );
  }

  const ResultCallout = RESULT_CALLOUT[result.status];
  const allChecks = (result.event_checks ?? []).filter(
    (check) => check.in_lookback === false || check.matches_query != null
  );
  // With many events, only the events that need attention get a badge. The sentences count the rest.
  const checks =
    allChecks.length > MAX_CHECK_BADGES
      ? allChecks.filter(
          (check) =>
            check.matches_query === false ||
            (check.in_lookback === false && check.in_history_window == null)
        )
      : allChecks;
  const exceptionMatches = result.exception_matches ?? [];
  // Only the indicators that the rule cannot use need a badge. The sentences name the others.
  const unusableIndicators = (result.indicator_checks ?? []).filter(
    ({ matches_query: matches }) => matches === false
  );
  return (
    <div data-test-subj="ruleTestResult">
      <ResultCallout
        announceOnMount
        title={STATUS_LABEL[result.status]}
        text={result.reason}
        data-test-subj={`ruleTestResult-${result.status}`}
      />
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
        exceptionMatches.length > 0) && (
        <>
          <EuiSpacer size="l" />
          <EuiTitle size="xs">
            <h4>{i18n.WHY_TITLE}</h4>
          </EuiTitle>
          <EuiSpacer size="s" />
          {checks.length > 0 && (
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

      {result.status !== 'error' && (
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
          {result.alerts.length > 0 ? (
            <EuiBasicTable<RuleTestAlert>
              tableCaption={i18n.RESULT_ALERTS_CAPTION}
              items={result.alerts}
              columns={alertColumns}
              data-test-subj="ruleTestResultAlerts"
            />
          ) : (
            <EuiPanel color="subdued" paddingSize="m" hasShadow={false}>
              <EuiText size="s" color="subdued" textAlign="center">
                {i18n.NO_ALERTS}
              </EuiText>
            </EuiPanel>
          )}
        </>
      )}
    </div>
  );
};
