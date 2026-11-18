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
import type { FindRuleTestsResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  FindRuleTestsRequestQuery,
  RULE_TESTS_URL,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { createRuleTestsClient } from '../logic/rule_tests_client';

export const findRuleTestsRoute = (router: SecuritySolutionPluginRouter) => {
  router.versioned
    .get({
      access: 'internal',
      path: RULE_TESTS_URL,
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
            query: buildRouteValidationWithZod(FindRuleTestsRequestQuery),
          },
        },
      },
      async (context, request, response): Promise<IKibanaResponse<FindRuleTestsResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const { core } = await context.resolve(['core']);
          const tests = await createRuleTestsClient(core.savedObjects.client).findSummariesByRuleId(
            request.query.rule_id
          );
          return response.ok({ body: { tests, total: tests.length } });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
