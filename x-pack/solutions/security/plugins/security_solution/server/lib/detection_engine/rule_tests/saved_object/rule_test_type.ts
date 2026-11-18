/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { schema } from '@kbn/config-schema';
import type { SavedObjectsFullModelVersion } from '@kbn/core-saved-objects-server';
import { SECURITY_SOLUTION_SAVED_OBJECT_INDEX } from '@kbn/core-saved-objects-server';
import type { SavedObjectsType } from '@kbn/core/server';

export const RULE_TEST_SAVED_OBJECT_TYPE = 'security-rule-test';

/**
 * Mapped fields: the rule of the test, its name, the source of its events, and the status of
 * the last result. With them, one search finds the rules with failed tests (for example a
 * terms aggregation on `rule_id` with a filter on `last_result.status: failed`). Events and
 * the rest of the last result are kept in `_source`.
 */
const ruleTestMappings: SavedObjectsType['mappings'] = {
  dynamic: false,
  properties: {
    rule_id: {
      type: 'keyword',
    },
    name: {
      type: 'keyword',
    },
    source: {
      properties: {
        type: {
          type: 'keyword',
        },
      },
    },
    last_result: {
      properties: {
        status: {
          type: 'keyword',
        },
        rule_revision: {
          type: 'integer',
        },
        executed_at: {
          type: 'date',
        },
      },
    },
  },
};

const ruleTestAttributesSchemaV1 = schema.object({
  rule_id: schema.string({ minLength: 1, maxLength: 512 }),
  name: schema.string({ minLength: 1, maxLength: 256 }),
  description: schema.maybe(schema.string({ maxLength: 2000 })),
  expected: schema.object({
    outcome: schema.oneOf([schema.literal('alert'), schema.literal('no_alert')]),
    count: schema.maybe(schema.number({ min: 1, max: 1000 })),
  }),
  events: schema.arrayOf(
    schema.object({
      _index: schema.maybe(schema.string({ maxLength: 512 })),
      _source: schema.recordOf(schema.string(), schema.any()),
    }),
    { maxSize: 100 }
  ),
  indicators: schema.maybe(
    schema.arrayOf(
      schema.object({
        _index: schema.maybe(schema.string({ maxLength: 512 })),
        _source: schema.recordOf(schema.string(), schema.any()),
        days_before_run: schema.maybe(schema.number({ min: 0, max: 3650 })),
      }),
      { maxSize: 100 }
    )
  ),
  source: schema.object({
    type: schema.oneOf([
      schema.literal('manual'),
      schema.literal('paste'),
      schema.literal('alert'),
      schema.literal('agent'),
    ]),
    alert_id: schema.maybe(schema.string({ maxLength: 512 })),
  }),
  last_result: schema.nullable(schema.recordOf(schema.string(), schema.any())),
  imported: schema.maybe(
    schema.object({
      imported_at: schema.string({ maxLength: 64 }),
      exported_result: schema.maybe(
        schema.object({
          status: schema.oneOf([
            schema.literal('passed'),
            schema.literal('failed'),
            schema.literal('error'),
          ]),
          executed_at: schema.string({ maxLength: 64 }),
          rule_version: schema.maybe(schema.number({ min: 1 })),
          rule_revision: schema.maybe(schema.number({ min: 0 })),
          rule_type: schema.maybe(schema.string({ maxLength: 64 })),
        })
      ),
    })
  ),
  events_count: schema.maybe(schema.number({ min: 0 })),
  indicators_count: schema.maybe(schema.number({ min: 0 })),
});

const ruleTestModelVersion1: SavedObjectsFullModelVersion = {
  changes: [],
  schemas: {
    forwardCompatibility: ruleTestAttributesSchemaV1.extends({}, { unknowns: 'ignore' }),
    create: ruleTestAttributesSchemaV1,
  },
};

export const ruleTestType: SavedObjectsType = {
  name: RULE_TEST_SAVED_OBJECT_TYPE,
  indexPattern: SECURITY_SOLUTION_SAVED_OBJECT_INDEX,
  hidden: false,
  hiddenFromHttpApis: true,
  namespaceType: 'multiple-isolated',
  mappings: ruleTestMappings,
  management: {
    importableAndExportable: false,
  },
  modelVersions: {
    1: ruleTestModelVersion1,
  },
};
