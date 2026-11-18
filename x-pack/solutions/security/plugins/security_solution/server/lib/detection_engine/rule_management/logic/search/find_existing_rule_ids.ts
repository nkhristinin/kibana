/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { chunk } from 'lodash';
import type { RulesClient } from '@kbn/alerting-plugin/server';
import { findRules } from './find_rules';

/** A KQL filter can have this number of values or less (the ES clause limit is 1024). */
const MAX_RULE_IDS_PER_FILTER = 1000;

/** The `rule_id` values of the list that a detection rule in the current space has. */
export const findExistingRuleIds = async (
  rulesClient: RulesClient,
  ruleIds: string[]
): Promise<Set<string>> => {
  const existing = new Set<string>();
  for (const ids of chunk(ruleIds, MAX_RULE_IDS_PER_FILTER)) {
    const { data } = await findRules({
      rulesClient,
      // JSON quotes and escapes each value, as a KQL phrase needs.
      filter: `alert.attributes.params.ruleId: (${ids
        .map((id) => JSON.stringify(id))
        .join(' OR ')})`,
      page: 1,
      perPage: ids.length,
      fields: ['params.ruleId'],
      sortField: undefined,
      sortOrder: undefined,
    });
    for (const { params } of data) {
      existing.add(params.ruleId);
    }
  }
  return existing;
};
