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
  RuleTestExceptionItem,
  RuleTestExpected,
  RuleTestStatus,
} from '../../../common/api/detection_engine/rule_tests';
import type { RuleTestsAttachmentData } from '../../../common/detection_engine/rule_tests/agent_attachment';
import { MAX_RULE_TESTS_ATTACHMENT_RESULTS } from '../../../common/detection_engine/rule_tests/agent_attachment';
import { securityAttachmentDataSchema } from './security_attachment_data_schema';

export const ruleTestsAttachmentDataSchema = lazySchema(() =>
  securityAttachmentDataSchema.extend({
    rule_id: z.string().max(512),
    rule_object_id: z.string().max(512),
    rule_name: z.string().max(1_000),
    changed_rule: z.boolean(),
    proposed_exception: z.string().max(256).optional(),
    exception_items: z.array(RuleTestExceptionItem).max(100).optional(),
    executed_at: z.string().max(64),
    results: z
      .array(
        z.object({
          test_id: z.string().max(512).optional(),
          test_name: z.string().max(1_000),
          expected: RuleTestExpected,
          status: RuleTestStatus,
          reason: z.string().max(5_000),
          why: z.array(z.string().max(2_000)).max(20).optional(),
        })
      )
      .max(MAX_RULE_TESTS_ATTACHMENT_RESULTS),
  })
);

const isRuleTestsAttachmentData = (data: unknown): data is RuleTestsAttachmentData =>
  ruleTestsAttachmentDataSchema.safeParse(data).success;

/** The expected result in words, for the LLM. */
export const formatRuleTestExpected = ({ outcome, count }: RuleTestExpected): string => {
  if (outcome === 'no_alert') {
    return 'no alert';
  }
  if (count == null) {
    return 'one alert or more';
  }
  return count === 1 ? 'exactly 1 alert' : `exactly ${count} alerts`;
};

/** The results as text for the LLM. */
export const formatRuleTestsAttachment = (data: RuleTestsAttachmentData): string => {
  const passed = data.results.filter(({ status }) => status === 'passed').length;
  return [
    `Rule tests of rule "${data.rule_name}" (rule_id ${data.rule_id}).`,
    data.changed_rule
      ? 'The run used the changed rule from the chat. The rule is not saved. The results are not stored.'
      : 'The run used the saved rule.',
    ...(data.proposed_exception
      ? [
          `The run used the proposed exception "${data.proposed_exception}". It is not saved. The results are not stored.`,
        ]
      : []),
    `${passed} of ${data.results.length} tests pass.`,
    '',
    ...data.results.flatMap((result) => [
      `- ${result.status.toUpperCase()}: "${result.test_name}" (test_id ${
        result.test_id ?? 'none'
      }). Expected: ${formatRuleTestExpected(result.expected)}. ${result.reason}`,
      ...(result.why ?? []).map((sentence) => `  Why: ${sentence}`),
    ]),
  ].join('\n');
};

/**
 * The results of a run of the rule tests from the AI agent. The chat shows them as a card with
 * a link to each test in the Tests tab of the rule.
 */
export const createRuleTestsAttachmentType = (): AttachmentTypeDefinition => ({
  id: SecurityAgentBuilderAttachments.ruleTests,
  validate: (input) => {
    const parseResult = ruleTestsAttachmentDataSchema.safeParse(input);
    if (parseResult.success) {
      return { valid: true, data: parseResult.data };
    }
    return { valid: false, error: parseResult.error.message };
  },
  format: (attachment: Attachment<string, unknown>) => {
    const { data } = attachment;
    if (!isRuleTestsAttachmentData(data)) {
      throw new Error(`Invalid rule tests attachment data for attachment ${attachment.id}`);
    }
    return {
      getRepresentation: () => ({ type: 'text', value: formatRuleTestsAttachment(data) }),
    };
  },
  getTools: () => [],
  getAgentDescription: () =>
    'A rule tests attachment has the results of a run of the tests of one detection rule: for each test, the expected result, the status (passed, failed or error), the reason and the "Why" sentences. Read the rule-tests skill before you change a rule test.',
  isReadonly: true,
});
