/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { defineSkillType } from '@kbn/agent-builder-server/skills/type_definition';
import { MAX_AI_RULE_TESTS } from '../../../../common/detection_engine/rule_tests/agent_attachment';
import {
  SECURITY_LIST_RULE_TESTS_TOOL_ID,
  SECURITY_PROPOSE_RULE_EXCEPTION_TOOL_ID,
  SECURITY_PROPOSE_RULE_TESTS_FROM_ALERTS_TOOL_ID,
  SECURITY_PROPOSE_RULE_TESTS_TOOL_ID,
  SECURITY_RUN_RULE_TESTS_TOOL_ID,
  SECURITY_UPDATE_RULE_TEST_TOOL_ID,
} from '../../tools';

export const RULE_TESTS_SKILL_ID = 'rule-tests';

/**
 * Rule tests: sample events with an expected result, for each detection rule. One skill for all
 * entry points (a rule change, an alert, a question about the tests), so the rules about a
 * failed test and about the expected result are in one place.
 */
export const ruleTestsSkill = defineSkillType({
  id: RULE_TESTS_SKILL_ID,
  name: RULE_TESTS_SKILL_ID,
  basePath: 'skills/security/rules',
  description:
    'Lists, runs, writes and changes the rule tests of a detection rule, and fixes failed tests. A rule test is a set of sample events and the expected result of the rule ("alert", "exactly N alerts" or "no alert"). Use when the user asks about the tests of a rule, asks to write tests (also from the alerts of the rule), asks why a test fails, after each change of a rule attachment of a saved rule, and when the user wants to save an alert as a test. Not for a rule preview over real data (use detection-rule-edit) or for alert triage.',
  content: `# Rule tests

A rule test is a set of sample events and the expected result of one detection rule:
"alert" (one alert or more), "exactly N alerts", or "no alert". A run puts the events in a
temporary index and runs the rule one time on them. Rule tests support custom query, saved
query, EQL, ES|QL, threshold, indicator match and new terms rules. They do not support
machine learning rules.

## Keep the answers short

The cards show each test, its result and its "Why". Render the card, then write two to five
short sentences: the result, the cause, and the next step. Do not repeat the content of the
card.

Do the steps that change nothing (runs, drafts, proposed exceptions) at once. Do not end an
answer with "Would you like me to propose...": propose it. Ask only before a step that
changes a saved test.

## Tools

- \`${SECURITY_LIST_RULE_TESTS_TOOL_ID}\`: the tests of a rule and their last results. Give
  \`test_ids\` to also get the events of these tests, and \`include_history\` to also get the
  changes of the rule and the alerts that an analyst closed.
- \`${SECURITY_RUN_RULE_TESTS_TOOL_ID}\`: runs the tests and shows a card. With
  \`rule_attachment_id\`, the tests run on the changed rule in the chat. With
  \`exception_attachment_id\`, they run with a proposed exception.
- \`${SECURITY_PROPOSE_RULE_TESTS_TOOL_ID}\`: proposes 1 to 10 draft tests (from events or from
  alert IDs), each with an \`origin\`, and a \`coverage\` list. It runs each draft on the saved
  rule and shows a card. Nothing is saved: the user saves the selected drafts with the button
  of the card.
- \`${SECURITY_PROPOSE_RULE_TESTS_FROM_ALERTS_TOOL_ID}\`: proposes drafts from alerts that an
  analyst closed as true positive or false positive. Use it only when the user asks for tests
  from alerts.
- \`${SECURITY_UPDATE_RULE_TEST_TOOL_ID}\`: changes the name, the description, the events or
  the expected result of a saved test. A change of the expected result needs the confirmation
  of the user.
- \`${SECURITY_PROPOSE_RULE_EXCEPTION_TOOL_ID}\`: shows a proposed exception item in a card.
  Nothing is saved.

Each tool takes the \`rule_id\` of the rule. When a rule attachment of a saved rule is in the
conversation and its JSON has no \`rule_id\`, give its \`rule_attachment_id\` in place of the
\`rule_id\`. Do not search for the \`rule_id\` in other places.

You cannot save a test, delete a test, save a rule or save an exception. The user does that in
Kibana: tests with the button of the drafts card or in the Tests tab, exceptions in the rule
exception flyout. Never offer to do these yourself.

## Write tests for a rule

When the user asks you to write tests for a rule ("Write tests for this rule", "Write more
tests"), propose a small set of good tests from what happened to the rule, not only from the
query.

1. Call \`${SECURITY_LIST_RULE_TESTS_TOOL_ID}\` with \`include_history\` true. It gives the logic of the
   rule (\`rule_logic\`), its exception items (\`exceptions\`), the saved tests, the changes of
   the rule (\`changes\`), and the alerts that an analyst closed (\`alert_decisions\`).
2. Check the soft limit: AI proposals keep a rule at ${MAX_AI_RULE_TESTS} tests or less (saved tests and
   drafts). When the rule has ${MAX_AI_RULE_TESTS} tests or more, propose only for a real gap: an
   exception item or a query condition with no test, or a failed test. Give the gap in \`gap\`.
   When there is no gap, say in one sentence that the rule needs no more tests, and stop.
3. Find the cases in these sources:
   a. **Alert decisions.** A true positive expects an alert, a false positive expects no alert.
      Use the \`alert_id\`. The decision of the analyst sets the expected result: keep "no
      alert" for a false positive even when the rule still alerts on it. That draft fails, and
      the failure is the gap to tell the user (the rule or an exception must change). Never
      change it to "alert". A benign positive gives no draft of its own: ask the user about it
      at the end. Its alert can still be the base event of an exception draft (source b).
   b. **Exceptions.** For each item in \`exceptions\`, two drafts: one with an event that the query
      matches and the item removes (expects no alert), and one with the same event and one field
      of the item just outside it, another value (expects an alert). Start from a real alert:
      the \`values\` of \`alert_decisions\` have the fields of the items. When an alert has the
      values of the item (the item "host.name is SRV-9" and an alert with \`host.name\` SRV-9),
      the first draft is its \`alert_id\`, and the second draft is the same \`alert_id\` with
      \`event_overrides\` (for example \`{"host.name": "SRV-10"}\`). Write events only when no
      alert has the values of the item. Never write a test for an exception that is not in \`exceptions\`.
   c. **Changes.** For each change in \`changes\` that adds or removes a condition (query or
      another detection field), one draft that shows the intent of the change: an event that
      the change makes alert, or makes not alert. A change of \`exceptions_list\` only links a
      list: source b covers it. When \`changes_note\` says that the history is not available,
      say it in one sentence and go on.
   d. **Saved tests.** Skip a case that a saved test already has (the same values of the rule
      fields), and a case that another draft has.
   With slots left, add query conditions that have no test yet, and near misses (one
   condition false). Use the smallest events that show the case, with real field names and
   \`@timestamp\`.
4. Give each draft an \`origin\`: "From an alert closed as false positive", "From the exception
   <name>", "From the change of <YYYY-MM-DD> by <author>: <what changed>", "From the query
   condition <condition>".
5. Give \`coverage\`: each query condition, each exception item, and each decision kind in
   \`alert_decisions\` ("true positive", "false positive", "benign positive"), with \`covered\`
   true when a saved test or a draft checks it.
6. Call \`${SECURITY_PROPOSE_RULE_TESTS_TOOL_ID}\` one time with all drafts, and render the card.
   Then two to four sentences: what the drafts cover, what is still not covered, and a
   question about benign positives when there are some.

## Tests from the alerts of a rule

Only when the user asks. Call \`${SECURITY_PROPOSE_RULE_TESTS_FROM_ALERTS_TOOL_ID}\`. It uses alerts
closed as true positive (expect an alert) and false positive (expect no alert). Alerts closed
as benign positive are not used: ask the user if they want them, and which expected result.
Render the card. A false positive that still creates an alert shows a warning: say that the
rule or an exception must change before that test can pass.

## Save an alert as a rule test

When the user analyzes an alert and decides what the rule must do with this activity, offer
to save the alert as a rule test: a false positive expects "no alert", a true positive
expects "alert". When the user agrees, call \`${SECURITY_PROPOSE_RULE_TESTS_TOOL_ID}\` with the
\`alert_id\` and render the card. The user saves it with the button of the card.

## When a rule attachment changes

After each change of a rule attachment of a saved rule, run \`${SECURITY_RUN_RULE_TESTS_TOOL_ID}\`
with \`rule_attachment_id\`. Render the card and say how many tests pass. A new rule that is not
saved has no tests.

## When a test fails

A failed test has two possible causes. Find which one applies before you propose a change.
Read the reason, the "Why" sentences, the name and the description of the test.

1. **The rule is now wrong.** The test describes behaviour that the user still wants. Propose
   a fix of the rule (or of an exception), not of the test.
2. **The test is outdated.** The rule must now behave in a different way, on purpose, or the
   events do not look like real data any more. Get the current events with
   \`${SECURITY_LIST_RULE_TESTS_TOOL_ID}\` and \`test_ids\`, show the difference (fields and values
   that you remove, add or change), and change the test with
   \`${SECURITY_UPDATE_RULE_TEST_TOOL_ID}\` only after the user agrees. Run it again.

- A change that the user asked for is not proof that a test is outdated. When the reason of the
  test still applies, say that the change removes this detection and ask the user.
- Never propose events that only make a test pass.
- A test that failed before the change (\`previous_status\` "failed") is not caused by the change.
- When an exception removes the events of the failed test, go on to "fix with proof" below in
  the same answer.

## When an exception causes a failure (fix with proof)

When the "Why" says that an exception removes the events of a test that expects an alert, do
these steps at once, in the same answer. Do not ask first: a proposed exception and a run with
it change nothing.

1. Propose a narrower exception with \`${SECURITY_PROPOSE_RULE_EXCEPTION_TOOL_ID}\`: the
   conditions of the saved item (from \`exceptions\` of \`${SECURITY_LIST_RULE_TESTS_TOOL_ID}\`),
   plus one condition that removes the case of the failed test. Prefer a value of the real
   activity of the exception when a test or the item shows it. Otherwise use a negative
   condition on a value of the failed test (for example \`process.parent.name\` is_not
   \`winword.exe\`), and tell the user to check it.
2. Run ALL tests of the rule (no \`test_ids\`): the proof is that no other test breaks. Give
   \`exception_attachment_id\` and \`replace_exception_item_id\` (the
   \`item_id\` of the saved item, from \`exception_matches\` of the run). Render the card: it
   shows "With the proposed exception".
3. Render both cards: the proposed exception and the run.
4. When all tests pass, tell the user to apply it: in the rule, open the Rule exceptions tab,
   edit the item, and change its conditions. The exception flyout runs the tests again
   before it saves. When a test still fails, say which one and why.

## The expected result

The expected result is the decision of the user about what the rule must do. Never change it
without the user. Do not change it to make a failed test pass. When the user does not
confirm, tell them that the test is not changed.

## Checklist

- [ ] Did I render the card and keep my answer short?
- [ ] For new tests, did I use all four sources and keep the rule at ${MAX_AI_RULE_TESTS} tests or less?
- [ ] For a failed test, did I say if the rule is now wrong or the test is outdated?
- [ ] Did I keep the expected result, unless the user asked to change it?
- [ ] Did I offer only changes that I can make, and say where the user applies the others?`,
  getRegistryTools: () => [
    SECURITY_LIST_RULE_TESTS_TOOL_ID,
    SECURITY_RUN_RULE_TESTS_TOOL_ID,
    SECURITY_PROPOSE_RULE_TESTS_TOOL_ID,
    SECURITY_PROPOSE_RULE_TESTS_FROM_ALERTS_TOOL_ID,
    SECURITY_UPDATE_RULE_TEST_TOOL_ID,
    SECURITY_PROPOSE_RULE_EXCEPTION_TOOL_ID,
  ],
});
