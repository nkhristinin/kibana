/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { RuleTestsClient } from './rule_tests_client';

/**
 * Copies the tests of a rule to its duplicate. The copies get new IDs, the `rule_id` of the
 * duplicate, and no last result.
 */
export const duplicateRuleTests = async ({
  ruleTestsClient,
  sourceRuleId,
  targetRuleId,
}: {
  ruleTestsClient: RuleTestsClient;
  sourceRuleId: string;
  targetRuleId: string;
}): Promise<void> => {
  const tests = await ruleTestsClient.findByRuleIds([sourceRuleId]);
  const written = await ruleTestsClient.bulkCreate(
    tests.map(({ name, description, expected, events, indicators, source }) => ({
      props: {
        rule_id: targetRuleId,
        name,
        ...(description ? { description } : {}),
        expected,
        events,
        ...(indicators?.length ? { indicators } : {}),
        source,
      },
    })),
    { overwrite: false }
  );
  const failed = written.filter(({ error }) => error);
  if (failed.length) {
    throw new Error(
      `${failed.length} of ${tests.length} tests failed: ${failed[0].error?.message ?? ''}`
    );
  }
};
