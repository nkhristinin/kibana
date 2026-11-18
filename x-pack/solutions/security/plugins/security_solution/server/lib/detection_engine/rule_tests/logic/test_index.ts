/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { v4 as uuidv4 } from 'uuid';
import type { ElasticsearchClient } from '@kbn/core/server';
import type {
  FieldCapsResponse,
  MappingProperty,
  MappingTypeMapping,
} from '@elastic/elasticsearch/lib/api/types';
import { DEFAULT_PREVIEW_INDEX } from '../../../../../common/constants';
import type { RuleTestEvent } from '../../../../../common/api/detection_engine/rule_tests';
import * as i18n from './translations';

/**
 * Temporary indices live under the prefix of the preview alerts indices. Rule preview requires
 * "read" on `.internal.preview.alerts-security.alerts-<space>-*` for the current user, so the rule
 * can read the temporary index as the current user, with no extra privilege. The Kibana system
 * user can create and delete indices under this prefix.
 *
 * The `rule.test` marker has a dot, and a space ID cannot have a dot, so the template of
 * the temporary indices never matches a real preview alerts index of any space.
 */
const TEST_INDEX_PREFIX = `.internal${DEFAULT_PREVIEW_INDEX}`;
const TEST_INDEX_MARKER = 'rule.test';
const TEST_INDEX_TEMPLATE_NAME = '.security-rule-test-index-template';

/**
 * Higher than the priority of the preview alerts templates (the length of the space ID),
 * so the alerts mappings, aliases and ILM policy do not apply to the temporary indices.
 */
const TEST_INDEX_TEMPLATE_PRIORITY = 500;

export const getTestIndexName = (spaceId: string): string =>
  `${TEST_INDEX_PREFIX}-${spaceId}-${TEST_INDEX_MARKER}-${uuidv4()}`;

const TEST_INDEX_PATTERN = `${TEST_INDEX_PREFIX}-*-${TEST_INDEX_MARKER}-*`;

let templateInstallation: Promise<void> | undefined;

/**
 * Installs the index template of the temporary indices one time for each Kibana process.
 * Serverless does not accept shard and replica settings.
 */
export const ensureTestIndexTemplate = async (
  esClient: ElasticsearchClient,
  isServerless: boolean
): Promise<void> => {
  if (!templateInstallation) {
    templateInstallation = esClient.indices
      .putIndexTemplate({
        name: TEST_INDEX_TEMPLATE_NAME,
        index_patterns: [TEST_INDEX_PATTERN],
        priority: TEST_INDEX_TEMPLATE_PRIORITY,
        template: {
          settings: {
            hidden: true,
            ...(isServerless ? {} : { number_of_shards: 1, auto_expand_replicas: '0-1' }),
            'index.mapping.total_fields.limit': 5000,
          },
          mappings: {
            dynamic: true,
            // Most ECS fields are keywords. Strings of fields that the source index does not map become keywords.
            dynamic_templates: [
              {
                strings_as_keyword: {
                  match_mapping_type: 'string',
                  mapping: { type: 'keyword', ignore_above: 1024 },
                },
              },
            ],
          },
        },
        _meta: {
          managed: true,
          description:
            'Temporary indices of security rule test runs. Kibana deletes each index after the run.',
        },
      })
      .then(() => undefined)
      .catch((error) => {
        templateInstallation = undefined;
        throw error;
      });
  }
  return templateInstallation;
};

/** A run takes seconds. An index of this age is left from a run that did not finish. */
const STALE_TEST_INDEX_AGE_MS = 60 * 60 * 1000;
const STALE_TEST_INDEX_SWEEP_INTERVAL_MS = 10 * 60 * 1000;
const MAX_STALE_TEST_INDICES_PER_SWEEP = 100;
let lastStaleIndexSweep = 0;

/**
 * Deletes temporary indices that a run did not delete, for example when Kibana stopped during
 * the run. It runs at most one time in 10 minutes in each Kibana process. ILM is not available
 * on serverless, so the sweep is the one cleanup for both offerings.
 */
export const deleteStaleTestIndices = async (
  esClient: ElasticsearchClient,
  now: number = Date.now()
): Promise<void> => {
  if (now - lastStaleIndexSweep < STALE_TEST_INDEX_SWEEP_INTERVAL_MS) {
    return;
  }
  lastStaleIndexSweep = now;
  const indices = await esClient.indices.get({
    index: TEST_INDEX_PATTERN,
    expand_wildcards: 'all',
    allow_no_indices: true,
    ignore_unavailable: true,
    filter_path: ['*.settings.index.creation_date'],
  });
  const stale = Object.entries(indices)
    .filter(
      ([, { settings }]) => now - Number(settings?.index?.creation_date) > STALE_TEST_INDEX_AGE_MS
    )
    .map(([name]) => name)
    .slice(0, MAX_STALE_TEST_INDICES_PER_SWEEP);
  if (stale.length) {
    await esClient.indices.delete({ index: stale, ignore_unavailable: true });
  }
};

type FieldType = string;

const COPIED_FIELD_TYPES: ReadonlySet<FieldType> = new Set([
  'keyword',
  'wildcard',
  'text',
  'match_only_text',
  'date',
  'date_nanos',
  'long',
  'integer',
  'short',
  'byte',
  'double',
  'float',
  'half_float',
  'unsigned_long',
  'boolean',
  'ip',
  'version',
  'geo_point',
  'flattened',
]);

const FIELD_TYPE_REPLACEMENTS: Readonly<Record<FieldType, FieldType>> = {
  constant_keyword: 'keyword',
  scaled_float: 'double',
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Returns the dotted paths of all leaf values of the events. */
export const getEventLeafFields = (events: RuleTestEvent[]): Set<string> => {
  const fields = new Set<string>();
  const visit = (value: unknown, path: string) => {
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, path));
    } else if (isPlainObject(value)) {
      Object.entries(value).forEach(([key, child]) => visit(child, path ? `${path}.${key}` : key));
    } else if (path) {
      fields.add(path);
    }
  };
  events.forEach((event) => visit(event._source, ''));
  return fields;
};

const pickFieldType = (
  caps: FieldCapsResponse['fields'][string] | undefined
): FieldType | undefined => {
  if (!caps) {
    return undefined;
  }
  const types = Object.keys(caps)
    .map((type) => FIELD_TYPE_REPLACEMENTS[type] ?? type)
    .filter((type) => COPIED_FIELD_TYPES.has(type));
  // With a type conflict between indices, keyword is the type that most rules expect.
  return types.includes('keyword') ? 'keyword' : types[0];
};

const setMapping = (
  properties: Record<string, MappingProperty>,
  path: string,
  mapping: MappingProperty
): void => {
  const [head, ...rest] = path.split('.');
  if (rest.length === 0) {
    properties[head] = mapping;
    return;
  }
  const parent = properties[head];
  if (parent && !('properties' in parent)) {
    // A leaf value and an object at the same path. Keep the leaf.
    return;
  }
  const objectMapping = (parent as { properties: Record<string, MappingProperty> } | undefined) ?? {
    properties: {},
  };
  properties[head] = objectMapping as MappingProperty;
  setMapping(objectMapping.properties, rest.join('.'), mapping);
};

interface BuildTestIndexMappingsParams {
  /** Field caps of the source indices, read as the current user. */
  fieldCaps: FieldCapsResponse['fields'];
  events: RuleTestEvent[];
  timestampFields: string[];
}

/**
 * Builds explicit mappings for the fields of the events, with the field types of the source
 * indices. Multi-fields (for example `process.command_line.text`) are copied too.
 */
export const buildTestIndexMappings = ({
  fieldCaps,
  events,
  timestampFields,
}: BuildTestIndexMappingsParams): MappingTypeMapping => {
  const properties: Record<string, MappingProperty> = {};
  const leafFields = [...getEventLeafFields(events)].sort();

  const typedFields = leafFields.flatMap((field) => {
    const type = pickFieldType(fieldCaps[field]);
    return type ? [{ field, type }] : [];
  });
  for (const { field, type } of typedFields) {
    const subFields: Record<string, MappingProperty> = {};
    for (const [capsField, caps] of Object.entries(fieldCaps)) {
      const subName = capsField.startsWith(`${field}.`) ? capsField.slice(field.length + 1) : '';
      const subType = subName && !subName.includes('.') ? pickFieldType(caps) : undefined;
      if (subType) {
        subFields[subName] = { type: subType } as MappingProperty;
      }
    }
    setMapping(properties, field, {
      type,
      ...(Object.keys(subFields).length ? { fields: subFields } : {}),
    } as MappingProperty);
  }

  for (const timestampField of timestampFields) {
    setMapping(properties, timestampField, { type: 'date' });
  }

  return { properties };
};

export const readSourceFieldCaps = async (
  esClient: ElasticsearchClient,
  indices: string[]
): Promise<FieldCapsResponse['fields']> => {
  if (indices.length === 0) {
    return {};
  }
  const response = await esClient.fieldCaps({
    index: indices,
    fields: ['*'],
    filters: '-metadata,-parent',
    ignore_unavailable: true,
    allow_no_indices: true,
  });
  return response.fields;
};

/**
 * The ID of a document of a test in a temporary index: "<test number>-<position from 1>". The
 * tests of a run share an index, so the ID names the test too.
 */
export const getTestDocumentId = (testNumber: number, position: number): string =>
  `${testNumber}-${position + 1}`;

/** The position (from 1) of a document of a test, from its ID. */
export const getTestDocumentPosition = (documentId: string): number =>
  Number(documentId.slice(documentId.lastIndexOf('-') + 1));

/**
 * The alias of one test in a shared temporary index. It matches the pattern of the temporary
 * indices, so the privileges of the current user and the cleanup of old indices apply to it.
 */
export const getTestAliasName = (index: string, testNumber: number): string =>
  `${index}-t${testNumber}`;

const PARSE_ERROR = /failed to parse field \[([^\]]+)\] of type \[([^\]]+)\]/;

const describeRejectedDocument = (
  kind: TestDocumentKind,
  position: number,
  reason: string
): string => {
  const parseError = reason.match(PARSE_ERROR);
  if (kind === 'indicator') {
    return parseError
      ? i18n.INDICATOR_VALUE_TYPE_ERROR(position + 1, parseError[1], parseError[2])
      : i18n.INDICATOR_REJECTED(position + 1, reason);
  }
  return parseError
    ? i18n.EVENT_VALUE_TYPE_ERROR(position + 1, parseError[1], parseError[2])
    : i18n.EVENT_REJECTED(position + 1, reason);
};

/** The documents of a temporary index: the events of the test, or its threat indicators. */
export type TestDocumentKind = 'event' | 'indicator';

/** The name of the indicator index of a run. It matches the template of the temporary indices. */
export const getTestIndicatorIndexName = (testIndex: string): string => `${testIndex}-indicators`;

const isObjectMapping = (
  mapping: MappingProperty
): mapping is MappingProperty & { properties: Record<string, MappingProperty> } =>
  'properties' in mapping && mapping.properties != null;

const mergeProperties = (
  target: Record<string, MappingProperty>,
  source: Record<string, MappingProperty>
): boolean =>
  Object.entries(source).every(([name, mapping]) => {
    const existing = target[name];
    if (!existing) {
      target[name] = mapping;
      return true;
    }
    if (isObjectMapping(existing) && isObjectMapping(mapping)) {
      return mergeProperties(existing.properties, mapping.properties);
    }
    if (isObjectMapping(existing) || isObjectMapping(mapping) || existing.type !== mapping.type) {
      return false;
    }
    // The same type: add the multi-fields that the shared index does not have.
    const existingFields = 'fields' in existing ? existing.fields : undefined;
    const fields = 'fields' in mapping ? mapping.fields : undefined;
    if (fields) {
      target[name] = { ...existing, fields: { ...fields, ...existingFields } } as MappingProperty;
    }
    return true;
  });

/**
 * Adds the mappings of a test to the mappings of a shared temporary index. Returns false and
 * changes nothing when a field of the test has another type in the shared index.
 */
export const mergeTestIndexMappings = (
  target: MappingTypeMapping,
  source: MappingTypeMapping
): boolean => {
  const merged = structuredClone(target.properties ?? {});
  if (!mergeProperties(merged, structuredClone(source.properties ?? {}))) {
    return false;
  }
  target.properties = merged;
  return true;
};

/** The documents of one test for a temporary index. */
export interface TestIndexDocuments {
  testNumber: number;
  documents: RuleTestEvent[];
}

export interface CreateTestIndexResult {
  /** For each test number, one message for each document that Elasticsearch did not accept. */
  rejected: Map<number, string[]>;
}

/** The size of one bulk request. */
const MAX_BULK_BYTES = 5 * 1024 * 1024;
/** The size of the action line of a document in a bulk request. */
const BULK_ACTION_BYTES = 200;

/**
 * Creates a temporary index with the documents of one or more tests, in bulk requests of about
 * 5 MB, and refreshes it one time.
 */
export const createTestIndex = async ({
  esClient,
  isServerless,
  index,
  mappings,
  tests,
  kind = 'event',
}: {
  esClient: ElasticsearchClient;
  isServerless: boolean;
  index: string;
  mappings: MappingTypeMapping;
  tests: TestIndexDocuments[];
  kind?: TestDocumentKind;
}): Promise<CreateTestIndexResult> => {
  await ensureTestIndexTemplate(esClient, isServerless);
  await esClient.indices.create({ index, mappings });
  const rejected = new Map<number, string[]>();
  const documents = tests.flatMap(({ testNumber, documents: testDocuments }) =>
    testDocuments.map((document, position) => ({ testNumber, position, source: document._source }))
  );
  let part: typeof documents = [];
  let partBytes = 0;
  const sendPart = async () => {
    if (part.length === 0) {
      return;
    }
    const sent = part;
    part = [];
    partBytes = 0;
    const response = await esClient.bulk({
      operations: sent.flatMap(({ testNumber, position, source }) => [
        { index: { _index: index, _id: getTestDocumentId(testNumber, position) } },
        source,
      ]),
    });
    if (!response.errors) {
      return;
    }
    response.items.forEach((item, itemPosition) => {
      const error = item.index?.error;
      if (error) {
        const { testNumber, position } = sent[itemPosition];
        rejected.set(testNumber, [
          ...(rejected.get(testNumber) ?? []),
          describeRejectedDocument(kind, position, error.reason ?? error.type),
        ]);
      }
    });
  };
  for (const document of documents) {
    const bytes = Buffer.byteLength(JSON.stringify(document.source)) + BULK_ACTION_BYTES;
    if (part.length && partBytes + bytes > MAX_BULK_BYTES) {
      await sendPart();
    }
    part.push(document);
    partBytes += bytes;
  }
  await sendPart();
  if (documents.length) {
    // An explicit refresh of the small test index takes about 0.02 s. A bulk with "wait_for"
    // waits for the scheduled refresh, about 0.85 s.
    await esClient.indices.refresh({ index });
  }
  return { rejected };
};

/**
 * Adds one filtered alias for each test of a shared temporary index. The alias shows only the
 * documents of its test: the rule run, the "Why" searches and deletes read the alias.
 */
export const addTestAliases = async (
  esClient: ElasticsearchClient,
  aliases: Array<{ index: string; testNumber: number; documentsCount: number }>
): Promise<void> => {
  if (aliases.length === 0) {
    return;
  }
  await esClient.indices.updateAliases({
    actions: aliases.map(({ index, testNumber, documentsCount }) => ({
      add: {
        index,
        alias: getTestAliasName(index, testNumber),
        filter: {
          ids: {
            values: Array.from({ length: documentsCount }, (_, position) =>
              getTestDocumentId(testNumber, position)
            ),
          },
        },
      },
    })),
  });
};

export const deleteTestIndex = async (esClient: ElasticsearchClient, index: string) => {
  await esClient.indices.delete({ index }, { ignore: [404] });
};
