/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback } from 'react';
import type {
  RuleCreateProps,
  RuleResponse,
} from '../../../../common/api/detection_engine/model/rule_schema';
import {
  SECURITY_RULE_ATTACHMENT_ID,
  SecurityAgentBuilderAttachments,
} from '../../../../common/constants';
import { useAgentBuilderAvailability } from '../../../agent_builder/hooks/use_agent_builder_availability';
import { useKibana } from '../../../common/lib/kibana';
import { stripServerFields } from '../../common/ai_rule_creation_handler';

/**
 * Opens the AI agent chat with the rule as a rule attachment and a fixed question, the same way
 * as "Add to chat" on the rule page. The question is sent at once.
 */
export const useAskAiAboutRuleTests = (rule: RuleResponse | null | undefined) => {
  const { agentBuilder, aiRuleCreation } = useKibana().services;
  const { isAgentBuilderEnabled, hasValidAgentBuilderLicense } = useAgentBuilderAvailability();
  const isAvailable =
    rule != null &&
    isAgentBuilderEnabled &&
    hasValidAgentBuilderLicense &&
    !!agentBuilder?.openChat;

  /** With `changedRule`, the attachment has the changed rule of a form, linked to the saved rule. */
  const askAi = useCallback(
    (question: string, changedRule?: RuleCreateProps) => {
      if (!rule || !agentBuilder?.openChat) {
        return;
      }
      aiRuleCreation.releaseBind();
      agentBuilder.openChat({
        autoSendInitialMessage: true,
        newConversation: true,
        initialMessage: question,
        attachments: [
          {
            id: SECURITY_RULE_ATTACHMENT_ID,
            type: SecurityAgentBuilderAttachments.rule,
            data: {
              text: JSON.stringify(changedRule ?? stripServerFields(rule)),
              attachmentLabel: rule.name,
            },
            origin: rule.id,
            description: rule.name,
          },
        ],
        sessionTag: 'security',
      });
    },
    [agentBuilder, aiRuleCreation, rule]
  );

  return { isAvailable, askAi };
};
