/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { Logger } from '@kbn/core/server';
import type { RuleTestsClient } from './rule_tests_client';

/**
 * Deletes the tests of rules that the user deleted. The rules are deleted already, so a failure
 * is logged and does not fail the request. Not for a prebuilt rule upgrade: it deletes the rule
 * and creates it again with the same `rule_id`, and the tests must stay.
 */
export const deleteRuleTestsOfDeletedRules = async ({
  ruleTestsClient,
  ruleIds,
  logger,
}: {
  ruleTestsClient: RuleTestsClient;
  ruleIds: string[];
  logger: Logger;
}): Promise<void> => {
  if (ruleIds.length === 0) {
    return;
  }
  try {
    const failed = (await ruleTestsClient.deleteByRuleIds(ruleIds)).filter(({ error }) => error);
    if (failed.length) {
      logger.error(
        `${failed.length} rule tests of deleted rules were not deleted: ${
          failed[0].error?.message ?? ''
        }`
      );
    }
  } catch (error) {
    logger.error(`The rule tests of deleted rules were not deleted: ${error.message}`);
  }
};
