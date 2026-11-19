/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { KibanaRequest } from '@kbn/core/server';
import type { ProposalsPluginStart } from '@kbn/proposals-plugin/server';
import {
  RULE_TESTS_PROPOSAL_CATEGORY,
  RULE_TESTS_PROPOSAL_KIND_KEY,
  RULE_TESTS_PROPOSAL_ORIGIN,
} from './constants';
import type { RuleTestCase } from './test_case';
import { parseCase } from './test_case';

type ListedProposal = Awaited<
  ReturnType<ReturnType<ProposalsPluginStart['getProposalsService']>['list']>
>['proposals'][number];

/** A proposal of the worker, with the fields of its action input that the worker reads. */
export interface WorkerProposal {
  id: string;
  ruleId: string;
  ruleObjectId: string | undefined;
  expectedRevision: number | undefined;
  isOpen: boolean;
  isPending: boolean;
  isDismissed: boolean;
  createdAt: number;
  cases: RuleTestCase[];
}

/** What the proposals of the worker tell about one rule. */
export interface RuleProposals {
  open: number;
  /** The newest proposal of the worker for the rule, and the revision that it was made for. */
  newest?: { createdAt: number; revision: number | undefined };
  /**
   * The newest dismissed proposal for each revision of the rule: the "skip" mark for a rule
   * without tests. A rule created again can have the same revision, so the time counts too.
   */
  dismissedRevisions: Map<number, number>;
  dismissedCases: RuleTestCase[];
  pending: WorkerProposal[];
}

const PAGE_SIZE = 100;
/** The result window of the proposals index. A space with more proposals is read in part. */
const MAX_PROPOSALS_READ = 10_000;

const toWorkerProposal = (proposal: ListedProposal): WorkerProposal | undefined => {
  const input = proposal.actionInput;
  if (!input || typeof input[RULE_TESTS_PROPOSAL_KIND_KEY] !== 'string') {
    return undefined;
  }
  if (typeof input.rule_id !== 'string') {
    return undefined;
  }
  return {
    id: proposal.id,
    ruleId: input.rule_id,
    ruleObjectId: typeof input.rule_object_id === 'string' ? input.rule_object_id : undefined,
    expectedRevision:
      typeof input.expected_revision === 'number' ? input.expected_revision : undefined,
    isOpen: proposal.status === 'pending' || proposal.status === 'executing',
    isPending: proposal.status === 'pending',
    isDismissed: proposal.decision === 'dismissed',
    createdAt: Date.parse(proposal.createdAt),
    cases: (Array.isArray(input.cases) ? input.cases : []).flatMap((value) => {
      const testCase = parseCase(value);
      return testCase ? [testCase] : [];
    }),
  };
};

/**
 * The proposals of the worker in the space, newest first. One list of the AlertZero proposals of
 * the worker category, kept when the action input has the key of the worker.
 */
export const readWorkerProposals = async ({
  proposals,
  spaceId,
  request,
}: {
  proposals: ProposalsPluginStart;
  spaceId: string;
  request: KibanaRequest;
}): Promise<WorkerProposal[]> => {
  await proposals.getProposalPrivileges().assertCanRead(request);
  const service = proposals.getProposalsService();
  const found: WorkerProposal[] = [];
  for (let from = 0; from < MAX_PROPOSALS_READ; from += PAGE_SIZE) {
    const { proposals: page } = await service.list(
      {
        origin: RULE_TESTS_PROPOSAL_ORIGIN,
        category: RULE_TESTS_PROPOSAL_CATEGORY,
        excludeSuperseded: true,
        excludeExpired: false,
        size: PAGE_SIZE,
        from,
      },
      spaceId,
      request,
      [{ createdAt: { order: 'desc' } }]
    );
    page.forEach((proposal) => {
      const workerProposal = toWorkerProposal(proposal);
      if (workerProposal) {
        found.push(workerProposal);
      }
    });
    if (page.length < PAGE_SIZE) {
      break;
    }
  }
  return found;
};

export const groupProposalsByRule = (
  workerProposals: WorkerProposal[]
): Map<string, RuleProposals> => {
  const byRule = new Map<string, RuleProposals>();
  workerProposals.forEach((proposal) => {
    const summary = byRule.get(proposal.ruleId) ?? {
      open: 0,
      dismissedRevisions: new Map<number, number>(),
      dismissedCases: [],
      pending: [],
    };
    if (proposal.isOpen) {
      summary.open += 1;
    }
    if (proposal.isPending) {
      summary.pending.push(proposal);
    }
    if (proposal.isDismissed) {
      const revision = proposal.expectedRevision;
      if (revision !== undefined) {
        summary.dismissedRevisions.set(
          revision,
          Math.max(proposal.createdAt, summary.dismissedRevisions.get(revision) ?? 0)
        );
      }
      summary.dismissedCases.push(...proposal.cases);
    }
    if (!summary.newest || proposal.createdAt > summary.newest.createdAt) {
      summary.newest = { createdAt: proposal.createdAt, revision: proposal.expectedRevision };
    }
    byRule.set(proposal.ruleId, summary);
  });
  return byRule;
};
