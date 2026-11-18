/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { KibanaRequest } from '@kbn/core/server';
import type { SecuritySolutionRequestHandlerContext } from '../../../../types';
import type { RunRulePreviewDeps } from '../../rule_preview/api/preview_rules/run_rule_preview';
import type { RunRuleTestsRequestDeps } from '../logic/run_rule_tests_request';

/** The clients of a run of rule tests, scoped to the user of the request. */
export const getRunRuleTestsDeps = async (
  context: SecuritySolutionRequestHandlerContext,
  request: KibanaRequest,
  previewDeps: RunRulePreviewDeps
): Promise<RunRuleTestsRequestDeps> => {
  const ctx = await context.resolve([
    'core',
    'securitySolution',
    'alerting',
    'actions',
    'licensing',
    'lists',
  ]);
  return {
    previewDeps,
    request,
    spaceId: ctx.securitySolution.getSpaceId(),
    username: ctx.core.security.authc.getCurrentUser()?.username,
    savedObjectsClient: ctx.core.savedObjects.client,
    internalEsClient: ctx.core.elasticsearch.client.asInternalUser,
    currentUserEsClient: ctx.core.elasticsearch.client.asCurrentUser,
    rulesClient: await ctx.alerting.getRulesClient(),
    actionsClient: ctx.actions.getActionsClient(),
    license: ctx.licensing.license,
    uiSettingsClient: ctx.core.uiSettings.client,
    exceptionsClient: ctx.lists?.getExceptionListClient(),
    listClient: ctx.lists?.getListClient(),
  };
};
