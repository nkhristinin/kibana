/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { z, lazySchema } from '@kbn/zod/v4';
import { ToolType } from '@kbn/agent-builder-common';
import { getLatestVersion } from '@kbn/agent-builder-common/attachments';
import { ToolResultType } from '@kbn/agent-builder-common/tools/tool_result';
import type { BuiltinToolDefinition, StaticToolRegistration } from '@kbn/agent-builder-server';
import type { AttachmentStateManager } from '@kbn/agent-builder-server/attachments';
import { SecurityAgentBuilderAttachments } from '../../../../common/constants';
import type {
  RuleTestExceptionItem,
  RuleTestSummary,
} from '../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TESTS_PER_RULE } from '../../../../common/detection_engine/rule_tests/constants';
import { isRuleTypeSupportedByTests } from '../../../../common/detection_engine/rule_tests/utils';
import type { RuleTestsAttachmentResult } from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { MAX_RULE_TESTS_ATTACHMENT_RESULTS } from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { getRuleByRuleId } from '../../../lib/detection_engine/rule_management/logic/detection_rules_client/methods/get_rule_by_rule_id';
import {
  getRuleFingerprint,
  mergeChangedRule,
} from '../../../lib/detection_engine/rule_tests/logic/changed_rule';
import { createRuleTestsClient } from '../../../lib/detection_engine/rule_tests/logic/rule_tests_client';
import { runRuleTestsRequest } from '../../../lib/detection_engine/rule_tests/logic/run_rule_tests_request';
import { toApiEntries } from '../../../../common/detection_engine/rule_exceptions/to_api_entries';
import type { ExceptionAttachmentData } from '../../attachments/exception';
import { formatRuleTestExpected } from '../../attachments/rule_tests';
import type { RuleTestToolsDeps } from './shared';
import {
  NO_RULE_ID,
  SECURITY_PROPOSE_RULE_EXCEPTION_TOOL_ID,
  SECURITY_RUN_RULE_TESTS_TOOL_ID,
  TAGS,
  errorResult,
  getErrorMessage,
  getRunDeps,
  getWhy,
  resolveRuleId,
  ruleAttachmentIdSchema,
  ruleIdSchema,
  saveAttachment,
  toChangedRule,
} from './shared';

/** The proposed exception of a `security.exception` attachment, as a changed exception item. */
const readExceptionAttachment = (
  attachments: AttachmentStateManager,
  attachmentId: string,
  replaceItemId: string | undefined
): RuleTestExceptionItem => {
  const record = attachments.getAttachmentRecord(attachmentId);
  if (!record || record.type !== SecurityAgentBuilderAttachments.exception) {
    throw new Error(`"${attachmentId}" is not a proposed exception of this conversation.`);
  }
  const data = getLatestVersion(record)?.data as ExceptionAttachmentData | undefined;
  if (!data?.entries?.length) {
    throw new Error(`The proposed exception "${attachmentId}" has no conditions.`);
  }
  return {
    name: data.name,
    // The card has the flat entries of the workflow steps. The run takes the API entries.
    entries: toApiEntries(data.entries) as RuleTestExceptionItem['entries'],
    ...(data.expire_time ? { expire_time: data.expire_time } : {}),
    // The proposed exception takes the place of a saved item: the run ignores the saved item.
    ...(replaceItemId ? { item_id: replaceItemId } : {}),
  };
};

const runRuleTestsSchema = lazySchema(() =>
  z.object({
    rule_id: ruleIdSchema(),
    test_ids: z
      .array(z.string().min(1).max(512))
      .max(MAX_RULE_TESTS_PER_RULE)
      .optional()
      .describe('Optional. Run only these tests. Without it, the tool runs all tests of the rule.'),
    rule_attachment_id: ruleAttachmentIdSchema().describe(
      'Optional. The id of a rule attachment of a saved rule in this conversation. The tests run on the rule in the attachment (the changed rule, not saved yet). When the detection logic is changed, the results are not stored.'
    ),
    exception_attachment_id: z
      .string()
      .min(1)
      .max(512)
      .optional()
      .describe(
        'Optional. The id of a proposed exception (a security.exception attachment). The tests run as if the exception were saved on the rule. The results are not stored.'
      ),
    replace_exception_item_id: z
      .string()
      .min(1)
      .max(512)
      .optional()
      .describe(
        'Optional, with exception_attachment_id: the item_id of a saved exception item that the proposed exception replaces (for example a narrower version of it). Without it, the proposed exception is added to the saved ones.'
      ),
  })
);

export const runRuleTestsTool = (
  deps: RuleTestToolsDeps
): StaticToolRegistration<typeof runRuleTestsSchema> => {
  const toolDefinition: BuiltinToolDefinition<typeof runRuleTestsSchema> = {
    id: SECURITY_RUN_RULE_TESTS_TOOL_ID,
    type: ToolType.builtin,
    description: `Runs the rule tests of a saved detection rule. Each test puts its sample events in a temporary index and runs the rule one time on them, the same way as a rule preview.

With rule_attachment_id, the tests run on the changed rule in that rule attachment, so you can check a change before the user saves it. With exception_attachment_id, the tests run with a proposed exception (and replace_exception_item_id replaces a saved item with it). These results are not stored.

For each test, the result has the status (passed, failed or error), the reason, the "Why" sentences, and the exception items that removed events (item_id, list_id). The tool stores the results in a rule tests card. Use the returned attachment_id and version with <render_attachment id="..." version="..."> to show it.`,
    schema: runRuleTestsSchema,
    tags: TAGS,
    annotations: {
      title: 'Run rule tests',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    handler: async (
      {
        rule_id: ruleIdParam,
        test_ids: testIds,
        rule_attachment_id: ruleAttachmentId,
        exception_attachment_id: exceptionAttachmentId,
        replace_exception_item_id: replaceItemId,
      },
      context
    ) => {
      try {
        const runDeps = await getRunDeps(deps, context);
        const { ruleId, attachment } = await resolveRuleId({
          rulesClient: runDeps.rulesClient,
          attachments: context.attachments,
          ruleId: ruleIdParam,
          ruleAttachmentId,
        });
        if (!ruleId) {
          return errorResult(NO_RULE_ID);
        }
        let changedRule = attachment ? toChangedRule(attachment.ruleJson) : undefined;
        const exceptionItems = exceptionAttachmentId
          ? [readExceptionAttachment(context.attachments, exceptionAttachmentId, replaceItemId)]
          : undefined;

        const rule = await getRuleByRuleId({ rulesClient: runDeps.rulesClient, ruleId });
        if (!rule) {
          return errorResult(`No rule has the rule_id "${ruleId}".`);
        }
        // A rule attachment with the same detection logic as the saved rule: run the saved rule,
        // so the results are stored.
        if (
          changedRule &&
          getRuleFingerprint(mergeChangedRule(rule, changedRule)) === getRuleFingerprint(rule)
        ) {
          changedRule = undefined;
        }
        const ruleType = changedRule?.type ?? rule.type;
        if (!isRuleTypeSupportedByTests(ruleType)) {
          return errorResult(`Rule tests do not support ${ruleType} rules.`);
        }
        const tests = await createRuleTestsClient(context.savedObjectsClient).findSummariesByRuleId(
          ruleId
        );
        const ids = testIds ?? tests.map(({ id }) => id);
        if (ids.length === 0) {
          return {
            results: [
              {
                type: ToolResultType.other,
                data: { rule_id: ruleId, message: 'The rule has no tests.' },
              },
            ],
          };
        }

        // One request for all tests: they share temporary indices. The chat shows the progress.
        const testOf = (testId: string | undefined): RuleTestSummary | undefined =>
          tests.find(({ id }) => id === testId);
        let started = 0;
        const { results } = await runRuleTestsRequest(
          runDeps,
          {
            rule_id: ruleId,
            test_ids: ids,
            ...(changedRule ? { rule: changedRule } : {}),
            ...(exceptionItems ? { exception_items: exceptionItems } : {}),
          },
          {
            onTestStart: (testId) => {
              started += 1;
              context.events.reportProgress(
                `Test ${started} of ${ids.length}: ${testOf(testId)?.name ?? testId ?? ''}`
              );
            },
          }
        );

        const attachmentResults: RuleTestsAttachmentResult[] = results
          .slice(0, MAX_RULE_TESTS_ATTACHMENT_RESULTS)
          .map(({ test_id: testId, result }) => {
            const test = testOf(testId);
            return {
              test_id: testId,
              test_name: test?.name ?? testId ?? 'Test',
              expected: test?.expected ?? { outcome: 'alert' },
              status: result.status,
              reason: result.reason,
              why: getWhy(result),
            };
          });
        const proposedException = exceptionItems?.[0]?.name;
        const card = await saveAttachment(context.attachments, {
          id: `security-rule-tests-${ruleId}`,
          type: SecurityAgentBuilderAttachments.ruleTests,
          description: `Rule tests: ${rule.name}`,
          data: {
            attachmentLabel: `Rule tests: ${rule.name}`,
            rule_id: ruleId,
            rule_object_id: rule.id,
            rule_name: changedRule?.name ?? rule.name,
            changed_rule: changedRule != null,
            ...(proposedException
              ? { proposed_exception: proposedException, exception_items: exceptionItems }
              : {}),
            executed_at: new Date().toISOString(),
            results: attachmentResults,
          },
        });
        const count = (status: string) =>
          results.filter(({ result }) => result.status === status).length;
        return {
          results: [
            {
              type: ToolResultType.other,
              data: {
                ...card,
                rule_id: ruleId,
                changed_rule: changedRule != null,
                ...(proposedException ? { proposed_exception: proposedException } : {}),
                // An exception that removes the events of a failed test: the agent proves a fix.
                ...(!proposedException &&
                results.some(
                  ({ result }) => result.status === 'failed' && result.exception_matches?.length
                )
                  ? {
                      next_step: `An exception removes the events of a failed test. Now, in this answer, propose a narrower exception with ${SECURITY_PROPOSE_RULE_EXCEPTION_TOOL_ID} and run ALL tests of the rule with it (no test_ids; exception_attachment_id and replace_exception_item_id). Do not ask the user first: this changes nothing.`,
                    }
                  : {}),
                passed: count('passed'),
                failed: count('failed'),
                errors: count('error'),
                total: results.length,
                results: attachmentResults.map(({ expected, ...result }) => {
                  const test = testOf(result.test_id);
                  const runResult = results.find(({ test_id: id }) => id === result.test_id);
                  return {
                    ...result,
                    // The description says why the test exists: read it before calling a test outdated.
                    test_description: test?.description || undefined,
                    expected: formatRuleTestExpected(expected),
                    // The stored result before this run. A test that failed before is not caused by a change.
                    previous_status: test?.last_result?.status ?? 'not run',
                    // The exception items that removed events: their item_id for a proposed replacement.
                    exception_matches: runResult?.result.exception_matches?.map(
                      ({ item_id: itemId, list_id: listId, item_name: itemName, conditions }) => ({
                        item_id: itemId,
                        list_id: listId,
                        item_name: itemName,
                        conditions,
                      })
                    ),
                  };
                }),
              },
            },
          ],
        };
      } catch (error) {
        return errorResult(`The rule tests did not run: ${getErrorMessage(error)}`);
      }
    },
  };
  return toolDefinition;
};
