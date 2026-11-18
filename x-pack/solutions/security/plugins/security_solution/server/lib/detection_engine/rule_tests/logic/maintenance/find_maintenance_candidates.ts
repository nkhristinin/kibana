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
  MAX_RESULT_AGE_DAYS,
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
  tests: RuleTestsAggregate;
  proposals: RuleProposals | undefined;
  /** The last check of the rule: a change of a test, a finished review or a proposal. */
  anchor: number;
  aiReasons: string[];
  runReasons: string[];
}

/**
 * The anchor is the newest of: the newest `updated_at` of a test, the last finished review of the
 * worker, and the newest proposal of the worker. The store of a result also changes `updated_at`,
 * so a run after a change counts as a check: a person or the worker saw the results.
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
  const workerAnchor = maxOf(review?.finishedAt, newestProposal?.createdAt);
  // The revision that the last record of the worker saw.
  const seenRevision =
    review && (!newestProposal || review.finishedAt >= newestProposal.createdAt)
      ? review.revision
      : newestProposal?.revision;
  const anchor = maxOf(workerAnchor, tests.newestUpdatedAt) ?? 0;

  const aiReasons: string[] = [];
  if (
    tests.failed > 0 &&
    (workerAnchor === undefined || (tests.newestFailedRunAt ?? 0) > workerAnchor)
  ) {
    aiReasons.push(`${tests.failed} of ${tests.count} tests fail.`);
  }
  if (rule.updated_at > anchor && (seenRevision === undefined || seenRevision !== rule.revision)) {
    aiReasons.push(`The rule changed after the last check. It is now revision ${rule.revision}.`);
  }
  if (newestExceptionChange !== undefined && newestExceptionChange > anchor) {
    aiReasons.push('An exception item of the rule was added or changed after the last check.');
  }

  const runReasons: string[] = [];
  const notRun = tests.count - tests.withResult;
  if (notRun > 0) {
    runReasons.push(notRun === 1 ? '1 test has no result.' : `${notRun} tests have no result.`);
  }
  const resultRevision = [tests.lowestResultRevision, tests.highestResultRevision].find(
    (revision) => revision !== undefined && revision !== rule.revision
  );
  if (resultRevision !== undefined) {
    runReasons.push(
      `A result is for revision ${resultRevision}. The rule is revision ${rule.revision}.`
    );
  }
  if (tests.oldestRunAt !== undefined && rule.created_at > tests.oldestRunAt) {
    runReasons.push(
      'A result is for an earlier rule object with the same rule_id. The rule was deleted and created again after the run.'
    );
  }
  if (tests.oldestRunAt !== undefined && tests.oldestRunAt < now - MAX_RESULT_AGE_DAYS * DAY_MS) {
    runReasons.push(`The oldest result is older than ${MAX_RESULT_AGE_DAYS} days.`);
  }
  return { rule, tests, proposals, anchor, aiReasons, runReasons };
};

/** Tests with no result first, then the oldest result first. */
const runOrder = ({ tests }: RuleState) =>
  tests.withResult < tests.count ? 0 : tests.oldestRunAt ?? 0;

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
 * Selects the rules of the space that the rule tests worker checks in one run. See the route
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
      logger.warn(`Rule tests worker: the proposals were not read: ${error.message}`);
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
      logger.warn(`Rule tests worker: the reviews were not read: ${error.message}`);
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
  // changes. A finished review of the same revision found nothing to propose.
  const withoutTests: RuleTestsMaintenanceCandidate[] = canPropose
    ? rulesWithoutTests
        .filter((rule) => {
          const ruleProposals = proposalsByRule.get(rule.rule_id);
          return (
            !ruleProposals?.pending.length &&
            !ruleProposals?.dismissedRevisions.has(rule.revision) &&
            !reviews.active.has(rule.rule_id) &&
            reviews.finished.get(rule.rule_id)?.revision !== rule.revision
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

  // Part 2: rules with tests, the oldest result first.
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
    .sort((a, b) => runOrder(a) - runOrder(b));

  const oldestAnchor = Math.min(...states.map(({ anchor }) => anchor));
  const newestDecisions = canPropose
    ? await findNewestDecisions({
        esClient,
        spaceId,
        ruleIds: states.map(({ rule }) => rule.rule_id),
        after: Number.isFinite(oldestAnchor) && oldestAnchor > 0 ? toIso(oldestAnchor) : undefined,
      })
    : new Map<string, number>();

  const selected: Array<{
    state: RuleState;
    action: 'run' | 'review';
    reasons: string[];
    newCases: NewDecisionCase[];
  }> = [];
  let reviewCount = 0;
  let decisionChecks = 0;
  // A rule with a running review is skipped: the review runs its tests.
  for (const state of states.filter(({ rule }) => !reviews?.active.has(rule.rule_id))) {
    if (selected.length >= MAX_RULES_WITH_TESTS_PER_RUN) {
      break;
    }
    const { rule, proposals, anchor } = state;
    const canReview =
      canPropose &&
      reviewCount < MAX_AI_REVIEWS_PER_RUN &&
      (proposals?.open ?? 0) < MAX_OPEN_PROPOSALS_PER_RULE;
    const aiReasons = [...state.aiReasons];
    let newCases: NewDecisionCase[] = [];
    const newestDecision = newestDecisions.get(rule.rule_id);
    if (
      canReview &&
      newestDecision !== undefined &&
      newestDecision > anchor &&
      decisionChecks < MAX_DECISION_CHECKS_PER_RUN
    ) {
      decisionChecks += 1;
      const fullRule = await getRuleByRuleId({ rulesClient, ruleId: rule.rule_id });
      if (fullRule) {
        const tests = await testsClient.findByRuleIds([rule.rule_id]);
        newCases = await findNewDecisionCases({
          esClient,
          spaceId,
          rule: fullRule,
          after: toIso(anchor),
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
    if (aiReasons.length && canReview) {
      reviewCount += 1;
      selected.push({ state, action: 'review', reasons: aiReasons, newCases });
    } else if (state.runReasons.length) {
      selected.push({ state, action: 'run', reasons: state.runReasons, newCases: [] });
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

  const oldestRunAt = Math.min(
    ...states.flatMap(({ tests }) => (tests.oldestRunAt !== undefined ? [tests.oldestRunAt] : []))
  );
  return {
    without_tests: withoutTests,
    with_tests: withTests,
    stale_proposals: await findStaleProposals(rulesClient, workerProposals ?? [], enabledRules),
    stats: {
      enabled_rules: rules.length,
      rules_without_tests: rulesWithoutTests.length,
      rules_with_tests: rulesWithTests.length,
      runs: withTests.filter(({ action }) => action === 'run').length,
      reviews: withoutTests.length + reviewCount,
      rules_truncated: truncated,
      proposals_read: workerProposals !== undefined,
      reviews_read: reviews !== undefined,
      ...(Number.isFinite(oldestRunAt) ? { oldest_result_at: toIso(oldestRunAt) } : {}),
    },
  };
};
