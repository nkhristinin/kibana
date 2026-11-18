/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type {
  RuleTestExceptionMatch,
  RuleTestResult,
} from '../../../../../common/api/detection_engine/rule_tests';
import { formatPositions } from '../../../../../common/detection_engine/rule_tests/utils';
import * as i18n from './translations';

/** The most "Why" sentences of one test in a tool result, a card and a proposal. */
export const MAX_WHY_SENTENCES = 10;

/** "The rule exception "X" (user.name is a.kowalski) removes event 1." */
export const describeExceptionMatch = ({
  list_type: listType,
  list_name: listName,
  item_name: name,
  conditions,
  positions,
}: RuleTestExceptionMatch): string => {
  const positionsText = formatPositions(positions);
  if (listType === 'detection') {
    return i18n.AGENT_EXCEPTION_MATCH_SHARED(
      name,
      listName,
      conditions,
      positionsText,
      positions.length
    );
  }
  if (listType === 'endpoint') {
    return i18n.AGENT_EXCEPTION_MATCH_ENDPOINT(name, conditions, positionsText, positions.length);
  }
  return i18n.AGENT_EXCEPTION_MATCH_RULE_DEFAULT(name, conditions, positionsText, positions.length);
};

/** The "Why" of a result: the exceptions that remove events first, then the explanation. */
export const getWhy = (result: RuleTestResult): string[] =>
  [
    ...(result.exception_matches ?? []).map(describeExceptionMatch),
    ...(result.explanation ?? []),
  ].slice(0, MAX_WHY_SENTENCES);
