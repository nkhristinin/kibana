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
import { streamFactory } from '@kbn/ml-response-stream/server';
import type {
  RuleTestRunStreamLine,
  RunRuleTestsResponse,
} from '../../../../../common/api/detection_engine/rule_tests';
import {
  RULE_TESTS_RUN_URL,
  RunRuleTestsRequestBody,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { routeLimitedConcurrencyTag } from '../../../../utils/route_limited_concurrency_tag';
import { buildSiemResponse } from '../../routes/utils';
import type { RunRulePreviewDeps } from '../../rule_preview/api/preview_rules/run_rule_preview';
import { runRuleTestsRequest } from '../logic/run_rule_tests_request';
import { getRunRuleTestsDeps } from './get_run_rule_tests_deps';
import { MAX_RULE_TEST_REQUEST_BYTES } from './validate_rule_test_events';

const MAX_ROUTE_CONCURRENCY = 10;

type StreamBody = ReturnType<typeof streamFactory>['responseWithHeaders']['body'];

export const runRuleTestsRoute = (
  router: SecuritySolutionPluginRouter,
  previewDeps: RunRulePreviewDeps
) => {
  router.versioned
    .post({
      access: 'internal',
      path: RULE_TESTS_RUN_URL,
      // Same privileges as rule preview. The preview also checks "read" on the preview alerts indices.
      security: {
        authz: {
          requiredPrivileges: [RULES_API_READ],
        },
      },
      options: {
        tags: [routeLimitedConcurrencyTag(MAX_ROUTE_CONCURRENCY)],
        body: { maxBytes: MAX_RULE_TEST_REQUEST_BYTES },
      },
    })
    .addVersion(
      {
        version: '1',
        validate: {
          request: {
            body: buildRouteValidationWithZod(RunRuleTestsRequestBody),
          },
        },
      },
      async (
        context,
        request,
        response
      ): Promise<IKibanaResponse<RunRuleTestsResponse | StreamBody>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const deps = await getRunRuleTestsDeps(context, request, previewDeps);
          if (!request.body.stream) {
            return response.ok({ body: await runRuleTestsRequest(deps, request.body) });
          }

          // NDJSON: one line when the run starts, when each test starts and ends, and at the end.
          const { push, end, responseWithHeaders } = streamFactory<RuleTestRunStreamLine>(
            request.headers,
            previewDeps.logger
          );
          let isCancelled = false;
          request.events.aborted$.subscribe(() => {
            isCancelled = true;
          });
          runRuleTestsRequest(deps, request.body, {
            onRunStart: (start) => push({ type: 'start', ...start }),
            onTestStart: (testId) =>
              push({ type: 'test_start', ...(testId ? { test_id: testId } : {}) }),
            onTestResult: (runResult) => push({ type: 'test_result', ...runResult }),
            isCancelled: () => isCancelled,
          })
            .then(({ rule_fingerprint: ruleFingerprint }) =>
              push({ type: 'end', rule_fingerprint: ruleFingerprint })
            )
            .catch((error) => push({ type: 'error', message: transformError(error).message }))
            .finally(() => end());
          return response.ok(responseWithHeaders);
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
