/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@kbn/react-query';
import type {
  CancelBulkRuleTestsResponse,
  RuleTestsBulkRuleFilter,
  StartBulkRuleTestsResponse,
} from '../../../../common/api/detection_engine/rule_tests';
import { RULE_TESTS_BULK_STATUS_URL } from '../../../../common/api/detection_engine/rule_tests';
import { useUserPrivileges } from '../../../common/components/user_privileges';
import { cancelBulkRuleTests, fetchBulkRuleTestsStatus, startBulkRuleTests } from './api';

const BULK_RULE_TESTS_STATUS_QUERY_KEY = ['GET', RULE_TESTS_BULK_STATUS_URL];

/** The status of a running bulk run is read again at this interval. */
const RUNNING_REFETCH_INTERVAL_MS = 5000;

/** The bulk run of rule tests that runs in the current space, or the last one. */
export const useBulkRuleTestsStatusQuery = () => {
  const canReadRules = useUserPrivileges().rulesPrivileges.rules.read;
  return useQuery(
    BULK_RULE_TESTS_STATUS_QUERY_KEY,
    ({ signal }) => fetchBulkRuleTestsStatus(signal),
    {
      enabled: canReadRules,
      refetchOnWindowFocus: false,
      refetchInterval: (response) =>
        response?.run?.status === 'running' ? RUNNING_REFETCH_INTERVAL_MS : false,
    }
  );
};

const useInvalidateBulkRuleTestsStatusQuery = () => {
  const queryClient = useQueryClient();
  return useCallback(
    () => queryClient.invalidateQueries(BULK_RULE_TESTS_STATUS_QUERY_KEY),
    [queryClient]
  );
};

export const useStartBulkRuleTestsMutation = () => {
  const invalidate = useInvalidateBulkRuleTestsStatusQuery();
  return useMutation<StartBulkRuleTestsResponse, Error, RuleTestsBulkRuleFilter>(
    startBulkRuleTests,
    { onSuccess: invalidate }
  );
};

export const useCancelBulkRuleTestsMutation = () => {
  const invalidate = useInvalidateBulkRuleTestsStatusQuery();
  return useMutation<CancelBulkRuleTestsResponse, Error, string>(cancelBulkRuleTests, {
    onSuccess: invalidate,
  });
};
