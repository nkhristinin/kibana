/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback } from 'react';
import { chunk } from 'lodash';
import { useMutation, useQuery, useQueryClient } from '@kbn/react-query';
import type {
  CreateRuleTestRequestBody,
  RuleTest,
  RunRuleTestsResponse,
  UpdateRuleTestRequestBody,
} from '../../../../common/api/detection_engine/rule_tests';
import { RULE_TESTS_URL } from '../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TESTS_PER_RUN } from '../../../../common/detection_engine/rule_tests/constants';
import { useUserPrivileges } from '../../../common/components/user_privileges';
import {
  createRuleTest,
  deleteRuleTest,
  fetchRuleTests,
  runRuleTests,
  updateRuleTest,
} from './api';

const FIND_RULE_TESTS_QUERY_KEY = ['GET', RULE_TESTS_URL];

export const useFindRuleTestsQuery = (ruleId: string | undefined) => {
  const canReadRules = useUserPrivileges().rulesPrivileges.rules.read;
  return useQuery(
    [...FIND_RULE_TESTS_QUERY_KEY, ruleId],
    ({ signal }) => fetchRuleTests(ruleId ?? '', signal),
    {
      enabled: !!ruleId && canReadRules,
      refetchOnWindowFocus: false,
      select: (response) => response.tests,
    }
  );
};

export const useInvalidateFindRuleTestsQuery = () => {
  const queryClient = useQueryClient();
  return useCallback(
    () => queryClient.invalidateQueries(FIND_RULE_TESTS_QUERY_KEY, { refetchType: 'active' }),
    [queryClient]
  );
};

export const useCreateRuleTestMutation = () => {
  const invalidate = useInvalidateFindRuleTestsQuery();
  return useMutation<RuleTest, Error, CreateRuleTestRequestBody>(createRuleTest, {
    onSuccess: invalidate,
  });
};

export const useUpdateRuleTestMutation = () => {
  const invalidate = useInvalidateFindRuleTestsQuery();
  return useMutation<RuleTest, Error, { id: string; body: UpdateRuleTestRequestBody }>(
    ({ id, body }) => updateRuleTest(id, body),
    { onSuccess: invalidate }
  );
};

export const useDeleteRuleTestMutation = () => {
  const invalidate = useInvalidateFindRuleTestsQuery();
  return useMutation<void, Error, string>(deleteRuleTest, { onSuccess: invalidate });
};

/** Runs saved tests of a rule in batches. The server saves the result on each test. */
export const runSavedRuleTests = async (
  ruleId: string,
  testIds: string[]
): Promise<RunRuleTestsResponse['results']> => {
  const results: RunRuleTestsResponse['results'] = [];
  for (const ids of chunk(testIds, MAX_RULE_TESTS_PER_RUN)) {
    const response = await runRuleTests({ rule_id: ruleId, test_ids: ids });
    results.push(...response.results);
  }
  return results;
};
