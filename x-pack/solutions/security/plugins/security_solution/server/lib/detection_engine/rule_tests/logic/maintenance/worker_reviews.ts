/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { KibanaRequest } from '@kbn/core/server';
import { ExecutionStatus } from '@kbn/workflows';
import type { WorkflowsServerPluginSetup } from '@kbn/workflows-management-plugin/server';
import {
  RULE_MAINTENANCE_REVIEW_CONCURRENCY_PREFIX,
  RULE_MAINTENANCE_REVIEW_RUN_NAME_REVISION,
  RULE_MAINTENANCE_REVIEW_WORKFLOW_ID,
} from './constants';

export type WorkflowsManagementApi = WorkflowsServerPluginSetup['management'];

/** The last finished review of a rule, and the revision of the rule that it checked. */
export interface RuleReview {
  finishedAt: number;
  revision: number | undefined;
}

export interface WorkerReviews {
  /** By `rule_id`. */
  finished: Map<string, RuleReview>;
  /** The `rule_id` of each rule with a review that runs or waits for a decision. */
  active: Set<string>;
}

const PAGE_SIZE = 1000;
/** The result window of the executions index. */
const MAX_PAGES = 10;

const ACTIVE_STATUSES = [
  ExecutionStatus.PENDING,
  ExecutionStatus.WAITING,
  ExecutionStatus.WAITING_FOR_INPUT,
  ExecutionStatus.WAITING_FOR_CHILD,
  ExecutionStatus.RUNNING,
  ExecutionStatus.QUEUED,
];

const toRuleId = (concurrencyGroupKey: string | undefined): string | undefined =>
  concurrencyGroupKey?.startsWith(RULE_MAINTENANCE_REVIEW_CONCURRENCY_PREFIX)
    ? concurrencyGroupKey.slice(RULE_MAINTENANCE_REVIEW_CONCURRENCY_PREFIX.length)
    : undefined;

/**
 * The reviews of the worker, from the execution history of the review workflow. The concurrency
 * key of a review has the `rule_id`, so one search collapsed on the key gives the last finished
 * review of each rule. A review that finds nothing to do writes nothing else: without this
 * record the rule would come back in each run.
 */
export const readWorkerReviews = async ({
  workflowsApi,
  spaceId,
  request,
}: {
  workflowsApi: WorkflowsManagementApi;
  spaceId: string;
  request: KibanaRequest;
}): Promise<WorkerReviews> => {
  const finished = new Map<string, RuleReview>();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { results } = await workflowsApi.getWorkflowExecutions(
      {
        workflowId: RULE_MAINTENANCE_REVIEW_WORKFLOW_ID,
        statuses: [ExecutionStatus.COMPLETED],
        collapse: 'concurrencyGroupKey',
        sortField: 'finishedAt',
        sortOrder: 'desc',
        omitStepRuns: true,
        page,
        size: PAGE_SIZE,
        request,
      },
      spaceId
    );
    results.forEach(({ concurrencyGroupKey, finishedAt, runName }) => {
      const ruleId = toRuleId(concurrencyGroupKey);
      if (ruleId && finishedAt && !finished.has(ruleId)) {
        const revision = runName?.match(RULE_MAINTENANCE_REVIEW_RUN_NAME_REVISION)?.[1];
        finished.set(ruleId, {
          finishedAt: Date.parse(finishedAt),
          revision: revision !== undefined ? Number(revision) : undefined,
        });
      }
    });
    if (results.length < PAGE_SIZE) {
      break;
    }
  }

  const { results: running } = await workflowsApi.getWorkflowExecutions(
    {
      workflowId: RULE_MAINTENANCE_REVIEW_WORKFLOW_ID,
      statuses: ACTIVE_STATUSES,
      collapse: 'concurrencyGroupKey',
      omitStepRuns: true,
      size: PAGE_SIZE,
      request,
    },
    spaceId
  );
  const active = new Set(
    running.flatMap(({ concurrencyGroupKey }) => {
      const ruleId = toRuleId(concurrencyGroupKey);
      return ruleId ? [ruleId] : [];
    })
  );
  return { finished, active };
};
