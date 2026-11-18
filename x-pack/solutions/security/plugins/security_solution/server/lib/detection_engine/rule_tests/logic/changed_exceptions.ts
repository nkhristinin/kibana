/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { Filter } from '@kbn/es-query';
import type { ExceptionListItemSchema } from '@kbn/securitysolution-io-ts-list-types';
import { entriesArray } from '@kbn/securitysolution-io-ts-list-types';
import type { ListClient } from '@kbn/lists-plugin/server';
import { buildExceptionFilter } from '@kbn/lists-plugin/server/services/exception_lists';
import { BadRequestError } from '@kbn/securitysolution-es-utils';
import type { RuleTestExceptionItem } from '../../../../../common/api/detection_engine/rule_tests';
import type { RuleExceptionItem } from './find_exception_matches';
import * as i18n from './translations';

/**
 * The exception items of a run with exception items that are not saved. The preview runs with no
 * exception lists and with `filter` (the same filter that the rule executor builds), so new and
 * changed items apply, and "Why" can name them.
 */
export interface ChangedExceptions {
  items: RuleExceptionItem[];
  /** A negated filter of all items. Undefined when no item applies. */
  filter: Filter | undefined;
}

/** The ID of a new item in the results. A new item has no `item_id` yet. */
const getNewItemId = (position: number) => `unsaved-${position + 1}`;

const toListItem = (
  {
    item_id: itemId,
    list_id: listId,
    name,
    entries,
    expire_time: expireTime,
  }: RuleTestExceptionItem,
  position: number,
  defaultListId: string
): ExceptionListItemSchema => {
  const decoded = entriesArray.decode(entries);
  if (decoded._tag === 'Left') {
    throw new BadRequestError(i18n.EXCEPTION_ITEM_NOT_VALID(name));
  }
  const now = new Date().toISOString();
  return {
    _version: undefined,
    comments: [],
    created_at: now,
    created_by: '',
    description: '',
    entries: decoded.right,
    expire_time: expireTime,
    id: itemId ?? getNewItemId(position),
    item_id: itemId ?? getNewItemId(position),
    list_id: listId ?? defaultListId,
    meta: undefined,
    name,
    namespace_type: 'single',
    os_types: [],
    tags: [],
    tie_breaker_id: '',
    type: 'simple',
    updated_at: now,
    updated_by: '',
  };
};

/**
 * The saved items of the rule, with the changed items in place of the saved items with the
 * same `item_id`, and the new items. New items go to the rule exception list of the rule.
 */
export const applyChangedExceptions = async ({
  savedItems,
  changedItems,
  listClient,
}: {
  savedItems: RuleExceptionItem[];
  changedItems: RuleTestExceptionItem[];
  listClient: ListClient | undefined;
}): Promise<ChangedExceptions> => {
  if (!listClient) {
    throw new BadRequestError(i18n.LISTS_NOT_AVAILABLE);
  }
  const ruleDefaultList = savedItems.find(({ list }) => list.list_type === 'rule_default')
    ?.list ?? {
    list_id: 'rule-default',
    list_name: i18n.RULE_DEFAULT_LIST_NAME,
    list_type: 'rule_default' as const,
  };
  const changedIds = new Set(changedItems.flatMap(({ item_id: id }) => (id ? [id] : [])));
  const changed = changedItems.map((changedItem, position) => {
    const item = toListItem(changedItem, position, ruleDefaultList.list_id);
    const list =
      savedItems.find(({ list: savedList }) => savedList.list_id === item.list_id)?.list ??
      ruleDefaultList;
    return { item, list };
  });
  const items = [...savedItems.filter(({ item }) => !changedIds.has(item.item_id)), ...changed];
  if (items.length === 0) {
    return { items, filter: undefined };
  }
  const { filter } = await buildExceptionFilter({
    lists: items.map(({ item }) => item),
    excludeExceptions: true,
    chunkSize: 10,
    alias: null,
    listClient,
    startedAt: new Date(),
  });
  return { items, filter };
};
