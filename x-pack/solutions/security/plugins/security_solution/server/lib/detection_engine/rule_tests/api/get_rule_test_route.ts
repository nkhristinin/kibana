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
import type { GetRuleTestResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  GetRuleTestRequestParams,
  RULE_TEST_URL,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { createRuleTestsClient, toPublicRuleTest } from '../logic/rule_tests_client';

export const getRuleTestRoute = (router: SecuritySolutionPluginRouter) => {
  router.versioned
    .get({
      access: 'internal',
      path: RULE_TEST_URL,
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
            params: buildRouteValidationWithZod(GetRuleTestRequestParams),
          },
        },
      },
      async (context, request, response): Promise<IKibanaResponse<GetRuleTestResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const { core } = await context.resolve(['core']);
          const test = await createRuleTestsClient(core.savedObjects.client).get(request.params.id);
          return response.ok({ body: toPublicRuleTest(test) });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
