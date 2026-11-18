/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { z, lazySchema } from '@kbn/zod/v4';
import { ToolType } from '@kbn/agent-builder-common';
import { ToolResultType } from '@kbn/agent-builder-common/tools/tool_result';
import type { BuiltinToolDefinition, StaticToolRegistration } from '@kbn/agent-builder-server';
import type { RuleTestExpected } from '../../../../common/api/detection_engine/rule_tests';
import {
  MAX_AI_RULE_TESTS,
  MAX_RULE_TEST_DRAFTS,
} from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { isRuleTypeSupportedByTests } from '../../../../common/detection_engine/rule_tests/utils';
import { getRuleByRuleId } from '../../../lib/detection_engine/rule_management/logic/detection_rules_client/methods/get_rule_by_rule_id';
import { getAlertEvents } from '../../../lib/detection_engine/rule_tests/logic/get_alert_events';
import { createRuleTestsClient } from '../../../lib/detection_engine/rule_tests/logic/rule_tests_client';
import type { AlertCase, CloseReason } from './alert_cases';
import { findAlertCases, REASON_LABEL } from './alert_cases';
import type { DraftInput } from './drafts';
import { proposeDrafts } from './drafts';
import type { RuleTestToolsDeps } from './shared';
import {
  NO_RULE_ID,
  SECURITY_PROPOSE_RULE_TESTS_FROM_ALERTS_TOOL_ID,
  SECURITY_PROPOSE_RULE_TESTS_TOOL_ID,
  TAGS,
  errorResult,
  getErrorMessage,
  getRulesClient,
  resolveRuleId,
  ruleAttachmentIdSchema,
  ruleIdSchema,
} from './shared';

/** Takes cases of each close reason in turn, so the drafts have both kinds. */
const pickCases = (cases: AlertCase[], max: number): AlertCase[] => {
  const byReason = new Map<CloseReason, AlertCase[]>();
  cases.forEach((item) => byReason.set(item.reason, [...(byReason.get(item.reason) ?? []), item]));
  const queues = [...byReason.values()];
  const picked: AlertCase[] = [];
  while (picked.length < max && queues.some((queue) => queue.length)) {
    for (const queue of queues) {
      const next = queue.shift();
      if (next && picked.length < max) {
        picked.push(next);
      }
    }
  }
  return picked;
};

const proposeFromAlertsSchema = lazySchema(() =>
  z.object({
    rule_id: ruleIdSchema(),
    rule_attachment_id: ruleAttachmentIdSchema(),
    benign_positive: z
      .enum(['alert', 'no_alert'])
      .optional()
      .describe(
        'Optional. Use alerts closed as benign positive too, with this expected result. Ask the user first: by default these alerts are not used.'
      ),
    max_drafts: z
      .number()
      .int()
      .min(1)
      .max(MAX_RULE_TEST_DRAFTS)
      .optional()
      .describe('Optional. The most drafts. The default is 10.'),
  })
);

export const proposeRuleTestsFromAlertsTool = (
  deps: RuleTestToolsDeps
): StaticToolRegistration<typeof proposeFromAlertsSchema> => {
  const toolDefinition: BuiltinToolDefinition<typeof proposeFromAlertsSchema> = {
    id: SECURITY_PROPOSE_RULE_TESTS_FROM_ALERTS_TOOL_ID,
    type: ToolType.builtin,
    description: `Proposes draft rule tests from the alerts of a detection rule that an analyst closed in the last 90 days: an alert closed as true positive gives a draft that expects an alert, and an alert closed as false positive gives a draft that expects no alert. Open alerts and other close reasons are not used. Alerts closed as benign positive are used only with benign_positive (ask the user first).

The tool takes one alert for each case (different values of the rule fields), 10 drafts or less, and skips alerts that a test of the rule already has. It runs each draft on the saved rule and shows them in a card. Nothing is saved: the user saves the selected drafts with the button of the card. Use it only when the user asks for tests from alerts.`,
    schema: proposeFromAlertsSchema,
    tags: TAGS,
    annotations: {
      title: 'Propose rule tests from alerts',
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

        const esClient = context.esClient.asCurrentUser;
        const reasons: CloseReason[] = params.benign_positive
          ? ['true_positive', 'false_positive', 'benign_positive']
          : ['true_positive', 'false_positive'];
        const expectedOf: Record<CloseReason, RuleTestExpected> = {
          true_positive: { outcome: 'alert' },
          false_positive: { outcome: 'no_alert' },
          benign_positive: { outcome: params.benign_positive ?? 'no_alert' },
        };

        // Alerts that a test of the rule has already.
        const tests = await createRuleTestsClient(context.savedObjectsClient).findSummariesByRuleId(
          ruleId
        );
        // AI proposals keep the rule at the soft limit of tests or less.
        const softSlots = Math.max(0, MAX_AI_RULE_TESTS - tests.length);
        if (softSlots === 0) {
          return errorResult(
            `The rule has ${tests.length} tests. AI proposals keep a rule at ${MAX_AI_RULE_TESTS} tests or less. Propose a test only for a real gap, with ${SECURITY_PROPOSE_RULE_TESTS_TOOL_ID} and its "gap" parameter, or tell the user that the rule needs no more tests.`
          );
        }
        const usedAlertIds = tests.flatMap(({ source }) =>
          source.alert_id ? [source.alert_id] : []
        );
        const {
          caseFields,
          cases: allCases,
          counts: decisionCounts,
        } = await findAlertCases({
          esClient,
          spaceId: context.spaceId,
          rule,
          excludeAlertIds: usedAlertIds,
        });
        // Benign positives are in the search too, only to count them for the user.
        const unusedBenign = params.benign_positive ? 0 : decisionCounts.benign_positive ?? 0;
        const benignNote = unusedBenign
          ? {
              benign_positive_alerts: unusedBenign,
              ask_user: `${unusedBenign} alerts closed as benign positive are not used. Ask the user if they want tests from them, and which expected result ("alert" or "no alert").`,
            }
          : {};
        const cases: AlertCase[] = allCases.filter(({ reason }) => reasons.includes(reason));
        if (cases.length === 0) {
          return {
            results: [
              {
                type: ToolResultType.other,
                data: {
                  ...benignNote,
                  rule_id: ruleId,
                  message: `No alert of the last 90 days is closed as ${reasons.join(
                    ' or '
                  )} without a test. Nothing to propose.`,
                },
              },
            ],
          };
        }

        const picked = pickCases(
          cases,
          Math.min(params.max_drafts ?? MAX_RULE_TEST_DRAFTS, softSlots)
        );
        // The name of a draft shows the fields that differ between the cases.
        const varyingFields = new Set(
          caseFields.filter(
            (field, position) =>
              new Set(cases.map(({ values }) => JSON.stringify(values[position].value))).size > 1
          )
        );
        const drafts: DraftInput[] = [];
        const draftReasons: CloseReason[] = [];
        const skipped: string[] = [];
        for (const { reason, alertId, values } of picked) {
          try {
            const { events, indicators } = await getAlertEvents({
              esClient,
              spaceId: context.spaceId,
              alertId,
            });
            const caseText = values
              .filter(({ field, value }) => value != null && varyingFields.has(field))
              .map(({ field, value }) => `${field} ${String(value)}`)
              .join(', ');
            drafts.push({
              name: `${REASON_LABEL[reason]}: ${caseText || alertId}`.slice(0, 256),
              description: `From the alert ${alertId}, closed as ${reason.replace('_', ' ')}.`,
              expected: expectedOf[reason],
              events,
              ...(indicators.length ? { indicators } : {}),
              source: { type: 'agent', alert_id: alertId },
              origin: `From an alert closed as ${reason.replace('_', ' ')}`,
            });
            draftReasons.push(reason);
          } catch (error) {
            skipped.push(`Alert ${alertId}: ${getErrorMessage(error)}`);
          }
        }
        if (drafts.length === 0) {
          return errorResult(`No draft can be made from the alerts: ${skipped.join(' ')}`);
        }
        const counts = reasons
          .map((reason) => ({
            reason,
            count: draftReasons.filter((draftReason) => draftReason === reason).length,
          }))
          .filter(({ count }) => count > 0)
          .map(({ reason, count }) => `${REASON_LABEL[reason].toLowerCase()}s: ${count}`);
        const proposed = await proposeDrafts({
          deps,
          context,
          rule,
          drafts,
          note: `From ${drafts.length} of ${
            cases.length
          } cases of closed alerts of the last 90 days (${counts.join(', ')}).${
            skipped.length ? ` ${skipped.length} alerts have no source events.` : ''
          }`,
        });
        return {
          results: proposed.results.map((result) => ({
            ...result,
            data: { ...result.data, ...benignNote },
          })),
        };
      } catch (error) {
        return errorResult(`The drafts were not proposed: ${getErrorMessage(error)}`);
      }
    },
  };
  return toolDefinition;
};
