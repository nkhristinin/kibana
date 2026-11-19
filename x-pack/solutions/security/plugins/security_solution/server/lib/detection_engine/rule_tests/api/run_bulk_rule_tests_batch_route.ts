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
import type { RunBulkRuleTestsBatchResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  RULE_TESTS_BULK_RUN_URL,
  RunBulkRuleTestsBatchRequestBody,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { routeLimitedConcurrencyTag } from '../../../../utils/route_limited_concurrency_tag';
import { buildSiemResponse } from '../../routes/utils';
import type { RunRulePreviewDeps } from '../../rule_preview/api/preview_rules/run_rule_preview';
import { runBulkRuleTestsBatch } from '../logic/bulk/bulk_rule_tests';
import { createRuleTestsClient } from '../logic/rule_tests_client';
import { getRunRuleTestsDeps } from './get_run_rule_tests_deps';

/** One batch request per bulk run is active at a time; this leaves room for a few spaces. */
const MAX_ROUTE_CONCURRENCY = 5;

/** A batch of 100 rules with 100 tests each can take minutes. The workflow step waits 15 minutes. */
const BATCH_IDLE_SOCKET_TIMEOUT_MS = 15 * 60 * 1000;

/** Runs all tests of up to 100 rules for a bulk run. The workflow calls it for each batch. */
export const runBulkRuleTestsBatchRoute = (
  router: SecuritySolutionPluginRouter,
  previewDeps: RunRulePreviewDeps
) => {
  router.versioned
    .post({
      access: 'internal',
      path: RULE_TESTS_BULK_RUN_URL,
      security: {
        authz: {
          requiredPrivileges: [RULES_API_ALL],
        },
      },
      options: {
        tags: [routeLimitedConcurrencyTag(MAX_ROUTE_CONCURRENCY)],
        timeout: { idleSocket: BATCH_IDLE_SOCKET_TIMEOUT_MS },
      },
    })
    .addVersion(
      {
        version: '1',
        validate: {
          request: {
            body: buildRouteValidationWithZod(RunBulkRuleTestsBatchRequestBody),
          },
        },
      },
      async (
        context,
        request,
        response
      ): Promise<IKibanaResponse<RunBulkRuleTestsBatchResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          // A cancel of the workflow aborts the request: the rule that runs stops before its next test.
          let isCancelled = false;
          request.events.aborted$.subscribe(() => {
            isCancelled = true;
          });
          const deps = await getRunRuleTestsDeps(context, request, previewDeps);
          const body = await runBulkRuleTestsBatch(
            deps,
            createRuleTestsClient(deps.savedObjectsClient),
            request.body,
            () => isCancelled
          );
          return response.ok({ body });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
