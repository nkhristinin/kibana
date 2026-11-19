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
import type { BulkDeleteRuleTestsResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  BulkDeleteRuleTestsRequestBody,
  RULE_TESTS_BULK_DELETE_URL,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { createRuleTestsClient } from '../logic/rule_tests_client';

export const bulkDeleteRuleTestsRoute = (router: SecuritySolutionPluginRouter) => {
  router.versioned
    .post({
      access: 'internal',
      path: RULE_TESTS_BULK_DELETE_URL,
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
            body: buildRouteValidationWithZod(BulkDeleteRuleTestsRequestBody),
          },
        },
      },
      async (context, request, response): Promise<IKibanaResponse<BulkDeleteRuleTestsResponse>> => {
        const siemResponse = buildSiemResponse(response);
        const { ids, rule_id: ruleId } = request.body;
        if (!ids === !ruleId) {
          return siemResponse.error({ statusCode: 400, body: 'Give one of "ids" and "rule_id".' });
        }
        try {
          const { core } = await context.resolve(['core']);
          const ruleTestsClient = createRuleTestsClient(core.savedObjects.client);
          const results = ruleId
            ? await ruleTestsClient.deleteByRuleIds([ruleId])
            : await ruleTestsClient.bulkDelete(ids ?? []);
          const errors = results.flatMap(({ id, error }) =>
            error ? [{ id, error: { status_code: error.statusCode, message: error.message } }] : []
          );
          return response.ok({ body: { deleted: results.length - errors.length, errors } });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
