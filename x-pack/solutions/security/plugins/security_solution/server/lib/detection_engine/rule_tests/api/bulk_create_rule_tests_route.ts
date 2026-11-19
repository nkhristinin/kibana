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
import type { BulkCreateRuleTestsResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  BulkCreateRuleTestsRequestBody,
  RULE_TESTS_BULK_CREATE_URL,
} from '../../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TESTS_PER_RULE } from '../../../../../common/detection_engine/rule_tests/constants';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { getRuleByRuleId } from '../../rule_management/logic/detection_rules_client/methods/get_rule_by_rule_id';
import { createRuleTestsClient } from '../logic/rule_tests_client';
import * as i18n from '../logic/translations';
import {
  MAX_RULE_TESTS_BULK_CREATE_REQUEST_BYTES,
  validateRuleTestEvents,
} from './validate_rule_test_events';

export const bulkCreateRuleTestsRoute = (router: SecuritySolutionPluginRouter) => {
  router.versioned
    .post({
      access: 'internal',
      path: RULE_TESTS_BULK_CREATE_URL,
      security: {
        authz: {
          requiredPrivileges: [RULES_API_ALL],
        },
      },
      options: { body: { maxBytes: MAX_RULE_TESTS_BULK_CREATE_REQUEST_BYTES } },
    })
    .addVersion(
      {
        version: '1',
        validate: {
          request: {
            body: buildRouteValidationWithZod(BulkCreateRuleTestsRequestBody),
          },
        },
      },
      async (context, request, response): Promise<IKibanaResponse<BulkCreateRuleTestsResponse>> => {
        const siemResponse = buildSiemResponse(response);
        const { rule_id: ruleId, tests } = request.body;
        try {
          tests.forEach(({ events, indicators }) => validateRuleTestEvents(events, indicators));
          const { core, alerting } = await context.resolve(['core', 'alerting']);
          const rule = await getRuleByRuleId({
            rulesClient: await alerting.getRulesClient(),
            ruleId,
          });
          if (!rule) {
            return siemResponse.error({ statusCode: 404, body: i18n.RULE_NOT_FOUND(ruleId) });
          }
          const ruleTestsClient = createRuleTestsClient(core.savedObjects.client);
          const existing = (await ruleTestsClient.countByRuleIds([ruleId])).get(ruleId) ?? 0;
          if (existing + tests.length > MAX_RULE_TESTS_PER_RULE) {
            return siemResponse.error({
              statusCode: 400,
              body: `A rule can have ${MAX_RULE_TESTS_PER_RULE} tests or less. The rule has ${existing} tests, so you can add ${Math.max(
                0,
                MAX_RULE_TESTS_PER_RULE - existing
              )} more.`,
            });
          }
          const written = await ruleTestsClient.bulkCreate(
            tests.map((props) => ({ props: { ...props, rule_id: ruleId } })),
            { overwrite: false }
          );
          return response.ok({
            body: {
              results: written.map(({ id, error }) =>
                error
                  ? { id, error: { status_code: error.statusCode, message: error.message } }
                  : { id }
              ),
            },
          });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
