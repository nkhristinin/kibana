/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { isEqual } from 'lodash';
import { z, lazySchema } from '@kbn/zod/v4';
import { ToolType } from '@kbn/agent-builder-common';
import { ConfirmationStatus } from '@kbn/agent-builder-common/agents/prompts';
import { ToolResultType } from '@kbn/agent-builder-common/tools/tool_result';
import type { BuiltinToolDefinition, StaticToolRegistration } from '@kbn/agent-builder-server';
import type { RuleTestExpected } from '../../../../common/api/detection_engine/rule_tests';
import { validateRuleTestEvents } from '../../../lib/detection_engine/rule_tests/api/validate_rule_test_events';
import type { StoredRuleTest } from '../../../lib/detection_engine/rule_tests/logic/rule_tests_client';
import { createRuleTestsClient } from '../../../lib/detection_engine/rule_tests/logic/rule_tests_client';
import { formatRuleTestExpected } from '../../attachments/rule_tests';
import type { RuleTestToolsDeps } from './shared';
import {
  SECURITY_RUN_RULE_TESTS_TOOL_ID,
  SECURITY_UPDATE_RULE_TEST_TOOL_ID,
  TAGS,
  descriptionSchema,
  errorResult,
  eventsSchema,
  expectedSchema,
  getErrorMessage,
  indicatorsSchema,
  nameSchema,
  toEvents,
  toIndicators,
} from './shared';

const shorten = (text: string, length = 120) =>
  text.length > length ? `${text.slice(0, length)}…` : text;

/** The changed fields of a test, with the old and the new value, for the confirmation. */
const describeChanges = (
  test: StoredRuleTest,
  changes: {
    name?: string;
    description?: string;
    events?: unknown[];
    indicators?: unknown[];
    expected: RuleTestExpected;
  }
): string[] => [
  ...(changes.name != null && changes.name !== test.name
    ? [`- Name: "${shorten(test.name)}" → "${shorten(changes.name)}"`]
    : []),
  ...(changes.description != null && changes.description !== (test.description ?? '')
    ? [`- Description: "${shorten(test.description ?? '')}" → "${shorten(changes.description)}"`]
    : []),
  ...(changes.events
    ? [`- Events: ${test.events.length} events → ${changes.events.length} new events`]
    : []),
  ...(changes.indicators
    ? [
        `- Threat indicators: ${test.indicators?.length ?? 0} → ${
          changes.indicators.length
        } new indicators`,
      ]
    : []),
  ...(!isEqual(changes.expected, test.expected)
    ? [
        `- Expected result: **${formatRuleTestExpected(
          test.expected
        )}** → **${formatRuleTestExpected(changes.expected)}**`,
      ]
    : []),
];

const updateRuleTestSchema = lazySchema(() =>
  z.object({
    test_id: z.string().min(1).max(512).describe('The test_id of the rule test.'),
    name: nameSchema().optional().describe('Optional. The new name.'),
    description: descriptionSchema().optional().describe('Optional. The new description.'),
    events: eventsSchema()
      .optional()
      .describe('Optional. The new sample events. They replace all events of the test.'),
    indicators: indicatorsSchema()
      .optional()
      .describe('Optional. The new threat indicators. They replace all indicators of the test.'),
    expected: expectedSchema()
      .optional()
      .describe(
        'Optional. The new expected result. Change it only when the user asks for it. The user must confirm the change in the chat.'
      ),
  })
);

export const updateRuleTestTool = (
  deps: RuleTestToolsDeps
): StaticToolRegistration<typeof updateRuleTestSchema> => {
  const toolDefinition: BuiltinToolDefinition<typeof updateRuleTestSchema> = {
    id: SECURITY_UPDATE_RULE_TEST_TOOL_ID,
    type: ToolType.builtin,
    description: `Changes a saved rule test: the name, the description, the events, the threat indicators, or the expected result. Fields that you do not give stay the same. New events replace all events of the test.

A change of the expected result needs the confirmation of the user in the chat. The tool removes the stored result of the test. Run the test again with ${SECURITY_RUN_RULE_TESTS_TOOL_ID}.`,
    schema: updateRuleTestSchema,
    tags: TAGS,
    annotations: {
      title: 'Update rule test',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    handler: async (params, context) => {
      const { test_id: testId } = params;
      try {
        const testsClient = createRuleTestsClient(context.savedObjectsClient);
        const test = await testsClient.get(testId).catch(() => undefined);
        if (!test) {
          return errorResult(`No rule test has the test_id "${testId}".`);
        }
        const events = params.events ? toEvents(params.events) : test.events;
        const indicators = params.indicators ? toIndicators(params.indicators) : test.indicators;
        validateRuleTestEvents(events, indicators);

        const expected = params.expected ?? test.expected;
        if (!isEqual(expected, test.expected)) {
          const promptId = `update_rule_test.expected.${context.callContext.toolCallId}`;
          const { status } = context.prompts.checkConfirmationStatus(promptId);
          if (status === ConfirmationStatus.unprompted) {
            return context.prompts.askForConfirmation({
              id: promptId,
              title: 'Change the expected result of a rule test',
              message: [
                `Change the rule test **${test.name}**?`,
                '',
                ...describeChanges(test, { ...params, expected }),
                '',
                'A test checks the rule only when its expected result is right. Change it only when the rule must now behave in a different way.',
              ].join('\n'),
              confirm_text: 'Change expected result',
              cancel_text: 'Keep it',
              color: 'warning',
            });
          }
          if (status === ConfirmationStatus.rejected) {
            return errorResult(
              `The user selected "Keep it" in the confirmation prompt: the user declined the change. The test is not changed and still expects ${formatRuleTestExpected(
                test.expected
              )}. Tell the user this. Do not ask again unless the user asks.`
            );
          }
        }

        const updated = await testsClient.update(testId, {
          name: params.name ?? test.name,
          description: params.description ?? test.description,
          expected,
          events,
          indicators,
          // New events from the agent: the agent wrote the events of the test.
          source: params.events ? { type: 'agent' as const } : test.source,
        });
        return {
          results: [
            {
              type: ToolResultType.other,
              data: {
                test_id: updated.id,
                rule_id: updated.rule_id,
                name: updated.name,
                expected: formatRuleTestExpected(updated.expected),
                events_count: updated.events.length,
                next_step: `Run the test with ${SECURITY_RUN_RULE_TESTS_TOOL_ID}.`,
              },
            },
          ],
        };
      } catch (error) {
        return errorResult(`The rule test was not changed: ${getErrorMessage(error)}`);
      }
    },
  };
  return toolDefinition;
};
