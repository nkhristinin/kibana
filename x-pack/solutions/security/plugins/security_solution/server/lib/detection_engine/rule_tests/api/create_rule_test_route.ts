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
import type { CreateRuleTestResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  CreateRuleTestRequestBody,
  RULE_TESTS_URL,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { getRuleByRuleId } from '../../rule_management/logic/detection_rules_client/methods/get_rule_by_rule_id';
import { createRuleTestsClient } from '../logic/rule_tests_client';
import * as i18n from '../logic/translations';
import { MAX_RULE_TEST_REQUEST_BYTES, validateRuleTestEvents } from './validate_rule_test_events';

export const createRuleTestRoute = (router: SecuritySolutionPluginRouter) => {
  router.versioned
    .post({
      access: 'internal',
      path: RULE_TESTS_URL,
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
            body: buildRouteValidationWithZod(CreateRuleTestRequestBody),
          },
        },
      },
      async (context, request, response): Promise<IKibanaResponse<CreateRuleTestResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          validateRuleTestEvents(request.body.events, request.body.indicators);
          const { core, alerting } = await context.resolve(['core', 'alerting']);
          const rule = await getRuleByRuleId({
            rulesClient: await alerting.getRulesClient(),
            ruleId: request.body.rule_id,
          });
          if (!rule) {
            return siemResponse.error({
              statusCode: 404,
              body: i18n.RULE_NOT_FOUND(request.body.rule_id),
            });
          }
          const test = await createRuleTestsClient(core.savedObjects.client).create(request.body);
          return response.ok({ body: test });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
