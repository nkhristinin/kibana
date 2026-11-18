/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { RuleTestExceptionItem } from '../../../../common/api/detection_engine/rule_tests';

interface BuilderItem {
  item_id?: string;
  list_id?: string;
  name: string;
  entries: unknown[];
  expire_time?: string;
}

/**
 * The items of an exception flyout as items for a test run. An exception for shared lists has
 * one copy for each list. One copy is enough for the test of one rule.
 */
export const toRuleTestExceptionItems = (items: BuilderItem[]): RuleTestExceptionItem[] => {
  const seen = new Set<string>();
  return items.flatMap(
    ({ item_id: itemId, list_id: listId, name, entries, expire_time: expireTime }) => {
      const key = JSON.stringify([itemId, entries]);
      if (seen.has(key) || entries.length === 0) {
        return [];
      }
      seen.add(key);
      return [
        {
          ...(itemId ? { item_id: itemId } : {}),
          ...(listId ? { list_id: listId } : {}),
          name,
          entries: entries as RuleTestExceptionItem['entries'],
          ...(expireTime ? { expire_time: expireTime } : {}),
        },
      ];
    }
  );
};
