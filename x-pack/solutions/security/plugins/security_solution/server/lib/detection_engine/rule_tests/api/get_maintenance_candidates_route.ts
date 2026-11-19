/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { IKibanaResponse } from '@kbn/core/server';
import { transformError } from '@kbn/securitysolution-es-utils';
import { RULES_API_READ } from '@kbn/security-solution-features/constants';
import type { GetRuleTestsMaintenanceCandidatesResponse } from '../../../../../common/api/detection_engine/rule_tests';
import { RULE_TESTS_MAINTENANCE_CANDIDATES_URL } from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import type { RunRulePreviewDeps } from '../../rule_preview/api/preview_rules/run_rule_preview';
import { findMaintenanceCandidates } from '../logic/maintenance/find_maintenance_candidates';
import type { WorkflowsManagementApi } from '../logic/maintenance/worker_reviews';

/** The rules that the AlertZero rule maintenance worker checks in one run. */
export const getMaintenanceCandidatesRoute = (
  router: SecuritySolutionPluginRouter,
  previewDeps: RunRulePreviewDeps,
  getWorkflowsApi: () => WorkflowsManagementApi | undefined
) => {
  router.versioned
    .get({
      access: 'internal',
      path: RULE_TESTS_MAINTENANCE_CANDIDATES_URL,
      // The same privileges as the run route: the worker runs the tests of the rules it selects.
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
      ): Promise<IKibanaResponse<GetRuleTestsMaintenanceCandidatesResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const ctx = await context.resolve(['core', 'securitySolution', 'alerting']);
          const [, { proposals }] = await previewDeps.getStartServices();
          const body = await findMaintenanceCandidates({
            spaceId: ctx.securitySolution.getSpaceId(),
            request,
            rulesClient: await ctx.alerting.getRulesClient(),
            savedObjectsClient: ctx.core.savedObjects.client,
            esClient: ctx.core.elasticsearch.client.asCurrentUser,
            proposals,
            workflowsApi: getWorkflowsApi(),
            logger: previewDeps.logger,
          });
          return response.ok({ body });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
