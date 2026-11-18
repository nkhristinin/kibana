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
import type { SaveRuleTestResultsResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  RULE_TESTS_SAVE_RESULTS_URL,
  SaveRuleTestResultsRequestBody,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { getRuleByRuleId } from '../../rule_management/logic/detection_rules_client/methods/get_rule_by_rule_id';
import { getRuleFingerprint } from '../logic/changed_rule';
import { createRuleTestsClient } from '../logic/rule_tests_client';
import * as i18n from '../logic/translations';

/**
 * Stores the results of a run on a changed rule after the rule is saved, so the rule edit page
 * does not run the tests a second time. Kibana stores the results only when the saved rule has
 * the detection logic of the run (the same fingerprint), on tests that did not change.
 */
export const saveRuleTestResultsRoute = (router: SecuritySolutionPluginRouter) => {
  router.versioned
    .post({
      access: 'internal',
      path: RULE_TESTS_SAVE_RESULTS_URL,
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
            body: buildRouteValidationWithZod(SaveRuleTestResultsRequestBody),
          },
        },
      },
      async (context, request, response): Promise<IKibanaResponse<SaveRuleTestResultsResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const { rule_id: ruleId, rule_fingerprint: fingerprint, results } = request.body;
          const ctx = await context.resolve(['core', 'alerting']);
          const rule = await getRuleByRuleId({
            rulesClient: await ctx.alerting.getRulesClient(),
            ruleId,
          });
          if (!rule) {
            return siemResponse.error({ statusCode: 404, body: i18n.RULE_NOT_FOUND(ruleId) });
          }
          if (getRuleFingerprint(rule) !== fingerprint) {
            return response.ok({ body: { saved: 0 } });
          }
          const testsClient = createRuleTestsClient(ctx.core.savedObjects.client);
          const stored = await Promise.all(
            results.map(async ({ test_id: testId, test_version: testVersion, result }) => {
              // Without a version, Kibana cannot know that the test did not change since the run.
              if (!testId || !testVersion) {
                return false;
              }
              await testsClient.saveResult(
                testId,
                {
                  ...result,
                  rule_revision: rule.revision,
                  rule_object_id: rule.id,
                  rule_version: rule.version,
                  rule_type: rule.type,
                },
                testVersion
              );
              return true;
            })
          );
          return response.ok({ body: { saved: stored.filter(Boolean).length } });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
