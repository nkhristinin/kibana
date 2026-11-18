/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { transformDataToNdjson } from '@kbn/securitysolution-utils';
import type {
  RuleTestCreateProps,
  RuleTestExportedResult,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { RuleTestsClient, StoredRuleTest } from './rule_tests_client';

/**
 * One rule test in a rules export: the fields that the import needs, and a short copy of the last
 * result for information. The authors and the dates are not exported. An imported test is
 * "Not run".
 */
export type ExportedRuleTest = RuleTestCreateProps & {
  id: string;
  exported_result?: RuleTestExportedResult;
};

export interface RuleTestsExportDetails {
  exported_rule_tests_count: number;
}

const toExportedRuleTest = ({
  id,
  rule_id: ruleId,
  name,
  description,
  expected,
  events,
  indicators,
  source,
  last_result: lastResult,
}: StoredRuleTest): ExportedRuleTest => ({
  id,
  rule_id: ruleId,
  name,
  ...(description ? { description } : {}),
  expected,
  events,
  ...(indicators?.length ? { indicators } : {}),
  source,
  ...(lastResult
    ? {
        exported_result: {
          status: lastResult.status,
          executed_at: lastResult.executed_at,
          ...(lastResult.rule_version != null ? { rule_version: lastResult.rule_version } : {}),
          ...(lastResult.rule_revision != null ? { rule_revision: lastResult.rule_revision } : {}),
          ...(lastResult.rule_type ? { rule_type: lastResult.rule_type } : {}),
        },
      }
    : {}),
});

/** The tests of the exported rules, as NDJSON lines, and their count for the export details. */
export const getRuleTestsForExport = async (
  ruleTestsClient: RuleTestsClient | undefined,
  ruleIds: string[]
): Promise<{ exportData: string; exportDetails: RuleTestsExportDetails }> => {
  const tests = ruleTestsClient ? await ruleTestsClient.findByRuleIds(ruleIds) : [];
  return {
    exportData: transformDataToNdjson(tests.map(toExportedRuleTest)),
    exportDetails: { exported_rule_tests_count: tests.length },
  };
};
