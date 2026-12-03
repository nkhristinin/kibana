/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { chunk } from 'lodash';
import type { SavedObject, SavedObjectsClientContract } from '@kbn/core/server';
import { isSavedObjectErrorResult, SavedObjectsErrorHelpers } from '@kbn/core/server';
import { nodeBuilder, nodeTypes } from '@kbn/es-query';
import { BadRequestError } from '@kbn/securitysolution-es-utils';
import type {
  RuleTest,
  RuleTestCreateProps,
  RuleTestImported,
  RuleTestResult,
  RuleTestSummary,
  RuleTestUpdateProps,
} from '../../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TESTS_PER_RULE } from '../../../../../common/detection_engine/rule_tests/constants';
import { RULE_TEST_SAVED_OBJECT_TYPE } from '../saved_object/rule_test_type';

export type RuleTestAttributes = Omit<
  RuleTest,
  'id' | 'created_at' | 'created_by' | 'updated_at' | 'updated_by'
> & {
  /** Written on each create and update, so a list does not need the events. */
  events_count?: number;
  indicators_count?: number;
};

/** A stored test with the version of its saved object, for writes that must not overwrite newer data. */
export type StoredRuleTest = RuleTest & { version?: string };

/** The attributes that a list of tests reads. Events and indicators can be large. */
const SUMMARY_FIELDS: Array<keyof RuleTestAttributes> = [
  'rule_id',
  'name',
  'description',
  'expected',
  'source',
  'events_count',
  'indicators_count',
  'last_result',
];

export interface RuleTestsClient {
  /** The tests of a rule without events and indicators, for lists. */
  findSummariesByRuleId: (ruleId: string) => Promise<RuleTestSummary[]>;
  /** All tests of a rule (100 or less, by name) with events and indicators, for a run. */
  findForRunByRuleId: (ruleId: string) => Promise<StoredRuleTest[]>;
  get: (id: string) => Promise<StoredRuleTest>;
  create: (props: RuleTestCreateProps) => Promise<RuleTest>;
  update: (id: string, props: RuleTestUpdateProps) => Promise<RuleTest>;
  /**
   * Saves the result of a run. With `version`, a test that changed after the run keeps its
   * newer state, and the result of the old run is dropped.
   */
  saveResult: (id: string, result: RuleTestResult, version: string | undefined) => Promise<void>;
  delete: (id: string) => Promise<void>;
  /** Deletes tests with bulk requests of 1,000 tests. Each result has the ID or the error. */
  bulkDelete: (ids: string[]) => Promise<RuleTestWriteResult[]>;
  /** Deletes all tests of these rules, for example when the rules are deleted. */
  deleteByRuleIds: (ruleIds: string[]) => Promise<RuleTestWriteResult[]>;
  /**
   * The rules with tests whose last result failed, and the number of these tests for each
   * rule. One search with a terms aggregation on `rule_id`.
   */
  countFailedTestsByRule: () => Promise<Array<{ rule_id: string; failed_tests: number }>>;
  /** All tests of these rules, with events and indicators. For the rules export and duplicate. */
  findByRuleIds: (ruleIds: string[]) => Promise<StoredRuleTest[]>;
  /** The number of tests of each of these rules. A rule with no tests is not in the map. */
  countByRuleIds: (ruleIds: string[]) => Promise<Map<string, number>>;
  /** The IDs from the list that a test in the current space has. */
  findExistingIds: (ids: string[]) => Promise<Set<string>>;
  /** The IDs of the tests of each of these rules, by name. */
  findIdsByRuleIds: (ruleIds: string[]) => Promise<Map<string, string[]>>;
  /** The last result of each test of these rules (null before the first run), by `rule_id`. */
  findLastResultsByRuleIds: (
    ruleIds: string[]
  ) => Promise<Map<string, Array<RuleTestResult | null>>>;
  /**
   * The rules and the tests with a stored result of this time or later, the tests of each status,
   * and the rules with tests that failed or did not run. One search with aggregations on the
   * mapped fields, for the progress and the result of a bulk run.
   */
  countResultsSince: (since: string) => Promise<RuleTestResultsCount>;
  /**
   * The number of tests and of failed tests of each rule that has tests, for the maintenance
   * worker. One search with a terms aggregation on `rule_id`.
   */
  aggregateByRule: () => Promise<RuleTestsAggregate[]>;
  /**
   * Creates tests with no last result. A test with an `id` gets this ID. With `overwrite`, a test
   * with the same ID in the current space is replaced. A test from a rules import has `imported`.
   * Each result has the ID or the error.
   */
  bulkCreate: (
    tests: Array<{ id?: string; props: RuleTestCreateProps; imported?: RuleTestImported }>,
    options: { overwrite: boolean }
  ) => Promise<RuleTestWriteResult[]>;
}

export type RuleTestWriteResult =
  | { id: string; error?: undefined }
  | { id: string; error: { statusCode: number; message: string } };

/** The tests of one rule, from the mapped fields. Times are in milliseconds. */
export interface RuleTestsAggregate {
  ruleId: string;
  count: number;
  /** Tests whose stored last result failed. */
  failed: number;
  /** The newest stored run of a failed test. */
  newestFailedRunAt: number | undefined;
}

export interface RuleTestResultsCount {
  rules: number;
  tests: number;
  passed: number;
  failed: number;
  errors: number;
  /** Up to 10 rules with tests that failed or did not run, the most of these tests first. */
  notPassedRules: Array<{ ruleId: string; tests: number }>;
  /** The number of rules with tests that failed or did not run. */
  notPassedRulesTotal: number;
}

/** The rules with tests that failed or did not run that a bulk run status lists. */
const MAX_NOT_PASSED_RULES = 10;

/** A KQL filter can have this number of `rule_id` values or less (the ES clause limit is 1024). */
const MAX_RULE_IDS_PER_FILTER = 1000;

/** Tests can be 1 MB each, so the export reads them in small pages. */
const EXPORT_PAGE_SIZE = 20;

/** The number of tests in one bulk delete request, and in one page of IDs to delete. */
const BULK_DELETE_SIZE = 1000;

/** More rules than this with failed tests are not counted. */
const MAX_RULES_WITH_FAILED_TESTS = 10_000;

/** More rules than this with tests are not aggregated. */
const MAX_RULES_WITH_TESTS = 10_000;

const toStoredRuleTest = ({
  id,
  version,
  attributes: { events_count: eventsCount, indicators_count: indicatorsCount, ...attributes },
  created_at: createdAt,
  created_by: createdBy,
  updated_at: updatedAt,
  updated_by: updatedBy,
}: SavedObject<RuleTestAttributes>): StoredRuleTest => ({
  ...attributes,
  id,
  version,
  last_result: attributes.last_result ?? null,
  created_at: createdAt,
  created_by: createdBy,
  updated_at: updatedAt,
  updated_by: updatedBy,
});

/** The public shape of a test: without the saved object version. */
export const toPublicRuleTest = ({ version, ...test }: StoredRuleTest): RuleTest => test;

const toRuleTestSummary = ({
  id,
  attributes,
  updated_at: updatedAt,
}: SavedObject<Partial<RuleTestAttributes>>): RuleTestSummary => ({
  id,
  rule_id: attributes.rule_id ?? '',
  name: attributes.name ?? '',
  ...(attributes.description ? { description: attributes.description } : {}),
  expected: attributes.expected ?? { outcome: 'alert' },
  source: attributes.source ?? { type: 'manual' },
  events_count: attributes.events_count ?? 0,
  indicators_count: attributes.indicators_count ?? 0,
  last_result: attributes.last_result ?? null,
  ...(updatedAt ? { updated_at: updatedAt } : {}),
});

const ruleIdFilter = (ruleIds: string[]) =>
  nodeBuilder.or(
    ruleIds.map((ruleId) =>
      nodeBuilder.is(`${RULE_TEST_SAVED_OBJECT_TYPE}.attributes.rule_id`, ruleId)
    )
  );

const withCounts = <T extends RuleTestUpdateProps>(props: T) => ({
  ...props,
  events_count: props.events.length,
  indicators_count: props.indicators?.length ?? 0,
});

/**
 * Reads and writes rule tests with the saved objects client of the current user,
 * so the saved object privileges of the Rules feature apply.
 */
export const createRuleTestsClient = (
  savedObjectsClient: SavedObjectsClientContract
): RuleTestsClient => {
  const findOptions = (ruleId: string) => ({
    type: RULE_TEST_SAVED_OBJECT_TYPE,
    filter: nodeBuilder.is(`${RULE_TEST_SAVED_OBJECT_TYPE}.attributes.rule_id`, ruleId),
    sortField: 'name',
    sortOrder: 'asc' as const,
  });

  const get = async (id: string) =>
    toStoredRuleTest(
      await savedObjectsClient.get<RuleTestAttributes>(RULE_TEST_SAVED_OBJECT_TYPE, id)
    );

  const bulkDelete = async (ids: string[]): Promise<RuleTestWriteResult[]> => {
    const results: RuleTestWriteResult[] = [];
    for (const part of chunk(ids, BULK_DELETE_SIZE)) {
      const { statuses } = await savedObjectsClient.bulkDelete(
        part.map((id) => ({ type: RULE_TEST_SAVED_OBJECT_TYPE, id }))
      );
      results.push(
        ...statuses.map(({ id, success, error }) =>
          success || !error
            ? { id }
            : { id, error: { statusCode: error.statusCode, message: error.message } }
        )
      );
    }
    return results;
  };

  return {
    findSummariesByRuleId: async (ruleId) => {
      const response = await savedObjectsClient.find<Partial<RuleTestAttributes>>({
        ...findOptions(ruleId),
        perPage: MAX_RULE_TESTS_PER_RULE,
        fields: SUMMARY_FIELDS,
      });
      return response.saved_objects.map(toRuleTestSummary);
    },

    findForRunByRuleId: async (ruleId) => {
      const response = await savedObjectsClient.find<RuleTestAttributes>({
        ...findOptions(ruleId),
        perPage: MAX_RULE_TESTS_PER_RULE,
      });
      return response.saved_objects.map(toStoredRuleTest);
    },

    get,

    create: async (props) => {
      const { total } = await savedObjectsClient.find({
        ...findOptions(props.rule_id),
        perPage: 0,
      });
      if (total >= MAX_RULE_TESTS_PER_RULE) {
        throw new BadRequestError(
          `A rule can have ${MAX_RULE_TESTS_PER_RULE} tests or less. Delete a test before you add a new one.`
        );
      }
      const created = await savedObjectsClient.create<RuleTestAttributes>(
        RULE_TEST_SAVED_OBJECT_TYPE,
        { ...withCounts(props), last_result: null }
      );
      return toPublicRuleTest(toStoredRuleTest(created));
    },

    update: async (id, props) => {
      await savedObjectsClient.update<RuleTestAttributes>(RULE_TEST_SAVED_OBJECT_TYPE, id, {
        ...withCounts(props),
        // An update is a partial write. Fields that the user removed must be written too.
        description: props.description ?? '',
        indicators: props.indicators ?? [],
        last_result: null,
      });
      return toPublicRuleTest(await get(id));
    },

    saveResult: async (id, result, version) => {
      try {
        await savedObjectsClient.update<RuleTestAttributes>(
          RULE_TEST_SAVED_OBJECT_TYPE,
          id,
          { last_result: result },
          { version }
        );
      } catch (error) {
        // The test changed or was deleted during the run. The result is for old data.
        if (
          !SavedObjectsErrorHelpers.isConflictError(error) &&
          !SavedObjectsErrorHelpers.isNotFoundError(error)
        ) {
          throw error;
        }
      }
    },

    delete: async (id) => {
      await savedObjectsClient.delete(RULE_TEST_SAVED_OBJECT_TYPE, id);
    },

    bulkDelete,

    deleteByRuleIds: async (ruleIds) => {
      const ids: string[] = [];
      for (const part of chunk(ruleIds, MAX_RULE_IDS_PER_FILTER)) {
        const finder = savedObjectsClient.createPointInTimeFinder<
          Pick<RuleTestAttributes, 'rule_id'>
        >({
          type: RULE_TEST_SAVED_OBJECT_TYPE,
          filter: ruleIdFilter(part),
          fields: ['rule_id'],
          perPage: BULK_DELETE_SIZE,
        });
        try {
          for await (const { saved_objects: page } of finder.find()) {
            ids.push(...page.map(({ id }) => id));
          }
        } finally {
          await finder.close();
        }
      }
      return bulkDelete(ids);
    },

    countFailedTestsByRule: async () => {
      const response = await savedObjectsClient.find<
        unknown,
        { rules: { buckets: Array<{ key: string; doc_count: number }> } }
      >({
        type: RULE_TEST_SAVED_OBJECT_TYPE,
        perPage: 0,
        filter: nodeBuilder.is(
          `${RULE_TEST_SAVED_OBJECT_TYPE}.attributes.last_result.status`,
          'failed'
        ),
        aggs: {
          rules: {
            terms: {
              field: `${RULE_TEST_SAVED_OBJECT_TYPE}.attributes.rule_id`,
              size: MAX_RULES_WITH_FAILED_TESTS,
            },
          },
        },
      });
      return (response.aggregations?.rules.buckets ?? []).map(({ key, doc_count: count }) => ({
        rule_id: key,
        failed_tests: count,
      }));
    },

    findByRuleIds: async (ruleIds) => {
      const tests: StoredRuleTest[] = [];
      for (const ids of chunk(ruleIds, MAX_RULE_IDS_PER_FILTER)) {
        const finder = savedObjectsClient.createPointInTimeFinder<RuleTestAttributes>({
          type: RULE_TEST_SAVED_OBJECT_TYPE,
          filter: ruleIdFilter(ids),
          perPage: EXPORT_PAGE_SIZE,
        });
        try {
          for await (const { saved_objects: page } of finder.find()) {
            tests.push(...page.map(toStoredRuleTest));
          }
        } finally {
          await finder.close();
        }
      }
      return tests;
    },

    countByRuleIds: async (ruleIds) => {
      const counts = new Map<string, number>();
      for (const ids of chunk(ruleIds, MAX_RULE_IDS_PER_FILTER)) {
        const response = await savedObjectsClient.find<
          unknown,
          { rules: { buckets: Array<{ key: string; doc_count: number }> } }
        >({
          type: RULE_TEST_SAVED_OBJECT_TYPE,
          perPage: 0,
          filter: ruleIdFilter(ids),
          aggs: {
            rules: {
              terms: {
                field: `${RULE_TEST_SAVED_OBJECT_TYPE}.attributes.rule_id`,
                size: ids.length,
              },
            },
          },
        });
        for (const { key, doc_count: count } of response.aggregations?.rules.buckets ?? []) {
          counts.set(key, count);
        }
      }
      return counts;
    },

    findExistingIds: async (ids) => {
      if (ids.length === 0) {
        return new Set();
      }
      const { saved_objects: found } = await savedObjectsClient.bulkGet(
        ids.map((id) => ({ type: RULE_TEST_SAVED_OBJECT_TYPE, id, fields: ['rule_id'] }))
      );
      return new Set(
        found.filter((result) => !isSavedObjectErrorResult(result)).map(({ id }) => id)
      );
    },

    findIdsByRuleIds: async (ruleIds) => {
      const ids = new Map<string, string[]>();
      if (ruleIds.length === 0) {
        return ids;
      }
      const { saved_objects: found } = await savedObjectsClient.find<
        Pick<RuleTestAttributes, 'rule_id'>
      >({
        type: RULE_TEST_SAVED_OBJECT_TYPE,
        filter: ruleIdFilter(ruleIds),
        fields: ['rule_id'],
        sortField: 'name',
        sortOrder: 'asc',
        perPage: ruleIds.length * MAX_RULE_TESTS_PER_RULE,
      });
      found.forEach(({ id, attributes }) => {
        ids.set(attributes.rule_id, [...(ids.get(attributes.rule_id) ?? []), id]);
      });
      return ids;
    },

    findLastResultsByRuleIds: async (ruleIds) => {
      const results = new Map<string, Array<RuleTestResult | null>>();
      for (const ids of chunk(ruleIds, MAX_RULE_IDS_PER_FILTER / MAX_RULE_TESTS_PER_RULE)) {
        const { saved_objects: found } = await savedObjectsClient.find<
          Pick<RuleTestAttributes, 'rule_id' | 'last_result'>
        >({
          type: RULE_TEST_SAVED_OBJECT_TYPE,
          filter: ruleIdFilter(ids),
          fields: ['rule_id', 'last_result'],
          perPage: ids.length * MAX_RULE_TESTS_PER_RULE,
        });
        found.forEach(({ attributes }) => {
          results.set(attributes.rule_id, [
            ...(results.get(attributes.rule_id) ?? []),
            attributes.last_result ?? null,
          ]);
        });
      }
      return results;
    },

    countResultsSince: async (since) => {
      const attribute = (name: string) => `${RULE_TEST_SAVED_OBJECT_TYPE}.attributes.${name}`;
      const sinceFilter = nodeTypes.function.buildNode(
        'range',
        attribute('last_result.executed_at'),
        'gte',
        since
      );
      const [response, notPassed] = await Promise.all([
        savedObjectsClient.find<
          unknown,
          {
            rules: { value: number };
            statuses: { buckets: Array<{ key: string; doc_count: number }> };
          }
        >({
          type: RULE_TEST_SAVED_OBJECT_TYPE,
          perPage: 0,
          filter: sinceFilter,
          aggs: {
            rules: { cardinality: { field: attribute('rule_id') } },
            statuses: { terms: { field: attribute('last_result.status'), size: 3 } },
          },
        }),
        // The aggregations of saved objects cannot filter on two values, so a second search.
        savedObjectsClient.find<
          unknown,
          {
            total: { value: number };
            rules: { buckets: Array<{ key: string; doc_count: number }> };
          }
        >({
          type: RULE_TEST_SAVED_OBJECT_TYPE,
          perPage: 0,
          filter: nodeBuilder.and([
            sinceFilter,
            nodeBuilder.or([
              nodeBuilder.is(attribute('last_result.status'), 'failed'),
              nodeBuilder.is(attribute('last_result.status'), 'error'),
            ]),
          ]),
          aggs: {
            total: { cardinality: { field: attribute('rule_id') } },
            rules: { terms: { field: attribute('rule_id'), size: MAX_NOT_PASSED_RULES } },
          },
        }),
      ]);
      const byStatus = new Map(
        (response.aggregations?.statuses.buckets ?? []).map(({ key, doc_count: count }) => [
          key,
          count,
        ])
      );
      return {
        rules: response.aggregations?.rules.value ?? 0,
        tests: response.total,
        passed: byStatus.get('passed') ?? 0,
        failed: byStatus.get('failed') ?? 0,
        errors: byStatus.get('error') ?? 0,
        notPassedRules: (notPassed.aggregations?.rules.buckets ?? []).map(
          ({ key, doc_count: count }) => ({ ruleId: key, tests: count })
        ),
        notPassedRulesTotal: notPassed.aggregations?.total.value ?? 0,
      };
    },

    aggregateByRule: async () => {
      const attribute = (name: string) => `${RULE_TEST_SAVED_OBJECT_TYPE}.attributes.${name}`;
      const response = await savedObjectsClient.find<
        unknown,
        {
          rules: {
            buckets: Array<{
              key: string;
              doc_count: number;
              failed: { doc_count: number; newest_run: { value: number | null } };
            }>;
          };
        }
      >({
        type: RULE_TEST_SAVED_OBJECT_TYPE,
        perPage: 0,
        aggs: {
          rules: {
            terms: { field: attribute('rule_id'), size: MAX_RULES_WITH_TESTS },
            aggs: {
              failed: {
                filter: { term: { [attribute('last_result.status')]: 'failed' } },
                aggs: {
                  newest_run: { max: { field: attribute('last_result.executed_at') } },
                },
              },
            },
          },
        },
      });
      return (response.aggregations?.rules.buckets ?? []).map((bucket) => ({
        ruleId: bucket.key,
        count: bucket.doc_count,
        failed: bucket.failed.doc_count,
        newestFailedRunAt: bucket.failed.newest_run.value ?? undefined,
      }));
    },

    bulkCreate: async (tests, { overwrite }) => {
      if (tests.length === 0) {
        return [];
      }
      const { saved_objects: written } = await savedObjectsClient.bulkCreate<RuleTestAttributes>(
        tests.map(({ id, props, imported }) => ({
          type: RULE_TEST_SAVED_OBJECT_TYPE,
          ...(id ? { id } : {}),
          attributes: {
            ...withCounts(props),
            last_result: null,
            ...(imported ? { imported } : {}),
          },
        })),
        { overwrite }
      );
      return written.map((result) =>
        isSavedObjectErrorResult(result)
          ? {
              id: result.id,
              error: { statusCode: result.error.statusCode, message: result.error.message },
            }
          : { id: result.id }
      );
    },
  };
};
