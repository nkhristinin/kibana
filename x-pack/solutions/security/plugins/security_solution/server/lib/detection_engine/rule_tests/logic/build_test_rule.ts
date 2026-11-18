/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { omit } from 'lodash';
import type { Filter } from '@kbn/es-query';
import { getIndexPatternFromESQLQuery, replaceESQLQueryIndexPattern } from '@kbn/esql-utils';
import type { RuleResponse } from '../../../../../common/api/detection_engine/model/rule_schema';
import { RulePreviewRequestBody } from '../../../../../common/api/detection_engine/rule_preview';
import * as i18n from './translations';

export class RuleTestBuildError extends Error {}

const pointEsqlQueryAtIndex = (query: string, testIndex: string): string => {
  const sources = getIndexPatternFromESQLQuery(query)
    .split(',')
    .map((source) => source.trim())
    .filter(Boolean);
  if (sources.length === 0) {
    throw new RuleTestBuildError(i18n.ESQL_NO_FROM);
  }
  const testQuery = replaceESQLQueryIndexPattern(
    query,
    Object.fromEntries(sources.map((source) => [source, testIndex]))
  );
  if (getIndexPatternFromESQLQuery(testQuery) !== testIndex) {
    throw new RuleTestBuildError(i18n.ESQL_FROM_NOT_REPLACED);
  }
  return testQuery;
};

/**
 * Builds a rule preview body from the saved rule: the same query, filters, exceptions,
 * suppression and look-back, but the rule reads only the temporary indices of the test.
 * An indicator match rule reads its indicators from the indicator index of the test.
 */
export const buildTestPreviewBody = ({
  rule,
  testIndex,
  indicatorIndex,
  timeframeEnd,
  changedExceptions,
}: {
  rule: RuleResponse;
  testIndex: string;
  indicatorIndex: string | undefined;
  timeframeEnd: string;
  /**
   * With exception items that are not saved, the rule runs with no exception lists, and with
   * this negated filter of all items. ES|QL rules take no filters (see the runner).
   */
  changedExceptions?: { filter: Filter | undefined };
}): RulePreviewRequestBody => {
  // A data view has runtime fields and its own index pattern. The test reads only its own index.
  const ruleWithoutDataView = omit(rule, 'data_view_id');

  const source =
    rule.type === 'esql'
      ? { ...ruleWithoutDataView, query: pointEsqlQueryAtIndex(rule.query, testIndex) }
      : {
          ...ruleWithoutDataView,
          index: [testIndex],
          ...(rule.type === 'threat_match' && indicatorIndex
            ? { threat_index: [indicatorIndex] }
            : {}),
        };

  const exceptionFilters = changedExceptions?.filter ? [changedExceptions.filter] : [];
  const withChangedExceptions = changedExceptions
    ? {
        exceptions_list: [],
        ...(rule.type !== 'esql' && rule.type !== 'machine_learning'
          ? { filters: [...(rule.filters ?? []), ...exceptionFilters] }
          : {}),
        // The rule executor also applies exceptions to the indicators of an indicator match rule.
        ...(rule.type === 'threat_match'
          ? { threat_filters: [...(rule.threat_filters ?? []), ...exceptionFilters] }
          : {}),
      }
    : {};
  const parsed = RulePreviewRequestBody.safeParse({
    ...source,
    ...withChangedExceptions,
    // The preview does not run actions. Connectors of the rule are not needed.
    actions: [],
    response_actions: undefined,
    invocationCount: 1,
    timeframeEnd,
  });
  if (!parsed.success) {
    throw new RuleTestBuildError(
      i18n.RULE_NOT_RUNNABLE(parsed.error.issues.map((issue) => issue.message).join('; '))
    );
  }
  return parsed.data;
};
