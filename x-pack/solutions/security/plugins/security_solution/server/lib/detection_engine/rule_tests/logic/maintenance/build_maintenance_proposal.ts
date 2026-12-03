/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { v4 as uuidv4 } from 'uuid';
import { exceptionEntrySchema } from '@kbn/securitysolution-exceptions-common/workflows';
import type { ExceptionEntryInput } from '@kbn/securitysolution-exceptions-common/workflows';
import type { RuleResponse } from '../../../../../../common/api/detection_engine/model/rule_schema';
import type {
  BuildRuleTestsMaintenanceProposalRequestBody,
  BuildRuleTestsMaintenanceProposalResponse,
  RuleTestEvent,
  RuleTestExceptionItem,
  RuleTestExpected,
  RuleTestResult,
  RuleTestsMaintenanceDraft,
  RuleTestsMaintenanceProposal,
  RuleTestUpdateProps,
} from '../../../../../../common/api/detection_engine/rule_tests';
import { toApiEntries } from '../../../../../../common/detection_engine/rule_exceptions/to_api_entries';
import {
  getRuleTestPath,
  MAX_AI_RULE_TESTS,
} from '../../../../../../common/detection_engine/rule_tests/agent_attachment';
import { MAX_RULE_TESTS_PER_RULE } from '../../../../../../common/detection_engine/rule_tests/constants';
import { getRuleTestFields } from '../../../../../../common/detection_engine/rule_tests/utils';
import { getRuleByRuleId } from '../../../rule_management/logic/detection_rules_client/methods/get_rule_by_rule_id';
import { validateRuleTestEvents } from '../../api/validate_rule_test_events';
import { applyEventOverrides } from '../event_overrides';
import type { RuleExceptionItem } from '../find_exception_matches';
import { loadRuleExceptions } from '../find_exception_matches';
import { getAlertEvents } from '../get_alert_events';
import { getWhy } from '../result_why';
import { createRuleTestsClient } from '../rule_tests_client';
import type { RunRuleTestsRequestDeps } from '../run_rule_tests_request';
import { RuleForTestsNotFoundError, runRuleTestsRequest } from '../run_rule_tests_request';
import { RULE_TESTS_PROPOSAL_KIND_KEY } from './constants';
import type { RuleTestCase } from './test_case';
import { describeCase, getEventsCase, isSameCase, parseCase } from './test_case';

/** Above the soft limit of tests, AI can propose this many drafts for one named gap. */
const MAX_GAP_DRAFTS = 3;
/** The proposal API keeps comments of 8192 characters or less. */
const MAX_COMMENT_LENGTH = 8000;
const MAX_TITLE_LENGTH = 256;

type Proposal = RuleTestsMaintenanceProposal;
type Response = BuildRuleTestsMaintenanceProposalResponse;

const formatExpected = ({ outcome, count }: RuleTestExpected): string => {
  if (outcome === 'no_alert') {
    return 'no alert';
  }
  if (count == null) {
    return 'one alert or more';
  }
  return count === 1 ? 'exactly 1 alert' : `exactly ${count} alerts`;
};

const STATUS_LABEL: Record<RuleTestResult['status'], string> = {
  passed: 'Passed',
  failed: 'Failed',
  error: 'Error',
};

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** "1 test", "3 tests" */
const countTests = (count: number) => (count === 1 ? '1 test' : `${count} tests`);

const toExpected = (outcome: RuleTestExpected['outcome'], count?: number): RuleTestExpected =>
  outcome === 'alert' && count ? { outcome, count } : { outcome };

/** Events as JSON from the AI: one document, an array of documents, or search hits with `_source`. */
const parseEventsJson = (json: string): RuleTestEvent[] => {
  const parsed: unknown = JSON.parse(json);
  const documents = Array.isArray(parsed) ? parsed : [parsed];
  if (documents.length === 0) {
    throw new Error('The events are empty.');
  }
  return documents.map((document) => {
    if (!document || typeof document !== 'object' || Array.isArray(document)) {
      throw new Error('Each event must be a JSON object.');
    }
    const hit = document as { _source?: unknown; _index?: unknown };
    return hit._source && typeof hit._source === 'object'
      ? {
          _source: hit._source as Record<string, unknown>,
          ...(typeof hit._index === 'string' ? { _index: hit._index } : {}),
        }
      : { _source: document as Record<string, unknown> };
  });
};

interface ResolvedDraft extends RuleTestUpdateProps {
  origin?: string;
  testCase: RuleTestCase;
}

const resolveDraft = async (
  deps: RunRuleTestsRequestDeps,
  rule: RuleResponse,
  caseFields: string[],
  draft: RuleTestsMaintenanceDraft
): Promise<ResolvedDraft> => {
  const base = {
    name: draft.name,
    description: draft.description ?? '',
    expected: toExpected(draft.expected_outcome, draft.expected_count),
    ...(draft.origin ? { origin: draft.origin } : {}),
  };
  const overrides = Object.fromEntries(
    (draft.event_overrides ?? []).map(({ field, value }) => [field, value])
  );
  let props: RuleTestUpdateProps;
  if (draft.alert_id) {
    const fromAlert = await getAlertEvents({
      esClient: deps.currentUserEsClient,
      spaceId: deps.spaceId,
      alertId: draft.alert_id,
    });
    if (fromAlert.ruleId !== rule.rule_id) {
      throw new Error(`the alert ${draft.alert_id} is not an alert of this rule.`);
    }
    const hasOverrides = Object.keys(overrides).length > 0;
    props = {
      ...base,
      events: hasOverrides ? applyEventOverrides(fromAlert.events, overrides) : fromAlert.events,
      ...(fromAlert.indicators.length ? { indicators: fromAlert.indicators } : {}),
      // A changed alert event is not the alert any more: the test has no alert link.
      source: hasOverrides ? { type: 'agent' } : { type: 'agent', alert_id: draft.alert_id },
    };
  } else if (draft.events_json) {
    props = { ...base, events: parseEventsJson(draft.events_json), source: { type: 'agent' } };
  } else {
    throw new Error('give the alert_id or the events.');
  }
  validateRuleTestEvents(props.events, props.indicators);
  return { ...props, testCase: getEventsCase(caseFields, props.events) };
};

interface ProposalContext {
  deps: RunRuleTestsRequestDeps;
  rule: RuleResponse;
  exceptionItems: RuleExceptionItem[];
  /** The rule fields and the fields of the exception items of the rule. */
  caseFields: string[];
  body: BuildRuleTestsMaintenanceProposalRequestBody;
  dismissedCases: RuleTestCase[];
  notes: string[];
}

const commonActionInput = (rule: RuleResponse, kind: Proposal['kind'], cases: RuleTestCase[]) => ({
  [RULE_TESTS_PROPOSAL_KIND_KEY]: kind,
  rule_id: rule.rule_id,
  rule_object_id: rule.id,
  expected_revision: rule.revision,
  cases,
});

/** The common start and end of the proposal text, around the section of each kind. */
const composeComment = (
  { deps, rule, body, notes }: ProposalContext,
  sections: string[]
): string => {
  const ruleUrl = `/s/${deps.spaceId}/app/security${getRuleTestPath(rule.id)}`;
  const text = [
    `**Rule:** [${rule.name}](${ruleUrl}) (\`${rule.rule_id}\`, revision ${rule.revision})`,
    ...(body.reasons?.length
      ? ['**Why this rule was picked**', body.reasons.map((reason) => `- ${reason}`).join('\n')]
      : []),
    ...(body.summary ? ['**Summary**', body.summary] : []),
    ...sections,
    ...(body.reasoning ? ['**Reasoning**', body.reasoning] : []),
    ...(notes.length ? ['**Not proposed**', notes.map((note) => `- ${note}`).join('\n')] : []),
  ].join('\n\n');
  return text.length > MAX_COMMENT_LENGTH ? `${text.slice(0, MAX_COMMENT_LENGTH - 1)}…` : text;
};

const toTitle = (title: string | undefined, fallback: string) =>
  (title?.trim() || fallback).slice(0, MAX_TITLE_LENGTH);

const buildAddTests = async (context: ProposalContext): Promise<Proposal | null> => {
  const { deps, rule, body, caseFields, dismissedCases, notes } = context;
  const testsClient = createRuleTestsClient(deps.savedObjectsClient);
  const existing = await testsClient.findByRuleIds([rule.rule_id]);
  const existingCases = existing.map(({ events }) => getEventsCase(caseFields, events));
  // The soft limit keeps the tests of a rule readable for a person. The hard limit is for people.
  const allowed = Math.min(
    Math.max(0, MAX_AI_RULE_TESTS - existing.length) + (body.gap ? MAX_GAP_DRAFTS : 0),
    MAX_RULE_TESTS_PER_RULE - existing.length
  );

  const kept: ResolvedDraft[] = [];
  for (const draft of body.drafts ?? []) {
    const resolved =
      kept.length < allowed
        ? await resolveDraft(deps, rule, caseFields, draft).catch((error: Error) => error)
        : new Error(
            `AI proposals keep a rule at ${MAX_AI_RULE_TESTS} tests or less. The rule has ${countTests(
              existing.length
            )}.`
          );
    const testCase = resolved instanceof Error ? undefined : resolved.testCase;
    if (resolved instanceof Error || !testCase) {
      notes.push(`"${draft.name}": ${resolved instanceof Error ? resolved.message : ''}`);
    } else if (dismissedCases.some((dismissed) => isSameCase(testCase, dismissed))) {
      notes.push(
        `"${draft.name}": a dismissed proposal had this case (${describeCase(testCase)}).`
      );
    } else if (existingCases.some((known) => isSameCase(testCase, known))) {
      notes.push(`"${draft.name}": a test of the rule has this case (${describeCase(testCase)}).`);
    } else if (kept.some((other) => isSameCase(testCase, other.testCase))) {
      notes.push(`"${draft.name}": another draft has this case.`);
    } else {
      kept.push(resolved);
    }
  }
  if (kept.length === 0) {
    return null;
  }

  // The proof: each draft runs on the saved rule (one run, shared temporary indices).
  const { results } = await runRuleTestsRequest(
    deps,
    { rule_id: rule.rule_id },
    {},
    {
      drafts: kept.map(({ expected, events, indicators }) => ({ expected, events, indicators })),
    }
  );
  const tests = kept.map(({ testCase: _case, origin: _origin, ...props }) => props);
  const rows = kept.map((draft, position) => {
    const result = results[position]?.result;
    return `| ${cell(draft.name)} | ${formatExpected(draft.expected)} | ${
      result ? STATUS_LABEL[result.status] : 'Not run'
    } | ${cell(draft.origin ?? '')} |`;
  });
  const failed = kept.filter((_, position) => results[position]?.result.status !== 'passed');

  const drafts = kept.map(({ testCase: _case, ...draft }, position) => {
    const result = results[position]?.result;
    return {
      ...draft,
      draft_id: uuidv4(),
      ...(result
        ? { result: { status: result.status, reason: result.reason, why: getWhy(result) } }
        : {}),
      ...(result && result.status !== 'passed'
        ? {
            warning:
              draft.expected.outcome === 'no_alert' && draft.source.alert_id
                ? 'The rule still alerts on this false positive. Save the test to keep the decision of the analyst: it fails until an exception or a query change removes this event.'
                : 'This draft fails on the saved rule. Check the events and the expected result.',
          }
        : {}),
    };
  });

  return {
    kind: 'add_tests',
    title: toTitle(body.title, `Add ${countTests(kept.length)} to ${rule.name}`),
    comment: composeComment(context, [
      `**Proposed tests**\nThe rule has ${countTests(existing.length)}. Proposed: ${countTests(
        kept.length
      )}${
        body.gap ? ` for a gap: ${body.gap.trim().replace(/\.$/, '')}` : ''
      }.\n\n| Test | The rule should | Run on the saved rule | From |\n|---|---|---|---|\n${rows.join(
        '\n'
      )}`,
      ...(failed.length
        ? [
            `**Failed drafts**\n${failed
              .map(
                ({ name }) =>
                  `- "${name}" fails on the saved rule. Saved, it shows the gap until the rule or an exception changes.`
              )
              .join('\n')}`,
          ]
        : []),
      `**On approval**\nApproving saves ${countTests(kept.length)} and runs ${
        kept.length === 1 ? 'it' : 'them'
      }. The rule does not change. You can change or delete a test in the Tests tab of the rule. If you dismiss, the worker does not propose these cases again.`,
    ]),
    impact: 'low',
    confidence: body.confidence ?? 'medium',
    action_input: {
      ...commonActionInput(
        rule,
        'add_tests',
        kept.map(({ testCase }) => testCase)
      ),
      tests,
    },
    drafts_card: {
      attachmentLabel: `Proposed rule tests: ${rule.name}`,
      rule_id: rule.rule_id,
      rule_object_id: rule.id,
      rule_name: rule.name,
      drafts,
      free_slots: Math.max(0, MAX_RULE_TESTS_PER_RULE - existing.length),
      existing_tests: existing.length,
      ...(body.gap ? { gap: body.gap } : {}),
    },
  };
};

const buildUpdateTest = async (context: ProposalContext): Promise<Proposal | null> => {
  const { deps, rule, body, caseFields, dismissedCases, notes } = context;
  if (!body.test_id) {
    notes.push('The review gave no test to change.');
    return null;
  }
  const testsClient = createRuleTestsClient(deps.savedObjectsClient);
  const test = await testsClient.get(body.test_id).catch(() => undefined);
  if (!test || test.rule_id !== rule.rule_id) {
    notes.push(`The test ${body.test_id} is not a test of this rule.`);
    return null;
  }
  const changedOutcome =
    body.test_expected_outcome && body.test_expected_outcome !== 'keep'
      ? body.test_expected_outcome
      : undefined;
  let events = test.events;
  if (body.test_events_json) {
    try {
      events = parseEventsJson(body.test_events_json);
      validateRuleTestEvents(events, test.indicators);
    } catch (error) {
      notes.push(`The changed events of "${test.name}" are not valid: ${error.message}`);
      return null;
    }
  }
  const expected =
    changedOutcome && changedOutcome !== test.expected.outcome
      ? toExpected(changedOutcome)
      : test.expected;
  if (expected === test.expected && events === test.events) {
    notes.push(`The review proposed no change to "${test.name}".`);
    return null;
  }
  const testCase = getEventsCase(caseFields, events);
  if (dismissedCases.some((dismissed) => isSameCase(testCase, dismissed))) {
    notes.push(`"${test.name}": a dismissed proposal had this case (${describeCase(testCase)}).`);
    return null;
  }
  const { results } = await runRuleTestsRequest(deps, {
    rule_id: rule.rule_id,
    draft: { expected, events, indicators: test.indicators },
  });
  const result = results[0]?.result;
  const changes = [
    ...(expected !== test.expected
      ? [`- The rule should: ${formatExpected(test.expected)} → ${formatExpected(expected)}`]
      : []),
    ...(events !== test.events
      ? [`- Events: ${test.events.length} → ${events.length} (written by AI)`]
      : []),
  ];
  return {
    kind: 'update_test',
    title: toTitle(body.title, `Change the test "${test.name}"`),
    comment: composeComment(context, [
      `**Proposed change of the test "${cell(test.name)}"**\n${changes.join('\n')}`,
      `**Proof**\nThe changed test on the saved rule: ${
        result ? `${STATUS_LABEL[result.status]}. ${result.reason}` : 'not run.'
      }`,
      '**On approval**\nApproving changes the test and runs it. The rule does not change.',
    ]),
    impact: expected !== test.expected ? 'medium' : 'low',
    confidence: body.confidence ?? 'medium',
    action_input: {
      ...commonActionInput(rule, 'update_test', [testCase]),
      test_id: test.id,
      test: {
        name: test.name,
        description: test.description ?? '',
        expected,
        events,
        ...(test.indicators ? { indicators: test.indicators } : {}),
        source: events !== test.events ? { type: 'agent' } : test.source,
      },
    },
  };
};

const buildRemoveTests = async (context: ProposalContext): Promise<Proposal | null> => {
  const { deps, rule, body, dismissedCases, notes } = context;
  const summaries = await createRuleTestsClient(deps.savedObjectsClient).findSummariesByRuleId(
    rule.rule_id
  );
  const toRemove = summaries.filter(
    ({ id }) =>
      body.remove_test_ids?.includes(id) &&
      !dismissedCases.some((dismissed) => dismissed.removed_test === id)
  );
  if (toRemove.length === 0) {
    notes.push('No test of the rule to remove, or a dismissed proposal had the same removal.');
    return null;
  }
  return {
    kind: 'remove_tests',
    title: toTitle(body.title, `Remove ${countTests(toRemove.length)} of ${rule.name}`),
    comment: composeComment(context, [
      `**Proposed removal**\nThe rule has ${countTests(summaries.length)}. Remove:\n${toRemove
        .map(({ name, expected }) => `- "${name}" (the rule should: ${formatExpected(expected)})`)
        .join('\n')}`,
      `**On approval**\nApproving deletes ${countTests(
        toRemove.length
      )}. The rule does not change.`,
    ]),
    impact: 'medium',
    confidence: body.confidence ?? 'medium',
    action_input: {
      ...commonActionInput(
        rule,
        'remove_tests',
        toRemove.map(({ id }) => ({ removed_test: id }))
      ),
      test_ids: toRemove.map(({ id }) => id),
    },
  };
};

const buildFixRule = async (context: ProposalContext): Promise<Proposal | null> => {
  const { deps, rule, body, exceptionItems, dismissedCases, notes } = context;
  const entries: ExceptionEntryInput[] = [];
  for (const { value, values, ...entry } of body.exception_entries ?? []) {
    // The AI fills each field of its schema, with "" or [] for the fields that the operator does not take.
    const parsed = exceptionEntrySchema.safeParse({
      ...entry,
      ...(value ? { value } : {}),
      ...(Array.isArray(values) && values.length ? { values } : {}),
    });
    if (!parsed.success) {
      notes.push(`An exception condition is not valid: ${parsed.error.issues[0]?.message ?? ''}`);
      return null;
    }
    entries.push(parsed.data);
  }
  if (entries.length === 0) {
    notes.push('The review proposed an exception with no conditions.');
    return null;
  }
  // The fix replaces a saved item of the rule. An Endpoint item is for all Endpoint rules.
  const saved = exceptionItems.find(({ item }) => item.item_id === body.exception_item_id);
  if (!saved || saved.list.list_type === 'endpoint') {
    notes.push(
      'The review proposed no saved exception item of the rule to replace. The worker does not add new exception items or change Endpoint exceptions.'
    );
    return null;
  }
  const name = body.exception_name?.trim() || saved.item.name;
  const fixCase: RuleTestCase = {
    fixed_exception_item: saved.item.item_id,
    fixed_entries: entries.map((entry) => JSON.stringify(entry)).sort(),
  };
  if (dismissedCases.some((dismissed) => isSameCase(fixCase, dismissed))) {
    notes.push('A dismissed proposal had the same exception.');
    return null;
  }

  // The proof: all tests of the rule run as they are now, and with the proposed exception in place
  // of the saved item. No result is stored: the worker reads only.
  const testsClient = createRuleTestsClient(deps.savedObjectsClient);
  const testIds = (await testsClient.findSummariesByRuleId(rule.rule_id)).map(({ id }) => id);
  const apiEntries = toApiEntries(entries) as RuleTestExceptionItem['entries'];
  const [now, withFix] = await Promise.all([
    runRuleTestsRequest(deps, { rule_id: rule.rule_id, test_ids: testIds, store_results: false }),
    runRuleTestsRequest(deps, {
      rule_id: rule.rule_id,
      test_ids: testIds,
      exception_items: [{ item_id: saved.item.item_id, name, entries: apiEntries }],
    }),
  ]);
  const before = new Map(now.results.map(({ test_id: id, result }) => [id, result]));
  const summaries = await testsClient.findSummariesByRuleId(rule.rule_id);
  const names = new Map(summaries.map(({ id, name: testName }) => [id, testName]));
  const passedBefore = now.results.filter(({ result }) => result.status === 'passed').length;
  const passedAfter = withFix.results.filter(({ result }) => result.status === 'passed').length;
  const rows = withFix.results.map(({ test_id: id, result }) => {
    const current = id ? before.get(id) : undefined;
    return `| ${cell(names.get(id ?? '') ?? id ?? '')} | ${
      current ? STATUS_LABEL[current.status] : 'Not run'
    } | ${STATUS_LABEL[result.status]} |`;
  });
  // The action runs the same tests with the same exception before it changes the item, and
  // changes it only when each test has the same status as here.
  const proofSignature = withFix.results
    .map(({ test_id: id, result }) => `${id}:${result.status};`)
    .join('');
  const describeEntries = entries
    .map(
      ({ field, operator, value, values }) =>
        `${field} ${operator.replace(/_/g, ' ')} ${value ?? (values ?? []).join(', ')}`
    )
    .join('\nAND ');

  return {
    kind: 'fix_rule',
    title: toTitle(body.title, `Fix an exception of ${rule.name}`),
    comment: composeComment(context, [
      `**Proposed exception** (in place of the saved item **${cell(saved.item.name)}**): **${cell(
        name
      )}**\n\`\`\`\n${describeEntries}\n\`\`\``,
      `**Proof**\nWith the proposed exception, ${passedAfter} of ${countTests(
        withFix.results.length
      )} pass. Now ${passedBefore} of ${
        now.results.length
      } pass.\n\n| Test | Now | With the proposed exception |\n|---|---|---|\n${rows.join('\n')}`,
      '**On approval**\nApproving replaces the conditions of the exception item, as you. First the action checks that the rule and the exception item did not change after this proposal, and runs the tests with the proposed exception. It changes the item only when each test has the same result as in this proof. Then the tests run and store their results. If you dismiss, the worker does not propose this exception again.',
    ]),
    impact: 'medium',
    confidence: body.confidence ?? 'medium',
    action_input: {
      ...commonActionInput(rule, 'fix_rule', [fixCase]),
      exception: {
        item_id: saved.item.item_id,
        list_id: saved.item.list_id,
        namespace_type: saved.item.namespace_type,
        item_version: saved.item._version,
        name,
        entries,
        api_entries: apiEntries,
      },
      proof_test_ids: withFix.results.flatMap(({ test_id: id }) => (id ? [id] : [])),
      proof_signature: proofSignature,
      proof_passed: passedAfter,
    },
    exception_card: {
      attachmentLabel: `Proposed exception: ${name}`,
      name,
      description: body.summary ?? '',
      entries,
    },
  };
};

/**
 * Checks the answer of the AI review of one rule and builds its proposal. Nothing is saved.
 * See the route description in `rule_tests.schema.yaml`.
 */
export const buildMaintenanceProposal = async (
  deps: RunRuleTestsRequestDeps,
  body: BuildRuleTestsMaintenanceProposalRequestBody
): Promise<Response> => {
  const rule = await getRuleByRuleId({ rulesClient: deps.rulesClient, ruleId: body.rule_id });
  if (!rule) {
    throw new RuleForTestsNotFoundError(`No rule has the rule_id "${body.rule_id}".`);
  }
  if (rule.revision !== body.rule_revision) {
    return {
      proposal: null,
      notes: ['The rule changed during the review. The next run of the worker checks it again.'],
    };
  }
  // Exception fields are case fields too: an event just outside an exception differs from the
  // event inside it only in a field of the exception item.
  const exceptionItems = deps.exceptionsClient
    ? await loadRuleExceptions({
        rule,
        exceptionsClient: deps.exceptionsClient,
        shouldFilterOutEndpointExceptions:
          await deps.previewDeps.securityRuleTypeOptions.endpointAppContextService.isEndpointExceptionsPerPolicyEnabled(),
      })
    : [];
  const context: ProposalContext = {
    deps,
    rule,
    exceptionItems,
    caseFields: [
      ...new Set([
        ...getRuleTestFields(rule),
        ...exceptionItems.flatMap(({ item }) => item.entries.map(({ field }) => field)),
      ]),
    ],
    body,
    dismissedCases: (body.dismissed_cases ?? []).flatMap((value) => {
      const testCase = parseCase(value);
      return testCase ? [testCase] : [];
    }),
    notes: [],
  };
  const build = {
    none: async () => null,
    add_tests: buildAddTests,
    update_test: buildUpdateTest,
    remove_tests: buildRemoveTests,
    fix_rule: buildFixRule,
  }[body.kind];
  const proposal = await build(context);
  return { proposal, notes: context.notes };
};
