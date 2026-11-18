/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { z, lazySchema } from '@kbn/zod/v4';
import type { ElasticsearchClient } from '@kbn/core/server';
import { ToolType } from '@kbn/agent-builder-common';
import type { BuiltinToolDefinition, StaticToolRegistration } from '@kbn/agent-builder-server';
import {
  MAX_AI_RULE_TESTS,
  MAX_COVERAGE_ITEMS,
  MAX_RULE_TEST_DRAFTS,
} from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { isRuleTypeSupportedByTests } from '../../../../common/detection_engine/rule_tests/utils';
import { getRuleByRuleId } from '../../../lib/detection_engine/rule_management/logic/detection_rules_client/methods/get_rule_by_rule_id';
import { applyEventOverrides } from '../../../lib/detection_engine/rule_tests/logic/event_overrides';
import { getAlertEvents } from '../../../lib/detection_engine/rule_tests/logic/get_alert_events';
import { createRuleTestsClient } from '../../../lib/detection_engine/rule_tests/logic/rule_tests_client';
import type { DraftInput } from './drafts';
import { proposeDrafts } from './drafts';
import type { RuleTestToolsDeps } from './shared';
import {
  NO_RULE_ID,
  SECURITY_PROPOSE_RULE_TESTS_TOOL_ID,
  TAGS,
  descriptionSchema,
  errorResult,
  eventsSchema,
  expectedSchema,
  getErrorMessage,
  getRulesClient,
  indicatorsSchema,
  nameSchema,
  resolveRuleId,
  ruleAttachmentIdSchema,
  ruleIdSchema,
  toEvents,
  toIndicators,
} from './shared';

/** Above the soft limit of tests, the agent can propose this many drafts for one named gap. */
const MAX_GAP_DRAFTS = 3;
const MAX_EVENT_OVERRIDES = 20;

const proposeRuleTestsSchema = lazySchema(() =>
  z.object({
    rule_id: ruleIdSchema(),
    rule_attachment_id: ruleAttachmentIdSchema(),
    drafts: z
      .array(
        z.object({
          name: nameSchema().describe('A short name that says what the test checks.'),
          description: descriptionSchema()
            .optional()
            .describe('Optional. Why the test exists: the condition, the incident, the near miss.'),
          expected: expectedSchema().describe(
            'The expected result: {"outcome": "alert"}, {"outcome": "alert", "count": N} for exactly N alerts, or {"outcome": "no_alert"}.'
          ),
          events: eventsSchema().optional(),
          indicators: indicatorsSchema().optional(),
          alert_id: z
            .string()
            .min(1)
            .max(512)
            .optional()
            .describe(
              'Optional, in place of events: the id of an alert of this rule. The draft gets the source events of the alert.'
            ),
          event_overrides: z
            .record(z.string().min(1).max(256), z.unknown())
            .refine((value) => Object.keys(value).length <= MAX_EVENT_OVERRIDES, {
              message: `${MAX_EVENT_OVERRIDES} fields or less`,
            })
            .optional()
            .describe(
              'Optional, only with alert_id: fields to set in each source event of the alert, for example {"user.name": "svc-backup2"}. Use it for a case just outside an exception: the real event with one exception field changed.'
            ),
          origin: z
            .string()
            .max(300)
            .optional()
            .describe(
              'Where the draft comes from, shown in the card. For example "From the exception Backup service account", "From the change of 2026-11-03 by elastic: added -e", "From an alert closed as false positive", "From the query condition process.args".'
            ),
        })
      )
      .min(1)
      .max(MAX_RULE_TEST_DRAFTS)
      .describe('1 to 10 draft tests.'),
    gap: z
      .string()
      .max(500)
      .optional()
      .describe(
        `Only when the rule has ${MAX_AI_RULE_TESTS} tests or more: the real gap that the drafts close, for example "the exception Backup service account has no test" or "the test INC-2291 fails".`
      ),
    coverage: z
      .array(
        z.object({
          kind: z.enum(['condition', 'exception', 'decision']),
          item: z.string().min(1).max(300),
          covered: z.boolean(),
        })
      )
      .max(MAX_COVERAGE_ITEMS)
      .optional()
      .describe(
        'What the saved tests and these drafts check, for the coverage line of the card: each query condition, each exception item, and each analyst decision kind (true positive, false positive, benign positive) of the alerts of the rule, with covered true or false.'
      ),
  })
);

/** The drafts of the agent with their events: from the agent, or from an alert of the rule. */
const toDraftInputs = async ({
  drafts: params,
  ruleId,
  esClient,
  spaceId,
}: {
  drafts: z.infer<typeof proposeRuleTestsSchema>['drafts'];
  ruleId: string;
  esClient: ElasticsearchClient;
  spaceId: string;
}): Promise<{ drafts: DraftInput[]; skipped: string[] }> => {
  const drafts: DraftInput[] = [];
  const skipped: string[] = [];
  for (const draft of params) {
    const {
      name,
      description,
      expected,
      alert_id: alertId,
      event_overrides: overrides,
      origin,
    } = draft;
    if ((draft.events == null) === (alertId == null)) {
      skipped.push(`"${name}": give the events or the alert_id, not both and not none.`);
    } else if (alertId) {
      const fromAlert = await getAlertEvents({ esClient, spaceId, alertId }).catch((error) => {
        skipped.push(`"${name}": ${getErrorMessage(error)}`);
        return undefined;
      });
      if (fromAlert && fromAlert.ruleId !== ruleId) {
        skipped.push(`"${name}": the alert ${alertId} is not an alert of this rule.`);
      } else if (fromAlert) {
        drafts.push({
          name,
          description,
          expected,
          events: overrides ? applyEventOverrides(fromAlert.events, overrides) : fromAlert.events,
          ...(fromAlert.indicators.length ? { indicators: fromAlert.indicators } : {}),
          // A changed alert event is not the alert any more: the test has no alert link.
          source: overrides ? { type: 'agent' } : { type: 'agent', alert_id: alertId },
          ...(origin ? { origin } : {}),
        });
      }
    } else if (draft.events) {
      drafts.push({
        name,
        description,
        expected,
        events: toEvents(draft.events),
        indicators: toIndicators(draft.indicators),
        source: { type: 'agent' },
        ...(origin ? { origin } : {}),
      });
    }
  }
  return { drafts, skipped };
};

export const proposeRuleTestsTool = (
  deps: RuleTestToolsDeps
): StaticToolRegistration<typeof proposeRuleTestsSchema> => {
  const toolDefinition: BuiltinToolDefinition<typeof proposeRuleTestsSchema> = {
    id: SECURITY_PROPOSE_RULE_TESTS_TOOL_ID,
    type: ToolType.builtin,
    description: `Proposes 1 to 10 draft rule tests for a saved detection rule, from events or from alerts of the rule. The tool runs each draft on the saved rule and shows the drafts and their results in a card. Nothing is saved: the user selects drafts and saves them with the button of the card, or opens a draft to change it first.

AI proposals keep a rule at ${MAX_AI_RULE_TESTS} tests or less (saved tests and drafts). Above that, propose only for a real gap and name it in "gap". Use it to write new tests, and to save an alert as a test. Render the returned card with <render_attachment id="..." version="...">.`,
    schema: proposeRuleTestsSchema,
    tags: TAGS,
    annotations: {
      title: 'Propose rule tests',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    handler: async (params, context) => {
      try {
        const rulesClient = await getRulesClient(deps, context);
        const { ruleId } = await resolveRuleId({
          rulesClient,
          attachments: context.attachments,
          ruleId: params.rule_id,
          ruleAttachmentId: params.rule_attachment_id,
        });
        if (!ruleId) {
          return errorResult(NO_RULE_ID);
        }
        const rule = await getRuleByRuleId({ rulesClient, ruleId });
        if (!rule) {
          return errorResult(`No rule has the rule_id "${ruleId}".`);
        }
        if (!isRuleTypeSupportedByTests(rule.type)) {
          return errorResult(`Rule tests do not support ${rule.type} rules.`);
        }
        // The soft limit: AI proposals keep the rule at a number of tests that a person can read.
        const existing = (
          await createRuleTestsClient(context.savedObjectsClient).findSummariesByRuleId(ruleId)
        ).length;
        const softSlots = Math.max(0, MAX_AI_RULE_TESTS - existing);
        const allowed = softSlots + (params.gap ? MAX_GAP_DRAFTS : 0);
        if (params.drafts.length > allowed) {
          return errorResult(
            params.gap
              ? `The rule has ${existing} tests. For a gap, propose ${allowed} drafts or less.`
              : `The rule has ${existing} tests. AI proposals keep a rule at ${MAX_AI_RULE_TESTS} tests or less, so propose ${softSlots} drafts or less. Above that, propose only for a real gap (an exception or a query condition with no test, a failed test) and name it in "gap". With no gap, tell the user that the rule needs no more tests.`
          );
        }

        const { drafts, skipped } = await toDraftInputs({
          drafts: params.drafts,
          ruleId,
          esClient: context.esClient.asCurrentUser,
          spaceId: context.spaceId,
        });
        if (drafts.length === 0) {
          return errorResult(`No draft can run: ${skipped.join(' ')}`);
        }
        const response = await proposeDrafts({
          deps,
          context,
          rule,
          drafts,
          gap: params.gap,
          coverage: params.coverage,
        });
        return skipped.length
          ? {
              results: response.results.map((result) => ({
                ...result,
                data: { ...result.data, skipped },
              })),
            }
          : response;
      } catch (error) {
        return errorResult(`The drafts were not proposed: ${getErrorMessage(error)}`);
      }
    },
  };
  return toolDefinition;
};
