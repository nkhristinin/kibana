/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { IKibanaResponse } from '@kbn/core/server';
import { transformError } from '@kbn/securitysolution-es-utils';
import { RULES_API_READ } from '@kbn/security-solution-features/constants';
import type { GetBulkRuleTestsStatusResponse } from '../../../../../common/api/detection_engine/rule_tests';
import { RULE_TESTS_BULK_STATUS_URL } from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { getBulkRuleTestsStatus } from '../logic/bulk/bulk_rule_tests_workflow';
import type { WorkflowsManagementApi } from '../logic/maintenance/worker_reviews';
import { createRuleTestsClient } from '../logic/rule_tests_client';

/** The bulk run of rule tests that runs in the current space, or the last one. */
export const getBulkRuleTestsStatusRoute = (
  router: SecuritySolutionPluginRouter,
  getWorkflowsApi: () => WorkflowsManagementApi | undefined
) => {
  router.versioned
    .get({
      access: 'internal',
      path: RULE_TESTS_BULK_STATUS_URL,
      security: {
        authz: {
          requiredPrivileges: [RULES_API_READ],
        },
      },
    })
    .addVersion(
      { version: '1', validate: false },
      async (
        context,
        request,
        response
      ): Promise<IKibanaResponse<GetBulkRuleTestsStatusResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const workflowsApi = getWorkflowsApi();
          if (!workflowsApi) {
            return response.ok({ body: { run: null } });
          }
          const ctx = await context.resolve(['core', 'securitySolution', 'alerting']);
          const body = await getBulkRuleTestsStatus({
            workflowsApi,
            testsClient: createRuleTestsClient(ctx.core.savedObjects.client),
            rulesClient: await ctx.alerting.getRulesClient(),
            request,
            spaceId: ctx.securitySolution.getSpaceId(),
          });
          return response.ok({ body });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
