/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { v4 as uuidv4 } from 'uuid';
import { z, lazySchema } from '@kbn/zod/v4';
import { ToolType } from '@kbn/agent-builder-common';
import { ToolResultType } from '@kbn/agent-builder-common/tools/tool_result';
import type { BuiltinToolDefinition, StaticToolRegistration } from '@kbn/agent-builder-server';
import { exceptionEntryOperatorSchema } from '@kbn/securitysolution-exceptions-common/workflows';
import { SecurityAgentBuilderAttachments } from '../../../../common/constants';
import type { RuleTestToolsDeps } from './shared';
import {
  SECURITY_PROPOSE_RULE_EXCEPTION_TOOL_ID,
  SECURITY_RUN_RULE_TESTS_TOOL_ID,
  TAGS,
  errorResult,
  getErrorMessage,
  saveAttachment,
} from './shared';

const proposeRuleExceptionSchema = lazySchema(() =>
  z.object({
    name: z.string().min(1).max(256).describe('The name of the exception item.'),
    description: z
      .string()
      .max(2048)
      .describe('Why the exception exists: the activity that it hides, and why it is safe.'),
    entries: z
      .array(
        z.object({
          field: z.string().min(1).max(1024),
          operator: exceptionEntryOperatorSchema.describe(
            '"is", "is_not", "matches" and "does_not_match" take value. "is_one_of" and "is_not_one_of" take values. "exists" and "does_not_exist" take nothing.'
          ),
          value: z.string().min(1).max(1024).optional(),
          values: z.array(z.string().min(1).max(1024)).min(1).max(100).optional(),
        })
      )
      .min(1)
      .max(20)
      .describe('The conditions. All must match for the exception to remove an event.'),
  })
);

export const proposeRuleExceptionTool = (
  _deps: RuleTestToolsDeps
): StaticToolRegistration<typeof proposeRuleExceptionSchema> => {
  const toolDefinition: BuiltinToolDefinition<typeof proposeRuleExceptionSchema> = {
    id: SECURITY_PROPOSE_RULE_EXCEPTION_TOOL_ID,
    type: ToolType.builtin,
    description: `Shows a proposed rule exception item in a card (a security.exception attachment). Nothing is saved: the user applies the exception in the rule exception flyout of Kibana.

Use it to propose a new exception, or a narrower version of a saved exception item. Then run the rule tests with it: ${SECURITY_RUN_RULE_TESTS_TOOL_ID} with exception_attachment_id (and replace_exception_item_id for a narrower version of a saved item). Render the card with <render_attachment id="..." version="...">.`,
    schema: proposeRuleExceptionSchema,
    tags: TAGS,
    annotations: {
      title: 'Propose a rule exception',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    handler: async ({ name, description, entries }, context) => {
      try {
        const card = await saveAttachment(context.attachments, {
          id: `security-proposed-exception-${uuidv4()}`,
          type: SecurityAgentBuilderAttachments.exception,
          description: `Proposed exception: ${name}`,
          data: { attachmentLabel: `Proposed exception: ${name}`, name, description, entries },
        });
        return {
          results: [
            {
              type: ToolResultType.other,
              data: {
                ...card,
                message: `Render the card. The exception is not saved. To check it, run the tests with exception_attachment_id "${card.attachment_id}".`,
              },
            },
          ],
        };
      } catch (error) {
        return errorResult(`The exception was not proposed: ${getErrorMessage(error)}`);
      }
    },
  };
  return toolDefinition;
};
