/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { Reducer } from 'react';
import { fetchStream } from '@kbn/ml-response-stream/client';
import type {
  BulkCreateRuleTestsRequestBody,
  BulkCreateRuleTestsResponse,
  CancelBulkRuleTestsResponse,
  CreateRuleTestRequestBody,
  FindRuleTestsResponse,
  GetBulkRuleTestsStatusResponse,
  GetRuleTestAlertEventsResponse,
  RuleTest,
  RuleTestRunResult,
  RuleTestRunStreamLine,
  RuleTestsBulkRuleFilter,
  RunRuleTestsRequestBody,
  RunRuleTestsResponse,
  SaveRuleTestResultsRequestBody,
  SaveRuleTestResultsResponse,
  SelectBulkRuleTestsRulesResponse,
  StartBulkRuleTestsResponse,
  UpdateRuleTestRequestBody,
} from '../../../../common/api/detection_engine/rule_tests';
import {
  RULE_TEST_URL,
  RULE_TESTS_ALERT_EVENTS_URL,
  RULE_TESTS_BULK_CANCEL_URL,
  RULE_TESTS_BULK_CREATE_URL,
  RULE_TESTS_BULK_SELECT_URL,
  RULE_TESTS_BULK_STATUS_URL,
  RULE_TESTS_BULK_URL,
  RULE_TESTS_RUN_URL,
  RULE_TESTS_SAVE_RESULTS_URL,
  RULE_TESTS_URL,
} from '../../../../common/api/detection_engine/rule_tests';
import { KibanaServices } from '../../../common/lib/kibana';
import * as i18n from '../translations';

const ruleTestUrl = (id: string) => RULE_TEST_URL.replace('{id}', encodeURIComponent(id));

export const fetchRuleTests = (ruleId: string, signal?: AbortSignal) =>
  KibanaServices.get().http.fetch<FindRuleTestsResponse>(RULE_TESTS_URL, {
    method: 'GET',
    version: '1',
    query: { rule_id: ruleId },
    signal,
  });

export const fetchRuleTest = (id: string) =>
  KibanaServices.get().http.fetch<RuleTest>(ruleTestUrl(id), {
    method: 'GET',
    version: '1',
  });

export const createRuleTest = (body: CreateRuleTestRequestBody) =>
  KibanaServices.get().http.fetch<RuleTest>(RULE_TESTS_URL, {
    method: 'POST',
    version: '1',
    body: JSON.stringify(body),
  });

/** Creates many tests of one rule in one request. Each result has the ID or the error. */
export const bulkCreateRuleTests = (body: BulkCreateRuleTestsRequestBody) =>
  KibanaServices.get().http.fetch<BulkCreateRuleTestsResponse>(RULE_TESTS_BULK_CREATE_URL, {
    method: 'POST',
    version: '1',
    body: JSON.stringify(body),
  });

export const updateRuleTest = (id: string, body: UpdateRuleTestRequestBody) =>
  KibanaServices.get().http.fetch<RuleTest>(ruleTestUrl(id), {
    method: 'PUT',
    version: '1',
    body: JSON.stringify(body),
  });

export const deleteRuleTest = (id: string) =>
  KibanaServices.get().http.fetch<void>(ruleTestUrl(id), {
    method: 'DELETE',
    version: '1',
  });

export const runRuleTests = (body: RunRuleTestsRequestBody, signal?: AbortSignal) =>
  KibanaServices.get().http.fetch<RunRuleTestsResponse>(RULE_TESTS_RUN_URL, {
    method: 'POST',
    version: '1',
    body: JSON.stringify(body),
    signal,
  });

/** The calls of a streamed run: a test starts, a test ends. */
export interface RuleTestsStreamListener {
  onTestStart?: (testId: string) => void;
  onTestResult?: (runResult: RuleTestRunResult) => void;
}

/**
 * Runs tests in one request that streams one NDJSON line when each test starts and ends
 * (`fetchStream` of `@kbn/ml-response-stream`). Returns the results and the fingerprint of the
 * run. Throws on an error line, or when the stream ends before the end line. Abort the
 * controller to stop the run: tests that did not start do not run.
 */
export const runRuleTestsStream = async (
  body: RunRuleTestsRequestBody,
  controller: AbortController,
  { onTestStart, onTestResult }: RuleTestsStreamListener = {}
): Promise<RunRuleTestsResponse> => {
  const results: RuleTestRunResult[] = [];
  let startFingerprint: string | undefined;
  for await (const [error, line] of fetchStream<
    RunRuleTestsRequestBody,
    Reducer<RuleTestRunStreamLine[], RuleTestRunStreamLine>
  >(
    KibanaServices.get().http,
    RULE_TESTS_RUN_URL,
    '1',
    { current: controller },
    { ...body, stream: true },
    true
  )) {
    if (error !== null) {
      throw new Error(error);
    }
    if (line?.type === 'start') {
      startFingerprint = line.rule_fingerprint;
    } else if (line?.type === 'test_start' && line.test_id) {
      onTestStart?.(line.test_id);
    } else if (line?.type === 'test_result' && line.result) {
      const runResult: RuleTestRunResult = {
        ...(line.test_id ? { test_id: line.test_id } : {}),
        ...(line.test_version ? { test_version: line.test_version } : {}),
        result: line.result,
      };
      results.push(runResult);
      onTestResult?.(runResult);
    } else if (line?.type === 'error') {
      throw new Error(line.message);
    } else if (line?.type === 'end') {
      const fingerprint = line.rule_fingerprint ?? startFingerprint;
      // One request reads the rule one time, so the start and the end have the same fingerprint.
      if (!fingerprint || fingerprint !== startFingerprint) {
        throw new Error(i18n.RULE_CHANGED_DURING_RUN);
      }
      return { results, rule_fingerprint: fingerprint };
    }
  }
  throw new Error(controller.signal.aborted ? i18n.RUN_STOPPED : i18n.RUN_STREAM_ENDED);
};

export const fetchAlertEvents = (alertId: string) =>
  KibanaServices.get().http.fetch<GetRuleTestAlertEventsResponse>(RULE_TESTS_ALERT_EVENTS_URL, {
    method: 'GET',
    version: '1',
    query: { alert_id: alertId },
  });

/** Stores the results of a run on a changed rule, after the rule is saved with these changes. */
export const saveRuleTestResults = (body: SaveRuleTestResultsRequestBody) =>
  KibanaServices.get().http.fetch<SaveRuleTestResultsResponse>(RULE_TESTS_SAVE_RESULTS_URL, {
    method: 'POST',
    version: '1',
    body: JSON.stringify(body),
  });

/** The rules of a filter that a bulk run runs, for the confirmation. */
export const selectBulkRuleTestsRules = (filter: RuleTestsBulkRuleFilter) =>
  KibanaServices.get().http.fetch<SelectBulkRuleTestsRulesResponse>(RULE_TESTS_BULK_SELECT_URL, {
    method: 'POST',
    version: '1',
    body: JSON.stringify(filter),
  });

export const startBulkRuleTests = (filter: RuleTestsBulkRuleFilter) =>
  KibanaServices.get().http.fetch<StartBulkRuleTestsResponse>(RULE_TESTS_BULK_URL, {
    method: 'POST',
    version: '1',
    body: JSON.stringify(filter),
  });

export const fetchBulkRuleTestsStatus = (signal?: AbortSignal) =>
  KibanaServices.get().http.fetch<GetBulkRuleTestsStatusResponse>(RULE_TESTS_BULK_STATUS_URL, {
    method: 'GET',
    version: '1',
    signal,
  });

export const cancelBulkRuleTests = (executionId: string) =>
  KibanaServices.get().http.fetch<CancelBulkRuleTestsResponse>(RULE_TESTS_BULK_CANCEL_URL, {
    method: 'POST',
    version: '1',
    body: JSON.stringify({ execution_id: executionId }),
  });
