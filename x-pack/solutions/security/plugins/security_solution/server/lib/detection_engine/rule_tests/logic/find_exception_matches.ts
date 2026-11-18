/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { ElasticsearchClient, Logger } from '@kbn/core/server';
import type { estypes } from '@elastic/elasticsearch';
import type { EntriesArray, ExceptionListItemSchema } from '@kbn/securitysolution-io-ts-list-types';
import { getExceptionOperatorSelect } from '@kbn/securitysolution-list-utils';
import type { ExceptionListClient, ListClient } from '@kbn/lists-plugin/server';
import { buildExceptionFilter } from '@kbn/lists-plugin/server/services/exception_lists';
import type { RuleResponse } from '../../../../../common/api/detection_engine/model/rule_schema';
import type { RuleTestExceptionMatch } from '../../../../../common/api/detection_engine/rule_tests';
import { getExceptions } from '../../rule_types/utils/utils';
import { getTestDocumentPosition } from './test_index';
import * as i18n from './translations';

/** Each exception item is one named query of one search. Limit the size of that search. */
const MAX_CHECKED_EXCEPTIONS = 500;

export interface RuleExceptionItem {
  item: ExceptionListItemSchema;
  list: Pick<RuleTestExceptionMatch, 'list_id' | 'list_name' | 'list_type'>;
}

/**
 * Reads the exception items of the rule with the same code as the rule executor,
 * and the names of their lists.
 */
export const loadRuleExceptions = async ({
  rule,
  exceptionsClient,
  shouldFilterOutEndpointExceptions,
}: {
  rule: RuleResponse;
  exceptionsClient: ExceptionListClient;
  shouldFilterOutEndpointExceptions: boolean;
}): Promise<RuleExceptionItem[]> => {
  if (rule.exceptions_list.length === 0) {
    return [];
  }
  const items = await getExceptions({
    client: exceptionsClient,
    lists: rule.exceptions_list,
    shouldFilterOutEndpointExceptions,
  });
  const lists = await Promise.all(
    rule.exceptions_list.map(
      async ({ id, list_id: listId, type, namespace_type: namespaceType }) => {
        const list =
          type === 'rule_default'
            ? null
            : await exceptionsClient.getExceptionList({ id, listId, namespaceType });
        const listType: RuleTestExceptionMatch['list_type'] =
          type === 'rule_default' || type === 'detection' ? type : 'endpoint';
        return {
          list_id: listId,
          list_type: listType,
          list_name: list?.name ?? (type === 'rule_default' ? i18n.RULE_DEFAULT_LIST_NAME : listId),
        };
      }
    )
  );
  return items.flatMap((item) => {
    const list = lists.find(({ list_id: listId }) => listId === item.list_id);
    return list ? [{ item, list }] : [];
  });
};

export const describeEntries = (entries: EntriesArray, parentField?: string): string =>
  entries
    .map((entry) => {
      if (entry.type === 'nested') {
        return describeEntries(entry.entries, entry.field);
      }
      const field = parentField ? `${parentField}.${entry.field}` : entry.field;
      const operator = getExceptionOperatorSelect(entry).message;
      if (entry.type === 'exists') {
        return `${field} ${operator}`;
      }
      const value = entry.type === 'list' ? entry.list.id : [entry.value].flat().join(', ');
      return `${field} ${operator} ${value}`;
    })
    .join(` ${i18n.CONDITIONS_AND} `);

const getMatchedQueries = (hit: estypes.SearchHit): string[] => {
  const { matched_queries: matched } = hit;
  if (!matched) {
    return [];
  }
  return Array.isArray(matched) ? matched : Object.keys(matched);
};

interface ExceptionQueries {
  checked: RuleExceptionItem[];
  /** One named query for each item. The name is the position of the item in `checked`. */
  queries: estypes.QueryDslQueryContainer[];
  notes: string[];
}

/** The queries are the same for all tests of a request, which share one list of items. */
const exceptionQueriesCache = new WeakMap<RuleExceptionItem[], Promise<ExceptionQueries>>();

const buildExceptionQueries = async (
  exceptions: RuleExceptionItem[],
  listClient: ListClient,
  logger: Logger
): Promise<ExceptionQueries> => {
  const checked = exceptions.slice(0, MAX_CHECKED_EXCEPTIONS);
  const queries: estypes.QueryDslQueryContainer[] = [];
  const notes: string[] = [];
  let notChecked = exceptions.length - checked.length;
  for (const [index, { item }] of checked.entries()) {
    try {
      const { filter, unprocessedExceptions } = await buildExceptionFilter({
        lists: [item],
        excludeExceptions: false,
        chunkSize: 10,
        alias: null,
        listClient,
        startedAt: new Date(),
      });
      if (unprocessedExceptions.length) {
        notes.push(i18n.EXPLAIN_EXCEPTION_NOT_CHECKED(item.name));
      } else if (filter?.query) {
        queries.push({ bool: { filter: [filter.query], _name: String(index) } });
      }
    } catch (error) {
      logger.debug(`Rule test: exception item [${item.item_id}] not checked: ${error.message}`);
      notChecked += 1;
    }
  }
  if (notChecked > 0) {
    notes.push(i18n.EXPLAIN_EXCEPTIONS_NOT_CHECKED(notChecked));
  }
  return { checked, queries, notes };
};

const getExceptionQueries = (
  exceptions: RuleExceptionItem[],
  listClient: ListClient,
  logger: Logger
): Promise<ExceptionQueries> => {
  const cached = exceptionQueriesCache.get(exceptions);
  if (cached) {
    return cached;
  }
  const built = buildExceptionQueries(exceptions, listClient, logger);
  exceptionQueriesCache.set(exceptions, built);
  return built;
};

/**
 * Checks each exception item of the rule against the events in the temporary index, one item
 * at a time. It uses the exception filter of the rule executor. An item matches an event when
 * the rule exception removes this event from the events that the rule reads.
 */
export const findExceptionMatches = async ({
  exceptions,
  listClient,
  esClient,
  testIndex,
  size,
  isCandidate,
  notes,
  logger,
}: {
  exceptions: RuleExceptionItem[];
  listClient: ListClient;
  /** Reads the temporary index as the current user. */
  esClient: ElasticsearchClient;
  testIndex: string;
  size: number;
  /** Only events that can make an alert. The ID of the first event of test 2 is "2-1". */
  isCandidate: (eventId: string) => boolean;
  notes: string[];
  logger: Logger;
}): Promise<RuleTestExceptionMatch[]> => {
  const {
    checked,
    queries,
    notes: buildNotes,
  } = await getExceptionQueries(exceptions, listClient, logger);
  notes.push(...buildNotes);
  if (queries.length === 0) {
    return [];
  }

  const response = await esClient.search({
    index: testIndex,
    size,
    _source: false,
    query: { bool: { should: queries, minimum_should_match: 1 } },
  });
  const positions = new Map<number, number[]>();
  response.hits.hits.forEach((hit) => {
    if (!hit._id || !isCandidate(hit._id)) {
      return;
    }
    getMatchedQueries(hit).forEach((name) => {
      positions.set(Number(name), [
        ...(positions.get(Number(name)) ?? []),
        getTestDocumentPosition(hit._id ?? ''),
      ]);
    });
  });
  return [...positions.entries()]
    .sort(([a], [b]) => a - b)
    .map(([index, itemPositions]) => {
      const { item, list } = checked[index];
      return {
        ...list,
        item_id: item.item_id,
        item_name: item.name,
        conditions: describeEntries(item.entries),
        positions: itemPositions.sort((a, b) => a - b),
      };
    });
};
