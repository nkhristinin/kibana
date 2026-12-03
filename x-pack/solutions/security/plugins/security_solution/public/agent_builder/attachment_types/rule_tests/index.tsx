/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import type { ApplicationStart } from '@kbn/core-application-browser';
import type {
  AttachmentServiceStartContract,
  AttachmentUIDefinition,
} from '@kbn/agent-builder-browser/attachments';
import { ActionButtonType } from '@kbn/agent-builder-browser/attachments';
import { APP_UI_ID, SecurityAgentBuilderAttachments } from '../../../../common/constants';
import { getRuleTestPath } from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { RulePreviewAttachmentSecurityProviders } from '../rule_preview/providers';
import type { RulePreviewAttachmentServices } from '../rule_preview/types';
import type { RuleTestsAttachment } from './rule_tests_inline_content';
import { RuleTestsInlineContent } from './rule_tests_inline_content';
import type { RuleTestDraftsAttachment } from './rule_test_drafts_inline_content';
import { RuleTestDraftsInlineContent } from './rule_test_drafts_inline_content';
import { RuleTestsCanvas } from './rule_tests_canvas';
import * as i18n from './translations';

type SecurityServices = Pick<RulePreviewAttachmentServices, 'getServices' | 'getStore'>;

const createRuleTestsAttachmentDefinition = ({
  application,
  getServices,
  getStore,
}: {
  application: ApplicationStart;
} & SecurityServices): AttachmentUIDefinition<RuleTestsAttachment> => ({
  getLabel: (attachment) => attachment.data.attachmentLabel ?? i18n.LABEL,
  getIcon: () => 'flask',
  renderInlineContent: (props, callbacks) => (
    <RuleTestsInlineContent
      {...props}
      application={application}
      registerActionButtons={callbacks?.registerActionButtons}
    />
  ),
  // "Run again" comes from the card itself. These buttons go in its menu.
  getActionButtons: ({ attachment, openCanvas }) => [
    ...(openCanvas
      ? [
          {
            label: i18n.OPEN_IN_CANVAS,
            icon: 'maximize',
            type: ActionButtonType.SECONDARY,
            handler: openCanvas,
          },
        ]
      : []),
    {
      label: i18n.OPEN_TESTS_TAB_BUTTON,
      icon: 'external',
      type: ActionButtonType.SECONDARY,
      handler: () =>
        application.navigateToApp(APP_UI_ID, {
          path: getRuleTestPath(attachment.data.rule_object_id),
        }),
    },
  ],
  // The canvas is the Tests tab: the user runs, creates and changes tests there.
  canvasHidePreviewBadge: true,
  renderCanvasContent: ({ attachment }) => (
    <RulePreviewAttachmentSecurityProviders getServices={getServices} getStore={getStore}>
      <RuleTestsCanvas ruleObjectId={attachment.data.rule_object_id} />
    </RulePreviewAttachmentSecurityProviders>
  ),
});

const createRuleTestDraftsAttachmentDefinition = ({
  application,
  getServices,
  getStore,
}: {
  application: ApplicationStart;
} & SecurityServices): AttachmentUIDefinition<RuleTestDraftsAttachment> => ({
  getLabel: (attachment) => attachment.data.attachmentLabel ?? i18n.DRAFTS_LABEL,
  getIcon: () => 'flask',
  // The test flyout of "Edit" needs the Security services, the store and React Query.
  renderInlineContent: (props, callbacks) => (
    <RulePreviewAttachmentSecurityProviders getServices={getServices} getStore={getStore}>
      <RuleTestDraftsInlineContent
        {...props}
        application={application}
        registerActionButtons={callbacks?.registerActionButtons}
      />
    </RulePreviewAttachmentSecurityProviders>
  ),
});

export const registerRuleTestsAttachment = ({
  attachments,
  application,
  getServices,
  getStore,
}: {
  attachments: AttachmentServiceStartContract;
  application: ApplicationStart;
} & SecurityServices): void => {
  attachments.addAttachmentType(
    SecurityAgentBuilderAttachments.ruleTests,
    createRuleTestsAttachmentDefinition({ application, getServices, getStore })
  );
  attachments.addAttachmentType(
    SecurityAgentBuilderAttachments.ruleTestDrafts,
    createRuleTestDraftsAttachmentDefinition({ application, getServices, getStore })
  );
};
