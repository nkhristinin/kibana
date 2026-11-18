/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { IKibanaResponse } from '@kbn/core/server';
import { transformError } from '@kbn/securitysolution-es-utils';
import { RULES_API_READ } from '@kbn/security-solution-features/constants';
import type { GetFailedRuleTestsByRuleResponse } from '../../../../../common/api/detection_engine/rule_tests';
import { RULE_TESTS_FAILED_BY_RULE_URL } from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { createRuleTestsClient } from '../logic/rule_tests_client';

/** The rules with failed tests, and the number of failed tests of each rule. */
export const getFailedRuleTestsByRuleRoute = (router: SecuritySolutionPluginRouter) => {
  router.versioned
    .get({
      access: 'internal',
      path: RULE_TESTS_FAILED_BY_RULE_URL,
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
      ): Promise<IKibanaResponse<GetFailedRuleTestsByRuleResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const { core } = await context.resolve(['core']);
          const rules = await createRuleTestsClient(
            core.savedObjects.client
          ).countFailedTestsByRule();
          return response.ok({ body: { rules } });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
