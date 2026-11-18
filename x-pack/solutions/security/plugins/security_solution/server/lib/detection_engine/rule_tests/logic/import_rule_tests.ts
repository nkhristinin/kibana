/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { v5 as uuidv5 } from 'uuid';
import { z, lazySchema } from '@kbn/zod/v4';
import { stringifyZodError } from '@kbn/zod-helpers/v4';
import type { BulkError } from '../../routes/utils';
import { createBulkErrorObject } from '../../routes/utils';
import type { RuleTestImported } from '../../../../../common/api/detection_engine/rule_tests';
import {
  RuleTestCreateProps,
  RuleTestExportedResult,
  RuleTestId,
} from '../../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TESTS_PER_RULE } from '../../../../../common/detection_engine/rule_tests/constants';
import { validateRuleTestEvents } from '../api/validate_rule_test_events';
import type { RuleTestsClient } from './rule_tests_client';

/** One test line of a rules export file. `exported_result` is for information only. */
const ImportedRuleTest = lazySchema(() =>
  z
    .object({ id: RuleTestId, exported_result: RuleTestExportedResult.optional() })
    .merge(RuleTestCreateProps)
);
type ImportedRuleTest = z.infer<typeof ImportedRuleTest>;

/** The namespace of the test IDs that the import makes for a space (see `getSpaceTestId`). */
const SPACE_TEST_ID_NAMESPACE = '23c8880e-aeac-467d-9ade-fa9970d160d3';

/**
 * A test ID can be in one space only. A test from another space gets this ID: the same for each
 * import into this space, so the next import of the file finds the test again.
 */
const getSpaceTestId = (spaceId: string, id: string): string =>
  uuidv5(`${spaceId}:${id}`, SPACE_TEST_ID_NAMESPACE);

export interface ImportRuleTestsResult {
  success: boolean;
  success_count: number;
  errors: BulkError[];
}

interface ImportRuleTestsOptions {
  /** The test lines of the file: parsed JSON, or the error of a line that is not JSON. */
  tests: unknown[];
  ruleTestsClient: RuleTestsClient;
  /** The `rule_id` values of the list that a rule in the current space has. */
  findExistingRuleIds: (ruleIds: string[]) => Promise<Set<string>>;
  overwrite: boolean;
  spaceId: string;
}

const toError = (
  test: { id?: string; rule_id?: string },
  statusCode: number,
  message: string
): BulkError => createBulkErrorObject({ id: test.id, ruleId: test.rule_id, statusCode, message });

const readIds = (item: unknown): { id?: string; rule_id?: string } => {
  if (item == null || typeof item !== 'object') {
    return {};
  }
  const { id, rule_id: ruleId } = item as Record<string, unknown>;
  return {
    ...(typeof id === 'string' ? { id } : {}),
    ...(typeof ruleId === 'string' ? { rule_id: ruleId } : {}),
  };
};

const parseTests = (items: unknown[]): { tests: ImportedRuleTest[]; errors: BulkError[] } => {
  const tests: ImportedRuleTest[] = [];
  const errors: BulkError[] = [];
  const seenIds = new Set<string>();
  for (const item of items) {
    const ids = readIds(item);
    const parsed = ImportedRuleTest.safeParse(item);
    if (item instanceof Error) {
      errors.push(toError(ids, 400, `The rule test is not valid: ${item.message}`));
    } else if (!parsed.success) {
      errors.push(
        toError(ids, 400, `The rule test is not valid: ${stringifyZodError(parsed.error)}`)
      );
    } else if (seenIds.has(parsed.data.id)) {
      errors.push(
        toError(ids, 400, `The file has more than one rule test with id "${parsed.data.id}".`)
      );
    } else {
      seenIds.add(parsed.data.id);
      try {
        validateRuleTestEvents(parsed.data.events, parsed.data.indicators);
        tests.push(parsed.data);
      } catch (error) {
        errors.push(toError(ids, 400, error.message));
      }
    }
  }
  return { tests, errors };
};

/**
 * Imports the rule tests of a rules export file, after the rules. A test is matched by its ID in
 * the current space. Its rule must be in the current space (from this file, or there before).
 * Imported tests have no last result.
 */
export const importRuleTests = async ({
  tests: items,
  ruleTestsClient,
  findExistingRuleIds,
  overwrite,
  spaceId,
}: ImportRuleTestsOptions): Promise<ImportRuleTestsResult> => {
  if (items.length === 0) {
    return { success: true, success_count: 0, errors: [] };
  }
  const { tests: parsedTests, errors } = parseTests(items);

  const existingRuleIds = await findExistingRuleIds([
    ...new Set(parsedTests.map(({ rule_id: ruleId }) => ruleId)),
  ]);
  const tests = parsedTests.filter((test) => {
    if (existingRuleIds.has(test.rule_id)) {
      return true;
    }
    errors.push(
      toError(
        test,
        404,
        `The rule with rule_id "${test.rule_id}" is not in the file or in this space. The rule test is not imported.`
      )
    );
    return false;
  });

  // A test of this space has its ID, or the space ID of an earlier import from another space.
  const existingIds = await ruleTestsClient.findExistingIds(
    tests.flatMap(({ id }) => [id, getSpaceTestId(spaceId, id)])
  );
  const matchedId = (id: string): string | undefined =>
    [id, getSpaceTestId(spaceId, id)].find((candidate) => existingIds.has(candidate));

  const toOverwrite: Array<{ id: string; test: ImportedRuleTest }> = [];
  const toCreate: ImportedRuleTest[] = [];
  for (const test of tests) {
    const id = matchedId(test.id);
    if (id && !overwrite) {
      errors.push(
        toError(
          test,
          409,
          `A rule test with id "${test.id}" already exists. Select "Overwrite existing rule tests" to replace it.`
        )
      );
    } else if (id) {
      toOverwrite.push({ id, test });
    } else {
      toCreate.push(test);
    }
  }

  // New tests must stay in the limit of tests for each rule.
  const counts = await ruleTestsClient.countByRuleIds([
    ...new Set(toCreate.map(({ rule_id: ruleId }) => ruleId)),
  ]);
  const withinLimit = toCreate.filter((test) => {
    const count = counts.get(test.rule_id) ?? 0;
    if (count >= MAX_RULE_TESTS_PER_RULE) {
      errors.push(
        toError(
          test,
          400,
          `The rule with rule_id "${test.rule_id}" has ${MAX_RULE_TESTS_PER_RULE} tests. The rule test is not imported.`
        )
      );
      return false;
    }
    counts.set(test.rule_id, count + 1);
    return true;
  });

  const toProps = ({
    id,
    exported_result: exportedResult,
    ...props
  }: ImportedRuleTest): RuleTestCreateProps => props;
  const importedAt = new Date().toISOString();
  const toImported = ({ exported_result: exportedResult }: ImportedRuleTest): RuleTestImported => ({
    imported_at: importedAt,
    ...(exportedResult ? { exported_result: exportedResult } : {}),
  });
  let successCount = 0;
  const collect = (
    written: Awaited<ReturnType<RuleTestsClient['bulkCreate']>>,
    writtenTests: ImportedRuleTest[]
  ): ImportedRuleTest[] => {
    const conflicts: ImportedRuleTest[] = [];
    written.forEach(({ error }, index) => {
      if (!error) {
        successCount += 1;
      } else if (error.statusCode === 409) {
        conflicts.push(writtenTests[index]);
      } else {
        errors.push(toError(writtenTests[index], error.statusCode, error.message));
      }
    });
    return conflicts;
  };

  const overwritten = await ruleTestsClient.bulkCreate(
    toOverwrite.map(({ id, test }) => ({ id, props: toProps(test), imported: toImported(test) })),
    { overwrite: true }
  );
  collect(
    overwritten,
    toOverwrite.map(({ test }) => test)
  ).forEach((test) =>
    errors.push(toError(test, 409, `The rule test with id "${test.id}" changed during the import.`))
  );

  // A conflict on create: the ID is in another space. The test gets the ID of this space.
  const created = await ruleTestsClient.bulkCreate(
    withinLimit.map((test) => ({ id: test.id, props: toProps(test), imported: toImported(test) })),
    { overwrite: false }
  );
  const inOtherSpace = collect(created, withinLimit);
  const createdWithSpaceId = await ruleTestsClient.bulkCreate(
    inOtherSpace.map((test) => ({
      id: getSpaceTestId(spaceId, test.id),
      props: toProps(test),
      imported: toImported(test),
    })),
    { overwrite: false }
  );
  collect(createdWithSpaceId, inOtherSpace).forEach((test) =>
    errors.push(toError(test, 409, `A rule test with id "${test.id}" already exists.`))
  );

  return { success: errors.length === 0, success_count: successCount, errors };
};
