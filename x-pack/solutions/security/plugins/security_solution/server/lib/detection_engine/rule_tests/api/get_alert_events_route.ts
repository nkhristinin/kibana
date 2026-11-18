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
import type { GetRuleTestAlertEventsResponse } from '../../../../../common/api/detection_engine/rule_tests';
import {
  GetRuleTestAlertEventsRequestQuery,
  RULE_TESTS_ALERT_EVENTS_URL,
} from '../../../../../common/api/detection_engine/rule_tests';
import type { SecuritySolutionPluginRouter } from '../../../../types';
import { buildSiemResponse } from '../../routes/utils';
import { getAlertEvents } from '../logic/get_alert_events';

export const getRuleTestAlertEventsRoute = (router: SecuritySolutionPluginRouter) => {
  router.versioned
    .get({
      access: 'internal',
      path: RULE_TESTS_ALERT_EVENTS_URL,
      // The alert and its source events are read as the current user, so Elasticsearch
      // checks read access to the alerts index and to the source indices.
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
            query: buildRouteValidationWithZod(GetRuleTestAlertEventsRequestQuery),
          },
        },
      },
      async (
        context,
        request,
        response
      ): Promise<IKibanaResponse<GetRuleTestAlertEventsResponse>> => {
        const siemResponse = buildSiemResponse(response);
        try {
          const { core, securitySolution } = await context.resolve(['core', 'securitySolution']);
          const { events, indicators, missingDocuments } = await getAlertEvents({
            esClient: core.elasticsearch.client.asCurrentUser,
            spaceId: securitySolution.getSpaceId(),
            alertId: request.query.alert_id,
          });
          return response.ok({
            body: { events, indicators, missing_documents: missingDocuments },
          });
        } catch (err) {
          const error = transformError(err);
          return siemResponse.error({ body: error.message, statusCode: error.statusCode });
        }
      }
    );
};
