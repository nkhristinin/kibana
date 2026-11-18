/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { RuleResponse } from '../../../../common/api/detection_engine/model/rule_schema';
import type { RuleTestResult } from '../../../../common/api/detection_engine/rule_tests';

/**
 * A plain text copy of a test result, for a pull request or a ticket. The format is
 * fixed and not translated, so that tools and reviewers can read it.
 */
export const buildResultText = ({
  rule,
  testName,
  result,
}: {
  rule: RuleResponse;
  testName: string;
  result: RuleTestResult;
}): string => {
  const lines = [
    `Rule test: ${testName}`,
    `Rule: ${rule.name} (rule_id ${rule.rule_id}, revision ${
      result.rule_revision ?? rule.revision
    })`,
    `Result: ${result.status.toUpperCase()}`,
    result.reason,
    `Run at ${result.executed_at}${result.executed_by ? ` by ${result.executed_by}` : ''}`,
  ];
  if (result.alerts.length) {
    lines.push(`Alerts (${result.alerts_count}):`);
    result.alerts.forEach((alert) => {
      const fields = Object.entries(alert.fields ?? {})
        .map(([field, value]) => `${field}=${value}`)
        .join(' ');
      lines.push(`- ${alert.timestamp} ${fields}`.trim());
    });
  }
  result.exception_matches?.forEach(({ item_name: name, list_name: list, conditions, positions }) =>
    lines.push(
      `Exception: "${name}" of list "${list}" (${conditions}) removes events ${positions.join(
        ', '
      )}`
    )
  );
  result.explanation?.forEach((sentence) => lines.push(`Why: ${sentence}`));
  result.errors.forEach((error) => lines.push(`Error: ${error}`));
  result.warnings.forEach((warning) => lines.push(`Warning: ${warning}`));
  return lines.join('\n');
};
