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
import type { CancelBulkRuleTestsResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  CancelBulkRuleTestsRequestBody,
  RULE_TESTS_BULK_CANCEL_URL,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { cancelBulkRuleTests } from '../logic/bulk/bulk_rule_tests_workflow';
import type { WorkflowsManagementApi } from '../logic/maintenance/worker_reviews';

/** Cancels a bulk run of rule tests. Stored results stay. */
export const cancelBulkRuleTestsRoute = (
  router: SecuritySolutionPluginRouter,
  getWorkflowsApi: () => WorkflowsManagementApi | undefined
) => {
  router.versioned
    .post({
      access: 'internal',
      path: RULE_TESTS_BULK_CANCEL_URL,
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
            body: buildRouteValidationWithZod(CancelBulkRuleTestsRequestBody),
          },
        },
      },
      async (context, request, response): Promise<IKibanaResponse<CancelBulkRuleTestsResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const workflowsApi = getWorkflowsApi();
          if (!workflowsApi) {
            return response.ok({ body: { cancelled: false } });
          }
          const ctx = await context.resolve(['securitySolution']);
          const body = await cancelBulkRuleTests({
            workflowsApi,
            request,
            spaceId: ctx.securitySolution.getSpaceId(),
            executionId: request.body.execution_id,
          });
          return response.ok({ body });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
