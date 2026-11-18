/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { z, lazySchema } from '@kbn/zod/v4';
import type { Attachment } from '@kbn/agent-builder-common/attachments';
import type { AttachmentTypeDefinition } from '@kbn/agent-builder-server/attachments';
import { SecurityAgentBuilderAttachments } from '../../../common/constants';
import {
  RuleTestStatus,
  RuleTestUpdateProps,
} from '../../../common/api/detection_engine/rule_tests';
import type { RuleTestDraftsAttachmentData } from '../../../common/detection_engine/rule_tests/agent_attachment';
import {
  MAX_COVERAGE_ITEMS,
  MAX_RULE_TEST_DRAFTS,
} from '../../../common/detection_engine/rule_tests/agent_attachment';
import { formatRuleTestExpected } from './rule_tests';
import { securityAttachmentDataSchema } from './security_attachment_data_schema';

export const ruleTestDraftsAttachmentDataSchema = lazySchema(() =>
  securityAttachmentDataSchema.extend({
    rule_id: z.string().max(512),
    rule_object_id: z.string().max(512),
    rule_name: z.string().max(1_000),
    drafts: z
      .array(
        RuleTestUpdateProps.extend({
          draft_id: z.string().max(64),
          result: z
            .object({
              status: RuleTestStatus,
              reason: z.string().max(5_000),
              why: z.array(z.string().max(2_000)).max(20).optional(),
            })
            .optional(),
          warning: z.string().max(1_000).optional(),
          origin: z.string().max(300).optional(),
        })
      )
      .min(1)
      .max(MAX_RULE_TEST_DRAFTS),
    free_slots: z.number().int().min(0),
    note: z.string().max(1_000).optional(),
    existing_tests: z.number().int().min(0).optional(),
    gap: z.string().max(500).optional(),
    coverage: z
      .array(
        z.object({
          kind: z.enum(['condition', 'exception', 'decision']),
          item: z.string().max(300),
          covered: z.boolean(),
        })
      )
      .max(MAX_COVERAGE_ITEMS)
      .optional(),
  })
);

const isRuleTestDraftsAttachmentData = (data: unknown): data is RuleTestDraftsAttachmentData =>
  ruleTestDraftsAttachmentDataSchema.safeParse(data).success;

/** The drafts as text for the LLM. */
export const formatRuleTestDraftsAttachment = (data: RuleTestDraftsAttachmentData): string =>
  [
    `Proposed rule tests for rule "${data.rule_name}" (rule_id ${data.rule_id}). They are NOT saved. The user saves the selected drafts with the button of the card.`,
    `The rule can take ${data.free_slots} more tests.`,
    ...(data.existing_tests != null
      ? [`The rule had ${data.existing_tests} saved tests when the drafts were proposed.`]
      : []),
    ...(data.gap ? [`Gap: ${data.gap}`] : []),
    ...(data.note ? [data.note] : []),
    ...(data.coverage?.length
      ? [
          `Coverage: ${data.coverage
            .map(
              ({ kind, item, covered }) =>
                `${kind} "${item}" ${covered ? 'covered' : 'NOT covered'}`
            )
            .join('; ')}`,
        ]
      : []),
    '',
    ...data.drafts.flatMap((draft) => [
      `- "${draft.name}": expects ${formatRuleTestExpected(draft.expected)}, ${
        draft.events.length
      } events${draft.source.alert_id ? ` (from the alert ${draft.source.alert_id})` : ''}.${
        draft.origin ? ` ${draft.origin}.` : ''
      } ${
        draft.result
          ? `Run on the saved rule: ${draft.result.status.toUpperCase()}. ${draft.result.reason}`
          : 'Not run.'
      }`,
      ...(draft.warning ? [`  Warning: ${draft.warning}`] : []),
      ...(draft.result?.why ?? []).map((sentence) => `  Why: ${sentence}`),
    ]),
  ].join('\n');

/**
 * Tests that the AI agent proposes for a rule. Nothing is saved: the user selects drafts and
 * saves them with the button of the card, or opens a draft in the test flyout.
 */
export const createRuleTestDraftsAttachmentType = (): AttachmentTypeDefinition => ({
  id: SecurityAgentBuilderAttachments.ruleTestDrafts,
  validate: (input) => {
    const parseResult = ruleTestDraftsAttachmentDataSchema.safeParse(input);
    if (parseResult.success) {
      return { valid: true, data: parseResult.data };
    }
    return { valid: false, error: parseResult.error.message };
  },
  format: (attachment: Attachment<string, unknown>) => {
    const { data } = attachment;
    if (!isRuleTestDraftsAttachmentData(data)) {
      throw new Error(`Invalid rule test drafts attachment data for attachment ${attachment.id}`);
    }
    return {
      getRepresentation: () => ({ type: 'text', value: formatRuleTestDraftsAttachment(data) }),
    };
  },
  getTools: () => [],
  getAgentDescription: () =>
    'A rule test drafts attachment has tests that you proposed for a detection rule, with the result of each draft on the saved rule. The drafts are not saved: the user selects them and saves them with the button of the card. Do not say that the tests are saved.',
  isReadonly: true,
});
