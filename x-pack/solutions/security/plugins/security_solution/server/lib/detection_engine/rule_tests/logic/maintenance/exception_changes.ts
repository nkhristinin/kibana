/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { chunk } from 'lodash';
import type { SavedObjectsClientContract } from '@kbn/core/server';
import { nodeBuilder } from '@kbn/es-query';
import type { NamespaceType } from '@kbn/securitysolution-io-ts-list-types';
import { getSavedObjectType } from '@kbn/securitysolution-list-utils';

export interface RuleExceptionListRef {
  list_id: string;
  namespace_type: NamespaceType;
}

/** A KQL filter can have this number of list IDs or less (the ES clause limit is 1024). */
const MAX_LIST_IDS_PER_FILTER = 1000;

export const toExceptionListKey = ({
  list_id: listId,
  namespace_type: namespaceType,
}: RuleExceptionListRef) => `${namespaceType}:${listId}`;

/**
 * The newest create or change of an item of each exception list, by `toExceptionListKey`. One
 * search for each namespace type and 1000 lists, with a terms aggregation on `list_id`. A deleted
 * item leaves no record, so a delete is not seen.
 */
export const findNewestExceptionChanges = async (
  savedObjectsClient: SavedObjectsClientContract,
  lists: RuleExceptionListRef[]
): Promise<Map<string, number>> => {
  const newest = new Map<string, number>();
  const namespaceTypes: NamespaceType[] = ['single', 'agnostic'];
  for (const namespaceType of namespaceTypes) {
    const listIds = [
      ...new Set(
        lists.filter((list) => list.namespace_type === namespaceType).map(({ list_id: id }) => id)
      ),
    ];
    const type = getSavedObjectType({ namespaceType });
    for (const ids of chunk(listIds, MAX_LIST_IDS_PER_FILTER)) {
      const response = await savedObjectsClient.find<
        unknown,
        { lists: { buckets: Array<{ key: string; newest: { value: number | null } }> } }
      >({
        type,
        perPage: 0,
        filter: nodeBuilder.and([
          nodeBuilder.is(`${type}.attributes.list_type`, 'item'),
          nodeBuilder.or(ids.map((id) => nodeBuilder.is(`${type}.attributes.list_id`, id))),
        ]),
        aggs: {
          lists: {
            terms: { field: `${type}.attributes.list_id`, size: ids.length },
            aggs: { newest: { max: { field: `${type}.updated_at` } } },
          },
        },
      });
      (response.aggregations?.lists.buckets ?? []).forEach(({ key, newest: { value } }) => {
        if (value != null) {
          newest.set(toExceptionListKey({ list_id: key, namespace_type: namespaceType }), value);
        }
      });
    }
  }
  return newest;
};
