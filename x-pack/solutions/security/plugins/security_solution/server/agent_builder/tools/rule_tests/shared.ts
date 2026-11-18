/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { omit } from 'lodash';
import { z } from '@kbn/zod/v4';
import { getLatestVersion } from '@kbn/agent-builder-common/attachments';
import { ToolResultType } from '@kbn/agent-builder-common/tools/tool_result';
import type { ToolHandlerContext } from '@kbn/agent-builder-server';
import type { AttachmentStateManager } from '@kbn/agent-builder-server/attachments';
import type { ListPluginSetup } from '@kbn/lists-plugin/server';
import type { RulesClient } from '@kbn/alerting-plugin/server';
import { SecurityAgentBuilderAttachments } from '../../../../common/constants';
import type { RuleCreateProps } from '../../../../common/api/detection_engine/model/rule_schema';
import { RuleCreateProps as RuleCreatePropsSchema } from '../../../../common/api/detection_engine/model/rule_schema';
import type {
  RuleTestEvent,
  RuleTestIndicator,
} from '../../../../common/api/detection_engine/rule_tests';
import type { RunRulePreviewDeps } from '../../../lib/detection_engine/rule_preview/api/preview_rules/run_rule_preview';
import { readRules } from '../../../lib/detection_engine/rule_management/logic/detection_rules_client/read_rules';
import { transform } from '../../../lib/detection_engine/rule_management/utils/utils';
import type { RunRuleTestsRequestDeps } from '../../../lib/detection_engine/rule_tests/logic/run_rule_tests_request';
import { securityTool } from '../constants';

export const SECURITY_LIST_RULE_TESTS_TOOL_ID = securityTool('list_rule_tests');
export const SECURITY_RUN_RULE_TESTS_TOOL_ID = securityTool('run_rule_tests');
export const SECURITY_UPDATE_RULE_TEST_TOOL_ID = securityTool('update_rule_test');
export const SECURITY_PROPOSE_RULE_TESTS_TOOL_ID = securityTool('propose_rule_tests');
export const SECURITY_PROPOSE_RULE_TESTS_FROM_ALERTS_TOOL_ID = securityTool(
  'propose_rule_tests_from_alerts'
);
export const SECURITY_PROPOSE_RULE_EXCEPTION_TOOL_ID = securityTool('propose_rule_exception');

export interface RuleTestToolsDeps {
  previewDeps: RunRulePreviewDeps;
  lists: ListPluginSetup | undefined;
}

export const TAGS = ['security', 'detection', 'rule-tests'];

export const errorResult = (message: string) => ({
  results: [{ type: ToolResultType.error, data: { message } }],
});

export const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The clients of a run, from the start services and the request of the tool call. */
export const getRunDeps = async (
  { previewDeps, lists }: RuleTestToolsDeps,
  { request, spaceId, savedObjectsClient, esClient }: ToolHandlerContext
): Promise<RunRuleTestsRequestDeps> => {
  const [coreStart, startPlugins] = await previewDeps.getStartServices();
  const username = coreStart.security.authc.getCurrentUser(request)?.username;
  return {
    previewDeps,
    request,
    spaceId,
    username,
    savedObjectsClient,
    internalEsClient: coreStart.elasticsearch.client.asInternalUser,
    currentUserEsClient: esClient.asCurrentUser,
    rulesClient: await startPlugins.alerting.getRulesClientWithRequest(request),
    actionsClient: await startPlugins.actions.getActionsClientWithRequest(request),
    license: await startPlugins.licensing.getLicense(),
    uiSettingsClient: coreStart.uiSettings.asScopedToClient(savedObjectsClient),
    exceptionsClient: lists?.getExceptionListClient(savedObjectsClient, username ?? 'elastic'),
    listClient: lists?.getListClient(esClient.asCurrentUser, spaceId, username ?? 'elastic'),
  };
};

export const getRulesClient = async (
  { previewDeps }: RuleTestToolsDeps,
  { request }: ToolHandlerContext
): Promise<RulesClient> => {
  const [, startPlugins] = await previewDeps.getStartServices();
  return startPlugins.alerting.getRulesClientWithRequest(request);
};

/** The rule JSON of a rule attachment in the chat, and the saved rule that the card is for. */
export const readRuleAttachment = (
  attachments: AttachmentStateManager,
  attachmentId: string
): { ruleJson: Record<string, unknown>; ruleObjectId: string | undefined } => {
  const record = attachments.getAttachmentRecord(attachmentId);
  if (!record || record.type !== SecurityAgentBuilderAttachments.rule) {
    throw new Error(`"${attachmentId}" is not a rule attachment of this conversation.`);
  }
  const text = (getLatestVersion(record)?.data as { text?: unknown } | undefined)?.text;
  if (typeof text !== 'string') {
    throw new Error(`The rule attachment "${attachmentId}" has no rule.`);
  }
  let ruleJson: unknown;
  try {
    ruleJson = JSON.parse(text);
  } catch {
    throw new Error(`The rule in the attachment "${attachmentId}" is not valid JSON.`);
  }
  if (!ruleJson || typeof ruleJson !== 'object' || Array.isArray(ruleJson)) {
    throw new Error(`The rule in the attachment "${attachmentId}" is not a rule object.`);
  }
  return { ruleJson: ruleJson as Record<string, unknown>, ruleObjectId: record.origin };
};

/** The `rule_id` of a rule attachment: from the rule JSON, or from the saved rule of the card. */
const getAttachmentRuleId = async (
  rulesClient: RulesClient,
  { ruleJson, ruleObjectId }: ReturnType<typeof readRuleAttachment>
): Promise<string | undefined> => {
  if (typeof ruleJson.rule_id === 'string') {
    return ruleJson.rule_id;
  }
  if (!ruleObjectId) {
    return undefined;
  }
  const rule = await readRules({ rulesClient, id: ruleObjectId, ruleId: undefined });
  return rule ? transform(rule)?.rule_id : undefined;
};

export const ruleIdSchema = () =>
  z
    .string()
    .min(1)
    .max(512)
    .optional()
    .describe(
      'The rule_id of the rule (not the saved object id). Optional with rule_attachment_id.'
    );

/** A tool parameter: the rule attachment of a saved rule in place of the rule_id. */
export const ruleAttachmentIdSchema = () =>
  z
    .string()
    .min(1)
    .max(512)
    .optional()
    .describe(
      'Optional. The id of a rule attachment in this conversation, in place of rule_id. Use it when the rule attachment has no rule_id.'
    );

/**
 * The rule_id of a tool call: the rule_id parameter, or the saved rule of the rule attachment.
 * Throws when both are given and they are for different rules.
 */
export const resolveRuleId = async ({
  rulesClient,
  attachments,
  ruleId,
  ruleAttachmentId,
}: {
  rulesClient: RulesClient;
  attachments: AttachmentStateManager;
  ruleId: string | undefined;
  ruleAttachmentId: string | undefined;
}): Promise<{
  ruleId: string | undefined;
  attachment: ReturnType<typeof readRuleAttachment> | undefined;
}> => {
  if (!ruleAttachmentId) {
    return { ruleId, attachment: undefined };
  }
  const attachment = readRuleAttachment(attachments, ruleAttachmentId);
  const attachmentRuleId = await getAttachmentRuleId(rulesClient, attachment);
  if (ruleId && attachmentRuleId && ruleId !== attachmentRuleId) {
    throw new Error(
      `The rule attachment is for the rule "${attachmentRuleId}", not for "${ruleId}".`
    );
  }
  return { ruleId: ruleId ?? attachmentRuleId, attachment };
};

export const NO_RULE_ID =
  'Give the rule_id, or the rule_attachment_id of a saved rule. A new rule that is not saved has no tests.';

/** The rule of a rule attachment as a changed rule for a run. */
export const toChangedRule = (ruleJson: Record<string, unknown>): RuleCreateProps => {
  const parsed = RuleCreatePropsSchema.safeParse(
    omit(ruleJson, ['id', 'rule_id', 'revision', 'immutable', 'rule_source', 'version'])
  );
  if (!parsed.success) {
    throw new Error(
      `The rule in the attachment is not a valid rule: ${parsed.error.issues
        .map(({ path, message }) => `${path.join('.')}: ${message}`)
        .join('; ')}`
    );
  }
  return parsed.data;
};

export {
  describeExceptionMatch,
  getWhy,
  MAX_WHY_SENTENCES,
} from '../../../lib/detection_engine/rule_tests/logic/result_why';

export const eventsSchema = () =>
  z
    .array(z.record(z.string(), z.unknown()))
    .min(1)
    .max(100)
    .describe(
      'The sample events. Each event is one source document, for example {"@timestamp": "2026-11-17T10:00:00Z", "process": {"name": "cmd.exe"}}. Use field names and values of the indices of the rule.'
    );

export const indicatorsSchema = () =>
  z
    .array(
      z.object({
        document: z
          .record(z.string(), z.unknown())
          .describe('The source document of the threat indicator.'),
        days_before_run: z
          .number()
          .int()
          .min(0)
          .max(3650)
          .optional()
          .describe('The age of the indicator at the run, in days. The default is 1.'),
      })
    )
    .max(100)
    .describe('Only for indicator match rules: the threat indicator documents.');

export const toEvents = (events: Array<Record<string, unknown>>): RuleTestEvent[] =>
  events.map((event) => ({ _source: event }));

export const toIndicators = (
  indicators: Array<{ document: Record<string, unknown>; days_before_run?: number }> | undefined
): RuleTestIndicator[] | undefined =>
  indicators?.map(({ document, days_before_run: daysBeforeRun }) => ({
    _source: document,
    ...(daysBeforeRun != null ? { days_before_run: daysBeforeRun } : {}),
  }));

export const nameSchema = () => z.string().min(1).max(256);
export const descriptionSchema = () => z.string().max(2000);
export const expectedSchema = () =>
  z.object({
    outcome: z.enum(['alert', 'no_alert']),
    count: z
      .number()
      .int()
      .min(1)
      .max(1000)
      .optional()
      .describe('Optional. The exact number of alerts. Only with the outcome "alert".'),
  });

/** Adds a card, or a new version of the card with the same ID. */
export const saveAttachment = async (
  attachments: AttachmentStateManager,
  { id, type, data, description }: { id: string; type: string; data: object; description: string }
) => {
  const saved = attachments.getAttachmentRecord(id)
    ? await attachments.update(id, { data, description })
    : await attachments.add({ id, type, data, description });
  if (!saved) {
    throw new Error('The card was not saved.');
  }
  return { attachment_id: saved.id, version: saved.current_version };
};
