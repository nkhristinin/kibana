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
import type { SelectBulkRuleTestsRulesResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  RULE_TESTS_BULK_SELECT_URL,
  SelectBulkRuleTestsRulesRequestBody,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { selectBulkRuleTestsRules } from '../logic/bulk/bulk_rule_tests';
import { createRuleTestsClient } from '../logic/rule_tests_client';

/**
 * The rules of a filter that a bulk run runs: rules with tests and a supported rule type. The
 * workflow calls it first, and the confirmation of the rules table calls it for the counts.
 */
export const selectBulkRuleTestsRulesRoute = (router: SecuritySolutionPluginRouter) => {
  router.versioned
    .post({
      access: 'internal',
      path: RULE_TESTS_BULK_SELECT_URL,
      security: {
        authz: {
          requiredPrivileges: [RULES_API_READ],
        },
      },
    })
    .addVersion(
      {
        version: '1',
        validate: {
          request: {
            body: buildRouteValidationWithZod(SelectBulkRuleTestsRulesRequestBody),
          },
        },
      },
      async (
        context,
        request,
        response
      ): Promise<IKibanaResponse<SelectBulkRuleTestsRulesResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const ctx = await context.resolve(['core', 'alerting']);
          const body = await selectBulkRuleTestsRules({
            rulesClient: await ctx.alerting.getRulesClient(),
            testsClient: createRuleTestsClient(ctx.core.savedObjects.client),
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
