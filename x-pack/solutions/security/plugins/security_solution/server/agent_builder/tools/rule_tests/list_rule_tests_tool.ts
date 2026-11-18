/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { pick } from 'lodash';
import { z, lazySchema } from '@kbn/zod/v4';
import { ToolType } from '@kbn/agent-builder-common';
import { ToolResultType } from '@kbn/agent-builder-common/tools/tool_result';
import type {
  BuiltinToolDefinition,
  StaticToolRegistration,
  ToolHandlerContext,
} from '@kbn/agent-builder-server';
import type { RulesClient } from '@kbn/alerting-plugin/server';
import type { RuleResponse } from '../../../../common/api/detection_engine/model/rule_schema';
import type { RuleTestSummary } from '../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TESTS_PER_RUN } from '../../../../common/detection_engine/rule_tests/constants';
import { MAX_AI_RULE_TESTS } from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { isRuleTypeSupportedByTests } from '../../../../common/detection_engine/rule_tests/utils';
import { getRuleByRuleId } from '../../../lib/detection_engine/rule_management/logic/detection_rules_client/methods/get_rule_by_rule_id';
import { createRuleTestsClient } from '../../../lib/detection_engine/rule_tests/logic/rule_tests_client';
import {
  describeEntries,
  loadRuleExceptions,
} from '../../../lib/detection_engine/rule_tests/logic/find_exception_matches';
import { findAlertCases } from './alert_cases';
import { getRuleChanges } from './rule_changes';
import type { RuleTestToolsDeps } from './shared';
import {
  NO_RULE_ID,
  SECURITY_LIST_RULE_TESTS_TOOL_ID,
  TAGS,
  errorResult,
  getErrorMessage,
  getRunDeps,
  resolveRuleId,
  ruleAttachmentIdSchema,
  ruleIdSchema,
} from './shared';

/** The fields of a rule that the agent needs to write events for a test. */
export const RULE_LOGIC_FIELDS = [
  'type',
  'language',
  'query',
  'index',
  'data_view_id',
  'filters',
  'from',
  'interval',
  'threshold',
  'threat_query',
  'threat_index',
  'threat_mapping',
  'new_terms_fields',
  'history_window_start',
  'alert_suppression',
];

const toTestOverview = (test: RuleTestSummary, rule: RuleResponse) => ({
  test_id: test.id,
  name: test.name,
  description: test.description || undefined,
  expected: test.expected,
  written_by: test.source.type,
  events_count: test.events_count,
  indicators_count: test.indicators_count || undefined,
  last_result: test.last_result
    ? {
        status: test.last_result.status,
        reason: test.last_result.reason,
        executed_at: test.last_result.executed_at,
        // A result is current only on the same rule object and the same revision. A prebuilt
        // rule upgrade that changes the rule type creates a new rule object.
        is_for_current_rule:
          (test.last_result.rule_object_id == null ||
            test.last_result.rule_object_id === rule.id) &&
          (test.last_result.rule_revision == null ||
            test.last_result.rule_revision === rule.revision),
      }
    : null,
});

/** The changes of the rule and the alerts that an analyst closed: sources of new tests. */
const getHistoryForTests = async ({
  rulesClient,
  rule,
  tests,
  exceptionFields,
  context,
}: {
  rulesClient: RulesClient;
  rule: RuleResponse;
  tests: RuleTestSummary[];
  /** The fields of the exception items: the agent finds alerts that an item matches. */
  exceptionFields: string[];
  context: ToolHandlerContext;
}) => {
  const { changes, note } = await getRuleChanges({ rulesClient, rule });
  const alerts = await findAlertCases({
    esClient: context.esClient.asCurrentUser,
    spaceId: context.spaceId,
    rule,
    excludeAlertIds: tests.flatMap(({ source }) => (source.alert_id ? [source.alert_id] : [])),
    extraFields: exceptionFields,
  })
    .then(({ cases, counts }) => ({ cases, counts }))
    .catch((error) => ({ cases: [], counts: {}, error: getErrorMessage(error) }));
  return {
    changes,
    ...(note ? { changes_note: note } : {}),
    alert_decisions: alerts.cases.slice(0, MAX_ALERT_DECISIONS).map((item) => ({
      decision: item.reason,
      alert_id: item.alertId,
      values: Object.fromEntries(item.values.map(({ field, value }) => [field, value])),
    })),
    alert_decision_counts: alerts.counts,
    alert_decisions_note:
      'error' in alerts
        ? `The closed alerts were not read: ${alerts.error}`
        : 'Alerts closed as true positive, false positive or benign positive in the last 90 days, one alert for each case (values of the rule fields). Alerts that a test has already are not in the list.',
  };
};

const listRuleTestsSchema = lazySchema(() =>
  z.object({
    rule_id: ruleIdSchema(),
    rule_attachment_id: ruleAttachmentIdSchema(),
    test_ids: z
      .array(z.string().min(1).max(512))
      .max(MAX_RULE_TESTS_PER_RUN)
      .optional()
      .describe(
        'Optional. The tool also returns the events and indicators of these tests. Use it before you propose new events for a test.'
      ),
    include_history: z
      .boolean()
      .optional()
      .describe(
        'Optional. Also return what happened to the rule: the changes of its detection fields (date, author, before and after), and the alerts that an analyst closed in the last 90 days (decision, alert id, values of the rule fields). Use it to write tests for a rule.'
      ),
  })
);

/** The most cases of closed alerts in the list. */
const MAX_ALERT_DECISIONS = 30;

export const listRuleTestsTool = (
  deps: RuleTestToolsDeps
): StaticToolRegistration<typeof listRuleTestsSchema> => {
  const toolDefinition: BuiltinToolDefinition<typeof listRuleTestsSchema> = {
    id: SECURITY_LIST_RULE_TESTS_TOOL_ID,
    type: ToolType.builtin,
    description: `Lists the rule tests of a detection rule. A rule test is a set of sample events and the expected result of the rule for these events ("alert", "exactly N alerts" or "no alert").

For each test, the tool returns the test_id, the name, the expected result, who wrote it, the number of events, and the last stored result. It also returns the detection logic of the rule and its exception items (name and conditions). With test_ids, the tool also returns the events of these tests. With include_history, it also returns the changes of the rule and the alerts that an analyst closed.`,
    schema: listRuleTestsSchema,
    tags: TAGS,
    annotations: {
      title: 'List rule tests',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    handler: async (
      {
        rule_id: ruleIdParam,
        rule_attachment_id: ruleAttachmentId,
        test_ids: testIds,
        include_history: includeHistory,
      },
      context
    ) => {
      try {
        const runDeps = await getRunDeps(deps, context);
        const { rulesClient } = runDeps;
        const { ruleId } = await resolveRuleId({
          rulesClient,
          attachments: context.attachments,
          ruleId: ruleIdParam,
          ruleAttachmentId,
        });
        if (!ruleId) {
          return errorResult(NO_RULE_ID);
        }
        const rule = await getRuleByRuleId({ rulesClient, ruleId });
        if (!rule) {
          return errorResult(`No rule has the rule_id "${ruleId}".`);
        }
        const testsClient = createRuleTestsClient(context.savedObjectsClient);
        const tests = await testsClient.findSummariesByRuleId(ruleId);
        // The exception items of the rule, with the code of the rule executor: tests for them.
        const exceptions = runDeps.exceptionsClient
          ? await loadRuleExceptions({
              rule,
              exceptionsClient: runDeps.exceptionsClient,
              shouldFilterOutEndpointExceptions:
                await deps.previewDeps.securityRuleTypeOptions.endpointAppContextService.isEndpointExceptionsPerPolicyEnabled(),
            }).catch(() => [])
          : [];
        const details = await Promise.all(
          (testIds ?? []).map(async (id) => {
            const test = await testsClient.get(id).catch(() => undefined);
            return test && test.rule_id === ruleId
              ? { test_id: id, events: test.events, indicators: test.indicators }
              : { test_id: id, error: 'Not a test of this rule, or not found.' };
          })
        );
        const history = includeHistory
          ? await getHistoryForTests({
              rulesClient,
              rule,
              tests,
              exceptionFields: [
                ...new Set(
                  exceptions.flatMap(({ item }) => item.entries.map(({ field }) => field))
                ),
              ],
              context,
            })
          : {};
        return {
          results: [
            {
              type: ToolResultType.other,
              data: {
                rule_id: rule.rule_id,
                rule_name: rule.name,
                rule_revision: rule.revision,
                rule_logic: pick(rule, RULE_LOGIC_FIELDS),
                exceptions: exceptions.map(({ item, list }) => ({
                  item_id: item.item_id,
                  list_type: list.list_type,
                  name: item.name,
                  conditions: describeEntries(item.entries),
                })),
                tests_supported: isRuleTypeSupportedByTests(rule.type),
                tests: tests.map((test) => toTestOverview(test, rule)),
                soft_limit: `AI proposals keep a rule at ${MAX_AI_RULE_TESTS} tests or less. The rule has ${tests.length}.`,
                ...history,
                ...(details.length ? { test_details: details } : {}),
              },
            },
          ],
        };
      } catch (error) {
        return errorResult(`The rule tests were not listed: ${getErrorMessage(error)}`);
      }
    },
  };
  return toolDefinition;
};
