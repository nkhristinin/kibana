/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { IKibanaResponse } from '@kbn/core/server';
import { transformError } from '@kbn/securitysolution-es-utils';
import { buildRouteValidationWithZod } from '@kbn/zod-helpers/v4';
import { RULES_API_ALL } from '@kbn/security-solution-features/constants';
import type { StartBulkRuleTestsResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  RULE_TESTS_BULK_URL,
  StartBulkRuleTestsRequestBody,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import type { RunRulePreviewDeps } from '../../rule_preview/api/preview_rules/run_rule_preview';
import { startBulkRuleTests } from '../logic/bulk/bulk_rule_tests_workflow';
import type { WorkflowsManagementApi } from '../logic/maintenance/worker_reviews';

/** Starts a bulk run of rule tests in the current space, or returns the run that did not end. */
export const startBulkRuleTestsRoute = (
  router: SecuritySolutionPluginRouter,
  previewDeps: RunRulePreviewDeps,
  getWorkflowsApi: () => WorkflowsManagementApi | undefined
) => {
  router.versioned
    .post({
      access: 'internal',
      path: RULE_TESTS_BULK_URL,
      // The run stores the results of the tests, like the save results route.
      security: {
        authz: {
          requiredPrivileges: [RULES_API_ALL],
        },
      },
    })
    .addVersion(
      {
        version: '1',
        validate: {
          request: {
            body: buildRouteValidationWithZod(StartBulkRuleTestsRequestBody),
          },
        },
      },
      async (context, request, response): Promise<IKibanaResponse<StartBulkRuleTestsResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const workflowsApi = getWorkflowsApi();
          const [, { workflowsExtensions }] = await previewDeps.getStartServices();
          if (!workflowsApi || !workflowsExtensions) {
            return siemResponse.error({
              body: 'Bulk runs of rule tests need the Workflows plugin.',
              statusCode: 501,
            });
          }
          const ctx = await context.resolve(['securitySolution']);
          const body = await startBulkRuleTests({
            workflowsExtensions,
            workflowsApi,
            request,
            spaceId: ctx.securitySolution.getSpaceId(),
            filter: request.body,
          });
          return response.ok({ body });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
