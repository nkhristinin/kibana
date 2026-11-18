/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type {
  RuleTestExceptionMatch,
  RuleTestResult,
} from '../../../../common/api/detection_engine/rule_tests';
import { formatPositions } from '../../../../common/detection_engine/rule_tests/utils';
import * as i18n from '../translations';

/** "The rule exception "X" (user.name is a.kowalski) removes event 1." */
export const getExceptionMatchText = ({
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

/**
 * One sentence that explains a result, for short lists: the rule exception that removes events,
 * or else the last sentence of "Why" (the last sentences name causes: suppression, a fix).
 */
export const getShortWhy = (result: RuleTestResult): string | undefined => {
  const [exceptionMatch] = result.exception_matches ?? [];
  if (exceptionMatch) {
    return getExceptionMatchText(exceptionMatch);
  }
  const explanation = result.explanation ?? [];
  return explanation.length > 1 ? explanation[explanation.length - 1] : explanation[0];
};
