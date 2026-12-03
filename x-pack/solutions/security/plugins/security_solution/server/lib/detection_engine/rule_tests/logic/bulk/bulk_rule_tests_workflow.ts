/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { KibanaRequest } from '@kbn/core/server';
import type { RulesClient } from '@kbn/alerting-plugin/server';
import { z, lazySchema } from '@kbn/zod/v4';
import type { WorkflowExecutionListItemDto } from '@kbn/workflows';
import { ExecutionStatus, NonTerminalExecutionStatuses } from '@kbn/workflows';
import { SECURITY_BULK_RULE_TESTS_WORKFLOW_ID } from '@kbn/workflows/managed';
import { GLOBAL_WORKFLOW_SPACE_ID } from '@kbn/workflows/server';
import type { WorkflowsExtensionsServerPluginStart } from '@kbn/workflows-extensions/server';
import type {
  CancelBulkRuleTestsResponse,
  GetBulkRuleTestsStatusResponse,
  RuleTestsBulkFailedRule,
  RuleTestsBulkCounts,
  RuleTestsBulkRuleFilter,
  RuleTestsBulkRun,
  StartBulkRuleTestsResponse,
} from '../../../../../../common/api/detection_engine/rule_tests';
import {
  RunBulkRuleTestsBatchResponse,
  SelectBulkRuleTestsRulesResponse,
} from '../../../../../../common/api/detection_engine/rule_tests';
import type { SecurityManagedWorkflowsClient } from '../../../../../workflows/managed_workflows';
import { findRules } from '../../../rule_management/logic/search/find_rules';
import { initSecurityManagedWorkflowsClient } from '../../../../../workflows/managed_workflows';
import type { WorkflowsManagementApi } from '../maintenance/worker_reviews';
import type { RuleTestsClient } from '../rule_tests_client';

/** The step IDs of `bulk_rule_tests.yaml`. */
const SELECT_STEP_ID = 'select_rules';
const BATCH_STEP_ID = 'run_batch';
const REQUEST_STEP_TYPE = 'kibana.request';

/** 200 batches with 3 attempts each, and the select step. */
const MAX_STEP_EXECUTIONS = 1000;

const STATUSES_OF_RUNS = Object.values(ExecutionStatus).filter(
  (status) => status !== ExecutionStatus.SKIPPED
);

const BatchInput = lazySchema(() =>
  z.object({ body: z.object({ rule_ids: z.array(z.string()).min(1) }) })
);

/** Installs the workflow once, in the global space. Each space runs it with its own executions. */
export const installBulkRuleTestsWorkflow = async (
  managedWorkflowsClient: SecurityManagedWorkflowsClient
): Promise<void> => {
  await managedWorkflowsClient.install(SECURITY_BULK_RULE_TESTS_WORKFLOW_ID, {
    spaceId: GLOBAL_WORKFLOW_SPACE_ID,
  });
};

const findLatestExecution = async ({
  workflowsApi,
  request,
  spaceId,
  statuses,
}: {
  workflowsApi: WorkflowsManagementApi;
  request: KibanaRequest;
  spaceId: string;
  statuses: ExecutionStatus[];
}): Promise<WorkflowExecutionListItemDto | undefined> => {
  const { results } = await workflowsApi.getWorkflowExecutions(
    {
      workflowId: SECURITY_BULK_RULE_TESTS_WORKFLOW_ID,
      statuses,
      sortField: 'createdAt',
      sortOrder: 'desc',
      omitStepRuns: true,
      size: 1,
      request,
    },
    spaceId
  );
  return results[0];
};

/**
 * Starts a bulk run in the space, with the identity of the user of the request. With a run that
 * did not end, it returns that run and does not start a second one.
 */
export const startBulkRuleTests = async ({
  workflowsExtensions,
  workflowsApi,
  request,
  spaceId,
  filter,
}: {
  workflowsExtensions: WorkflowsExtensionsServerPluginStart;
  workflowsApi: WorkflowsManagementApi;
  request: KibanaRequest;
  spaceId: string;
  filter: RuleTestsBulkRuleFilter;
}): Promise<StartBulkRuleTestsResponse> => {
  const findRunning = () =>
    findLatestExecution({
      workflowsApi,
      request,
      spaceId,
      statuses: [...NonTerminalExecutionStatuses],
    });
  const running = await findRunning();
  if (running) {
    return { execution_id: running.id, already_running: true };
  }

  const managedWorkflowsClient = await initSecurityManagedWorkflowsClient(workflowsExtensions);
  const executionId = await managedWorkflowsClient.execute(
    request,
    SECURITY_BULK_RULE_TESTS_WORKFLOW_ID,
    { spaceId, inputs: { filter, since: new Date().toISOString() } }
  );

  // Two clicks at the same time: the concurrency key of the workflow drops the second run.
  const execution = await workflowsApi.getWorkflowExecution(executionId, spaceId, {
    omitStepExecutions: true,
    request,
  });
  if (execution?.status === ExecutionStatus.SKIPPED) {
    const other = await findRunning();
    if (other) {
      return { execution_id: other.id, already_running: true };
    }
  }
  return { execution_id: executionId, already_running: false };
};

const toRunStatus = (status: ExecutionStatus): RuleTestsBulkRun['status'] => {
  if (NonTerminalExecutionStatuses.includes(status)) {
    return 'running';
  }
  if (status === ExecutionStatus.COMPLETED) {
    return 'completed';
  }
  if (status === ExecutionStatus.CANCELLED) {
    return 'cancelled';
  }
  return 'failed';
};

interface BatchProgress {
  rules: number;
  /** The batch has a completed attempt. */
  counts: RuleTestsBulkCounts | undefined;
  /** Rules of a completed attempt that were deleted or failed to run. */
  notRun: number;
  failed: boolean;
}

/**
 * The batches of a run, from the step executions of `run_batch`. Each retry attempt has its own
 * step execution. The first `rule_id` of a batch is its key, because a rule is in one batch only.
 */
const readBatches = async ({
  workflowsApi,
  request,
  spaceId,
  executionId,
}: {
  workflowsApi: WorkflowsManagementApi;
  request: KibanaRequest;
  spaceId: string;
  executionId: string;
}): Promise<BatchProgress[]> => {
  const { results } = await workflowsApi.searchStepExecutions(
    {
      workflowId: SECURITY_BULK_RULE_TESTS_WORKFLOW_ID,
      workflowExecutionIds: [executionId],
      stepId: BATCH_STEP_ID,
      stepType: REQUEST_STEP_TYPE,
      sourceIncludes: ['status', 'input.body.rule_ids', 'output'],
      size: MAX_STEP_EXECUTIONS,
      request,
    },
    spaceId
  );
  const batches = new Map<string, BatchProgress>();
  results.forEach(({ status, input, output }) => {
    const parsedInput = BatchInput.safeParse(input);
    if (!parsedInput.success) {
      return;
    }
    const ruleIds = parsedInput.data.body.rule_ids;
    const batch = batches.get(ruleIds[0]) ?? {
      rules: ruleIds.length,
      counts: undefined,
      notRun: 0,
      failed: false,
    };
    const parsedOutput = RunBulkRuleTestsBatchResponse.safeParse(output);
    if (status === ExecutionStatus.COMPLETED && parsedOutput.success) {
      batch.counts = parsedOutput.data.counts;
      batch.notRun = parsedOutput.data.rules.filter(
        (rule) => rule.status === 'not_found' || rule.status === 'error'
      ).length;
      batch.failed = false;
    } else if (status === ExecutionStatus.FAILED && !batch.counts) {
      batch.failed = true;
    }
    batches.set(ruleIds[0], batch);
  });
  return [...batches.values()];
};

const readSelection = async ({
  workflowsApi,
  request,
  spaceId,
  executionId,
}: {
  workflowsApi: WorkflowsManagementApi;
  request: KibanaRequest;
  spaceId: string;
  executionId: string;
}): Promise<{ total: number; skipped: number }> => {
  const { results } = await workflowsApi.searchStepExecutions(
    {
      workflowId: SECURITY_BULK_RULE_TESTS_WORKFLOW_ID,
      workflowExecutionIds: [executionId],
      stepId: SELECT_STEP_ID,
      stepType: REQUEST_STEP_TYPE,
      sourceIncludes: ['status', 'output.total', 'output.skipped'],
      size: 10,
      request,
    },
    spaceId
  );
  const selected = results.find(({ status }) => status === ExecutionStatus.COMPLETED);
  const parsed = SelectBulkRuleTestsRulesResponse.pick({ total: true, skipped: true }).safeParse(
    selected?.output
  );
  return parsed.success ? parsed.data : { total: 0, skipped: 0 };
};

const addCounts = (
  first: Omit<RuleTestsBulkCounts, 'rules'>,
  second: Omit<RuleTestsBulkCounts, 'rules'>
) => ({
  tests: first.tests + second.tests,
  passed: first.passed + second.passed,
  failed: first.failed + second.failed,
  errors: first.errors + second.errors,
});

/** The saved object ID and the name of each rule of the list, so the callout can link to it. */
const withRuleNames = async (
  rulesClient: RulesClient,
  rules: Array<{ ruleId: string; tests: number }>
): Promise<RuleTestsBulkFailedRule[]> => {
  if (rules.length === 0) {
    return [];
  }
  const { data } = await findRules({
    rulesClient,
    // JSON quotes and escapes each value, as a KQL phrase needs.
    filter: `alert.attributes.params.ruleId: (${rules
      .map(({ ruleId }) => JSON.stringify(ruleId))
      .join(' OR ')})`,
    page: 1,
    perPage: rules.length,
    fields: ['name', 'params.ruleId'],
    sortField: undefined,
    sortOrder: undefined,
  });
  const byRuleId = new Map(data.map((rule) => [rule.params.ruleId, rule]));
  return rules.map(({ ruleId, tests }) => {
    const rule = byRuleId.get(ruleId);
    return { rule_id: ruleId, tests, ...(rule ? { id: rule.id, name: rule.name } : {}) };
  });
};

/**
 * The last bulk run of the space, from its workflow execution and step executions. During the
 * run, and after a cancel or a failure, the stored results of tests since the start give the
 * progress of each rule. After a completed run, the responses of the batches give the counts.
 * The stored results since the start also give the rules with tests that failed or did not run.
 */
export const getBulkRuleTestsStatus = async ({
  workflowsApi,
  testsClient,
  rulesClient,
  request,
  spaceId,
}: {
  workflowsApi: WorkflowsManagementApi;
  testsClient: RuleTestsClient;
  rulesClient: RulesClient;
  request: KibanaRequest;
  spaceId: string;
}): Promise<GetBulkRuleTestsStatusResponse> => {
  const execution = await findLatestExecution({
    workflowsApi,
    request,
    spaceId,
    statuses: STATUSES_OF_RUNS,
  });
  if (!execution) {
    return { run: null };
  }
  const status = toRunStatus(execution.status);
  const stepParams = { workflowsApi, request, spaceId, executionId: execution.id };
  const [selection, batches, since] = await Promise.all([
    readSelection(stepParams),
    readBatches(stepParams),
    testsClient.countResultsSince(execution.startedAt),
  ]);

  const done = batches.reduce(
    (total, { counts }) =>
      counts ? { rules: total.rules + counts.rules, ...addCounts(total, counts) } : total,
    { rules: 0, tests: 0, passed: 0, failed: 0, errors: 0 }
  );
  const notRun = batches.reduce(
    (total, batch) => total + (batch.failed ? batch.rules : batch.notRun),
    0
  );

  // A batch that did not end (it runs, or the run was cancelled or failed) has no response.
  let progress = done;
  if (status !== 'completed' && since.tests > done.tests) {
    progress = { ...since, rules: Math.min(since.rules, selection.total) };
  }
  const failedRules = await withRuleNames(rulesClient, since.notPassedRules);

  return {
    run: {
      execution_id: execution.id,
      status,
      started_at: execution.startedAt,
      ...(status !== 'running' && execution.finishedAt
        ? { finished_at: execution.finishedAt }
        : {}),
      ...(execution.executedBy ? { started_by: execution.executedBy } : {}),
      rules_total: selection.total,
      rules_skipped: selection.skipped,
      rules_done: progress.rules,
      rules_not_run: status === 'running' ? notRun : Math.max(0, selection.total - progress.rules),
      tests: progress.tests,
      passed: progress.passed,
      failed: progress.failed,
      errors: progress.errors,
      ...(execution.error ? { error: execution.error.message } : {}),
      failed_rules: failedRules,
      failed_rules_total: since.notPassedRulesTotal,
    },
  };
};

/** Cancels the bulk run with this execution ID, if it is a bulk run of the space that did not end. */
export const cancelBulkRuleTests = async ({
  workflowsApi,
  request,
  spaceId,
  executionId,
}: {
  workflowsApi: WorkflowsManagementApi;
  request: KibanaRequest;
  spaceId: string;
  executionId: string;
}): Promise<CancelBulkRuleTestsResponse> => {
  const execution = await workflowsApi.getWorkflowExecution(executionId, spaceId, {
    omitStepExecutions: true,
    request,
  });
  if (
    !execution ||
    execution.workflowId !== SECURITY_BULK_RULE_TESTS_WORKFLOW_ID ||
    !NonTerminalExecutionStatuses.includes(execution.status)
  ) {
    return { cancelled: false };
  }
  await workflowsApi.cancelWorkflowExecution(executionId, spaceId, request);
  return { cancelled: true };
};
