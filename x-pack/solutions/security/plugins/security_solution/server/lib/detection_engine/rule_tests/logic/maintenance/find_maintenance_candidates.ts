/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type {
  ElasticsearchClient,
  KibanaRequest,
  Logger,
  SavedObjectsClientContract,
} from '@kbn/core/server';
import type { RulesClient } from '@kbn/alerting-plugin/server';
import type { ProposalsPluginStart } from '@kbn/proposals-plugin/server';
import type { RuleType } from '@kbn/securitysolution-rules';
import type {
  GetRuleTestsMaintenanceCandidatesResponse,
  RuleTestsMaintenanceCandidate,
  RuleTestsMaintenanceStaleProposal,
} from '../../../../../../common/api/detection_engine/rule_tests';
import { isRuleTypeSupportedByTests } from '../../../../../../common/detection_engine/rule_tests/utils';
import { getRuleByRuleId } from '../../../rule_management/logic/detection_rules_client/methods/get_rule_by_rule_id';
import { findRules } from '../../../rule_management/logic/search/find_rules';
import type { RuleTestsAggregate } from '../rule_tests_client';
import { createRuleTestsClient } from '../rule_tests_client';
import { findNewDecisionCases, findNewestDecisions } from './alert_decisions';
import type { NewDecisionCase } from './alert_decisions';
import {
  MAX_AI_REVIEWS_PER_RUN,
  MAX_DECISION_CHECKS_PER_RUN,
  MAX_OPEN_PROPOSALS_PER_RULE,
  MAX_REVIEW_AGE_DAYS,
  MAX_RULES_WITH_TESTS_PER_RUN,
  MAX_RULES_WITHOUT_TESTS_PER_RUN,
} from './constants';
import type { RuleExceptionListRef } from './exception_changes';
import { findNewestExceptionChanges, toExceptionListKey } from './exception_changes';
import { describeCase } from './test_case';
import type { RuleProposals, WorkerProposal } from './worker_proposals';
import { groupProposalsByRule, readWorkerProposals } from './worker_proposals';
import type { WorkerReviews, WorkflowsManagementApi } from './worker_reviews';
import { readWorkerReviews } from './worker_reviews';

export interface MaintenanceCandidatesDeps {
  spaceId: string;
  request: KibanaRequest;
  rulesClient: RulesClient;
  savedObjectsClient: SavedObjectsClientContract;
  /** The client of the current user, for the alerts index. */
  esClient: ElasticsearchClient;
  proposals: ProposalsPluginStart | undefined;
  workflowsApi: WorkflowsManagementApi | undefined;
  logger: Logger;
}

/** An enabled rule with the short fields that the selection reads. Times are in milliseconds. */
interface ShortRule {
  id: string;
  rule_id: string;
  name: string;
  type: RuleType;
  revision: number;
  created_at: number;
  updated_at: number;
  exceptions_list: RuleExceptionListRef[];
}

/** The saved objects result window. A space with more enabled rules is checked on the first page. */
const ENABLED_RULES_PAGE_SIZE = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const findEnabledRules = async (
  rulesClient: RulesClient
): Promise<{ rules: ShortRule[]; truncated: boolean }> => {
  const { data, total } = await findRules({
    rulesClient,
    filter: 'alert.attributes.enabled: true',
    fields: [
      'name',
      'params.ruleId',
      'params.type',
      'params.exceptionsList',
      'revision',
      'createdAt',
      'updatedAt',
    ],
    perPage: ENABLED_RULES_PAGE_SIZE,
    page: 1,
    sortField: undefined,
    sortOrder: undefined,
  });
  return {
    rules: data.map((rule) => ({
      id: rule.id,
      rule_id: rule.params.ruleId,
      name: rule.name,
      type: rule.params.type,
      revision: rule.revision,
      created_at: new Date(rule.createdAt).getTime(),
      updated_at: new Date(rule.updatedAt).getTime(),
      exceptions_list: (rule.params.exceptionsList ?? []).map(
        ({ list_id: listId, namespace_type: namespaceType }) => ({
          list_id: listId,
          namespace_type: namespaceType,
        })
      ),
    })),
    truncated: total > data.length,
  };
};

const maxOf = (...values: Array<number | undefined>): number | undefined => {
  const defined = values.filter((value): value is number => value !== undefined);
  return defined.length ? Math.max(...defined) : undefined;
};

const toIso = (time: number) => new Date(time).toISOString();

/** What the worker knows about a rule with tests before the decisions of its alerts are read. */
interface RuleState {
  rule: ShortRule;
  proposals: RuleProposals | undefined;
  /** The last finished review of the worker, the order of part 2. Undefined: never reviewed. */
  lastReviewAt: number | undefined;
  /** The last check of the rule by the worker: a finished review or a proposal. */
  anchor: number | undefined;
  aiReasons: string[];
  visitReasons: string[];
}

/**
 * The memory of the worker is its own review history and its proposals. A run of tests, by a
 * person or by the worker, does not change them, so the selection does not move when tests run.
 * The anchor is the newest of: the last finished review and the newest proposal of the worker.
 * Without an anchor (never checked), the rule gets a visit, not an AI review.
 */
const getRuleState = ({
  rule,
  tests,
  proposals,
  review,
  newestExceptionChange,
  now,
}: {
  rule: ShortRule;
  tests: RuleTestsAggregate;
  proposals: RuleProposals | undefined;
  review: { finishedAt: number; revision: number | undefined } | undefined;
  newestExceptionChange: number | undefined;
  now: number;
}): RuleState => {
  const newestProposal = proposals?.newest;
  const anchor = maxOf(review?.finishedAt, newestProposal?.createdAt);
  // The revision that the last record of the worker saw.
  const seenRevision =
    review && (!newestProposal || review.finishedAt >= newestProposal.createdAt)
      ? review.revision
      : newestProposal?.revision;

  const aiReasons: string[] = [];
  if (anchor !== undefined) {
    // A delete and create of the rule (a prebuilt upgrade can do it) gives a new rule object.
    if (
      rule.created_at > anchor ||
      (rule.updated_at > anchor && (seenRevision === undefined || seenRevision !== rule.revision))
    ) {
      aiReasons.push(`The rule changed after the last check. It is now revision ${rule.revision}.`);
    }
    if (newestExceptionChange !== undefined && newestExceptionChange > anchor) {
      aiReasons.push('An exception item of the rule was added or changed after the last check.');
    }
    // A run by a person that stored a failed result.
    if (tests.failed > 0 && (tests.newestFailedRunAt ?? 0) > anchor) {
      aiReasons.push(
        tests.failed === 1
          ? 'A run after the last check stored 1 failed test.'
          : `A run after the last check stored ${tests.failed} failed tests.`
      );
    }
  }

  const visitReasons: string[] = [];
  if (review === undefined) {
    visitReasons.push('The worker has not run the tests of this rule yet.');
  } else if (review.finishedAt < now - MAX_REVIEW_AGE_DAYS * DAY_MS) {
    visitReasons.push(`The last check is older than ${MAX_REVIEW_AGE_DAYS} days.`);
  }
  return {
    rule,
    proposals,
    lastReviewAt: review?.finishedAt,
    anchor,
    aiReasons,
    visitReasons,
  };
};

/** Never reviewed rules first (the oldest rule first), then the oldest last review first. */
const reviewOrder = (a: RuleState, b: RuleState) =>
  (a.lastReviewAt ?? -1) - (b.lastReviewAt ?? -1) || a.rule.created_at - b.rule.created_at;

const toCandidateRule = ({ id, rule_id: ruleId, name, type, revision }: ShortRule) => ({
  id,
  rule_id: ruleId,
  name,
  type,
  revision,
});

/** Pending proposals of the worker whose rule was deleted, or changed after the proposal. */
const findStaleProposals = async (
  rulesClient: RulesClient,
  workerProposals: WorkerProposal[],
  enabledRules: Map<string, ShortRule>
): Promise<RuleTestsMaintenanceStaleProposal[]> => {
  const stale: RuleTestsMaintenanceStaleProposal[] = [];
  for (const proposal of workerProposals.filter(({ isPending }) => isPending)) {
    const revision =
      enabledRules.get(proposal.ruleId)?.revision ??
      (await getRuleByRuleId({ rulesClient, ruleId: proposal.ruleId }))?.revision;
    if (revision === undefined) {
      stale.push({
        id: proposal.id,
        rule_id: proposal.ruleId,
        reason: 'The rule was deleted after this proposal was created.',
      });
    } else if (proposal.expectedRevision !== undefined && revision !== proposal.expectedRevision) {
      stale.push({
        id: proposal.id,
        rule_id: proposal.ruleId,
        reason: `The rule changed after this proposal was created. It is now revision ${revision}.`,
      });
    }
  }
  return stale;
};

/**
 * Selects the rules of the space that the rule maintenance worker checks in one run. See the route
 * description in `rule_tests.schema.yaml`. "Nothing to do" is the normal result.
 */
export const findMaintenanceCandidates = async (
  deps: MaintenanceCandidatesDeps,
  now = Date.now()
): Promise<GetRuleTestsMaintenanceCandidatesResponse> => {
  const { rulesClient, savedObjectsClient, esClient, spaceId, request, logger } = deps;
  const testsClient = createRuleTestsClient(savedObjectsClient);

  const readProposals = async (): Promise<WorkerProposal[] | undefined> => {
    if (!deps.proposals) {
      return undefined;
    }
    try {
      return await readWorkerProposals({ proposals: deps.proposals, spaceId, request });
    } catch (error) {
      logger.warn(`Rule maintenance worker: the proposals were not read: ${error.message}`);
      return undefined;
    }
  };
  const readReviews = async (): Promise<WorkerReviews | undefined> => {
    if (!deps.workflowsApi) {
      return undefined;
    }
    try {
      return await readWorkerReviews({ workflowsApi: deps.workflowsApi, spaceId, request });
    } catch (error) {
      logger.warn(`Rule maintenance worker: the reviews were not read: ${error.message}`);
      return undefined;
    }
  };

  const [{ rules, truncated }, aggregates, workerProposals, reviews] = await Promise.all([
    findEnabledRules(rulesClient),
    testsClient.aggregateByRule(),
    readProposals(),
    readReviews(),
  ]);
  // Without its own records the worker cannot know what it proposed or reviewed before, so it
  // only runs tests: an AI review or a proposal could repeat in each run.
  const canPropose = workerProposals !== undefined && reviews !== undefined;
  const proposalsByRule = groupProposalsByRule(workerProposals ?? []);
  const testsByRule = new Map(aggregates.map((aggregate) => [aggregate.ruleId, aggregate]));
  const enabledRules = new Map(rules.map((rule) => [rule.rule_id, rule]));
  const supportedRules = rules.filter(({ type }) => isRuleTypeSupportedByTests(type));
  const rulesWithoutTests = supportedRules.filter(({ rule_id: id }) => !testsByRule.has(id));
  const rulesWithTests = supportedRules.filter(({ rule_id: id }) => testsByRule.has(id));

  // Part 1: rules without tests. A dismissed proposal is the "skip" mark until the revision
  // changes. A finished review of the same revision found nothing to propose. A record of an
  // earlier rule object with the same rule_id does not count: its revision can be the same.
  const withoutTests: RuleTestsMaintenanceCandidate[] = canPropose
    ? rulesWithoutTests
        .filter((rule) => {
          const ruleProposals = proposalsByRule.get(rule.rule_id);
          const dismissedAt = ruleProposals?.dismissedRevisions.get(rule.revision);
          const review = reviews.finished.get(rule.rule_id);
          return (
            !ruleProposals?.pending.length &&
            !(dismissedAt !== undefined && dismissedAt > rule.created_at) &&
            !reviews.active.has(rule.rule_id) &&
            !(review?.revision === rule.revision && review.finishedAt > rule.created_at)
          );
        })
        .sort((a, b) => b.updated_at - a.updated_at)
        .slice(0, MAX_RULES_WITHOUT_TESTS_PER_RUN)
        .map((rule) => ({
          rule: toCandidateRule(rule),
          action: 'review',
          reasons: ['The rule has no tests.'],
          test_ids: [],
          new_cases: [],
          dismissed_cases: proposalsByRule.get(rule.rule_id)?.dismissedCases ?? [],
        }))
    : [];

  // Part 2: rules with tests, the oldest review of the worker first.
  const newestExceptionChanges = await findNewestExceptionChanges(
    savedObjectsClient,
    rulesWithTests.flatMap(({ exceptions_list: lists }) => lists)
  );
  const states = rulesWithTests
    .map((rule) =>
      getRuleState({
        rule,
        tests: testsByRule.get(rule.rule_id) as RuleTestsAggregate,
        proposals: proposalsByRule.get(rule.rule_id),
        review: reviews?.finished.get(rule.rule_id),
        newestExceptionChange: maxOf(
          ...rule.exceptions_list.map((list) =>
            newestExceptionChanges.get(toExceptionListKey(list))
          )
        ),
        now,
      })
    )
    .sort(reviewOrder);

  const anchoredStates = states.filter(({ anchor }) => anchor !== undefined);
  const oldestAnchor = Math.min(...anchoredStates.map(({ anchor }) => anchor as number));
  const newestDecisions =
    canPropose && anchoredStates.length
      ? await findNewestDecisions({
          esClient,
          spaceId,
          ruleIds: anchoredStates.map(({ rule }) => rule.rule_id),
          after: toIso(oldestAnchor),
        })
      : new Map<string, number>();

  const selected: Array<{
    state: RuleState;
    action: 'visit' | 'review';
    reasons: string[];
    newCases: NewDecisionCase[];
  }> = [];
  let reviewCount = 0;
  let decisionChecks = 0;
  // Each selected rule gets a review run, which is the record of the check. Without its own
  // records the worker cannot know what it checked, so it selects nothing. A rule with a
  // running review is skipped: that review runs its tests.
  const eligible = canPropose ? states.filter(({ rule }) => !reviews.active.has(rule.rule_id)) : [];
  for (const state of eligible) {
    if (selected.length >= MAX_RULES_WITH_TESTS_PER_RUN) {
      break;
    }
    const { rule, proposals, anchor } = state;
    const hasAiPlace =
      reviewCount < MAX_AI_REVIEWS_PER_RUN && (proposals?.open ?? 0) < MAX_OPEN_PROPOSALS_PER_RULE;
    const aiReasons = [...state.aiReasons];
    let newCases: NewDecisionCase[] = [];
    const newestDecision = newestDecisions.get(rule.rule_id);
    const hasNewDecisions =
      anchor !== undefined && newestDecision !== undefined && newestDecision > anchor;
    const canCheckDecisions = hasAiPlace && decisionChecks < MAX_DECISION_CHECKS_PER_RUN;
    if (hasNewDecisions && canCheckDecisions) {
      decisionChecks += 1;
      const fullRule = await getRuleByRuleId({ rulesClient, ruleId: rule.rule_id });
      if (fullRule) {
        const tests = await testsClient.findByRuleIds([rule.rule_id]);
        newCases = await findNewDecisionCases({
          esClient,
          spaceId,
          rule: fullRule,
          after: toIso(anchor as number),
          testEvents: tests.map(({ events }) => events),
        });
      }
      if (newCases.length) {
        aiReasons.push(
          `Analysts closed alerts with values of the rule fields that no test has: ${newCases
            .map(
              ({ decision, values }) => `${decision.replace('_', ' ')} (${describeCase(values)})`
            )
            .join('; ')}.`
        );
      }
    }
    // A change waits for an AI place: a visit would be a record of a check and hide the change.
    const changeWaits = aiReasons.length > 0 || (hasNewDecisions && !canCheckDecisions);
    if (aiReasons.length && hasAiPlace) {
      reviewCount += 1;
      selected.push({ state, action: 'review', reasons: aiReasons, newCases });
    } else if (!changeWaits && state.visitReasons.length) {
      selected.push({ state, action: 'visit', reasons: state.visitReasons, newCases: [] });
    }
  }

  const testIds = await testsClient.findIdsByRuleIds(
    selected.map(({ state }) => state.rule.rule_id)
  );
  const withTests: RuleTestsMaintenanceCandidate[] = selected.map(
    ({ state, action, reasons, newCases }) => ({
      rule: toCandidateRule(state.rule),
      action,
      reasons,
      test_ids: testIds.get(state.rule.rule_id) ?? [],
      new_cases: newCases.map((newCase) => ({ ...newCase })),
      dismissed_cases: state.proposals?.dismissedCases ?? [],
    })
  );

  const allReviewed = states.length > 0 && states.every(({ lastReviewAt }) => lastReviewAt);
  return {
    without_tests: withoutTests,
    with_tests: withTests,
    stale_proposals: await findStaleProposals(rulesClient, workerProposals ?? [], enabledRules),
    stats: {
      enabled_rules: rules.length,
      rules_without_tests: rulesWithoutTests.length,
      rules_with_tests: rulesWithTests.length,
      visits: withTests.filter(({ action }) => action === 'visit').length,
      reviews: withoutTests.length + reviewCount,
      rules_truncated: truncated,
      proposals_read: workerProposals !== undefined,
      reviews_read: reviews !== undefined,
      ...(allReviewed ? { oldest_review_at: toIso(states[0].lastReviewAt as number) } : {}),
    },
  };
};
