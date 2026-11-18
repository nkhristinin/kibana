/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useMemo } from 'react';
import { css } from '@emotion/react';
import { EuiDescriptionList, EuiSkeletonText, EuiSpacer, EuiText, EuiTitle } from '@elastic/eui';
import { useQuery } from '@kbn/react-query';
import type { RuleResponse } from '../../../../common/api/detection_engine/model/rule_schema';
import type { RuleTestResult } from '../../../../common/api/detection_engine/rule_tests';
import { RULE_TESTS_URL } from '../../../../common/api/detection_engine/rule_tests';
import { getRuleTestFields } from '../../../../common/detection_engine/rule_tests/utils';
import { fetchRuleTest } from '../api/api';
import { flattenDocument, formatValue } from '../utils/events';
import { getExceptionMatchText } from '../utils/short_why';
import * as i18n from '../translations';

/** The most events and fields that one row shows. */
const MAX_SHOWN_EVENTS = 3;
const MAX_SHOWN_FIELDS = 8;
const MAX_VALUE_LENGTH = 120;

const fieldNameCss = css`
  white-space: nowrap;
`;

const shorten = (value: string) =>
  value.length > MAX_VALUE_LENGTH ? `${value.slice(0, MAX_VALUE_LENGTH)}…` : value;

/**
 * The details of a test in a list: its events (the fields that the rule uses first) and the
 * "Why" of its last result. It reads the test when it shows.
 */
export const RuleTestDetails = ({
  rule,
  testId,
  result,
}: {
  rule: RuleResponse;
  testId: string;
  result: RuleTestResult | null;
}) => {
  // Under the key of the list of tests: a save of a test refreshes the details too.
  const { data: test, isLoading } = useQuery(
    ['GET', RULE_TESTS_URL, 'details', testId],
    () => fetchRuleTest(testId),
    { refetchOnWindowFocus: false }
  );
  const ruleFields = useMemo(() => getRuleTestFields(rule), [rule]);
  const why = useMemo(
    () =>
      result && result.status !== 'passed'
        ? [
            ...(result.exception_matches ?? []).map(getExceptionMatchText),
            ...(result.explanation ?? []),
          ]
        : [],
    [result]
  );

  if (isLoading || !test) {
    return <EuiSkeletonText lines={2} size="s" />;
  }
  return (
    <div data-test-subj="ruleTestDetails">
      {test.events.slice(0, MAX_SHOWN_EVENTS).map((event, position) => {
        const fields = flattenDocument(event._source);
        const ordered = [
          ...fields.filter(({ field }) => ruleFields.includes(field)),
          ...fields.filter(({ field }) => !ruleFields.includes(field) && field !== '@timestamp'),
        ].slice(0, MAX_SHOWN_FIELDS);
        return (
          <div key={position}>
            <EuiText size="xs" color="subdued">
              {i18n.DETAILS_EVENT(position + 1)}
            </EuiText>
            <EuiDescriptionList
              type="inline"
              compressed
              listItems={ordered.map(({ field, value }) => ({
                title: <span css={fieldNameCss}>{field}</span>,
                description: shorten(formatValue(value)),
              }))}
            />
            <EuiSpacer size="xs" />
          </div>
        );
      })}
      {test.events.length > MAX_SHOWN_EVENTS && (
        <EuiText size="xs" color="subdued">
          {i18n.DETAILS_MORE_EVENTS(test.events.length - MAX_SHOWN_EVENTS)}
        </EuiText>
      )}
      {why.length > 0 && (
        <>
          <EuiSpacer size="s" />
          <EuiTitle size="xxxs">
            <h4>{i18n.DETAILS_WHY}</h4>
          </EuiTitle>
          <EuiText size="xs">
            <ul>
              {why.map((sentence, position) => (
                <li key={position}>{sentence}</li>
              ))}
            </ul>
          </EuiText>
        </>
      )}
    </div>
  );
};
