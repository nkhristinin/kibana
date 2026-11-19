/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { IKibanaResponse } from '@kbn/core/server';
import { transformError } from '@kbn/securitysolution-es-utils';
import { buildRouteValidationWithZod } from '@kbn/zod-helpers/v4';
import { RULES_API_READ } from '@kbn/security-solution-features/constants';
import type { BuildRuleTestsMaintenanceProposalResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  BuildRuleTestsMaintenanceProposalRequestBody,
  RULE_TESTS_MAINTENANCE_PROPOSAL_URL,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { routeLimitedConcurrencyTag } from '../../../../utils/route_limited_concurrency_tag';
import { buildSiemResponse } from '../../routes/utils';
import type { RunRulePreviewDeps } from '../../rule_preview/api/preview_rules/run_rule_preview';
import { buildMaintenanceProposal } from '../logic/maintenance/build_maintenance_proposal';
import { getRunRuleTestsDeps } from './get_run_rule_tests_deps';
import { MAX_RULE_TEST_REQUEST_BYTES } from './validate_rule_test_events';

const MAX_ROUTE_CONCURRENCY = 10;

/** Builds the proposal of an AI review of the rule maintenance worker. It runs drafts, so it has the privileges of a run. */
export const buildMaintenanceProposalRoute = (
  router: SecuritySolutionPluginRouter,
  previewDeps: RunRulePreviewDeps
) => {
  router.versioned
    .post({
      access: 'internal',
      path: RULE_TESTS_MAINTENANCE_PROPOSAL_URL,
      security: {
        authz: {
          requiredPrivileges: [RULES_API_READ],
        },
      },
      options: {
        tags: [routeLimitedConcurrencyTag(MAX_ROUTE_CONCURRENCY)],
        body: { maxBytes: MAX_RULE_TEST_REQUEST_BYTES },
      },
    })
    .addVersion(
      {
        version: '1',
        validate: {
          request: {
            body: buildRouteValidationWithZod(BuildRuleTestsMaintenanceProposalRequestBody),
          },
        },
      },
      async (
        context,
        request,
        response
      ): Promise<IKibanaResponse<BuildRuleTestsMaintenanceProposalResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const deps = await getRunRuleTestsDeps(context, request, previewDeps);
          return response.ok({ body: await buildMaintenanceProposal(deps, request.body) });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
