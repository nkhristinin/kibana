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
import type { UpdateRuleTestResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  RULE_TEST_URL,
  UpdateRuleTestRequestBody,
  UpdateRuleTestRequestParams,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { createRuleTestsClient } from '../logic/rule_tests_client';
import { MAX_RULE_TEST_REQUEST_BYTES, validateRuleTestEvents } from './validate_rule_test_events';

export const updateRuleTestRoute = (router: SecuritySolutionPluginRouter) => {
  router.versioned
    .put({
      access: 'internal',
      path: RULE_TEST_URL,
      security: {
        authz: {
          requiredPrivileges: [RULES_API_ALL],
        },
      },
      options: { body: { maxBytes: MAX_RULE_TEST_REQUEST_BYTES } },
    })
    .addVersion(
      {
        version: '1',
        validate: {
          request: {
            params: buildRouteValidationWithZod(UpdateRuleTestRequestParams),
            body: buildRouteValidationWithZod(UpdateRuleTestRequestBody),
          },
        },
      },
      async (context, request, response): Promise<IKibanaResponse<UpdateRuleTestResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          validateRuleTestEvents(request.body.events, request.body.indicators);
          const { core } = await context.resolve(['core']);
          const test = await createRuleTestsClient(core.savedObjects.client).update(
            request.params.id,
            request.body
          );
          return response.ok({ body: test });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
