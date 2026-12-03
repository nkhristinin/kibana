/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { i18n } from '@kbn/i18n';

const PREFIX = 'xpack.securitySolution.agentBuilder.ruleTestsAttachment';
const DRAFTS_PREFIX = 'xpack.securitySolution.agentBuilder.ruleTestDraftsAttachment';

export const LABEL = i18n.translate(`${PREFIX}.label`, { defaultMessage: 'Rule tests' });

export const SUMMARY = (passed: number, total: number) =>
  i18n.translate(`${PREFIX}.summary`, {
    defaultMessage:
      '{passed} of {total} rule {total, plural, one {test passes} other {tests pass}}',
    values: { passed, total },
  });

export const RUN_PROGRESS = (done: number, total: number) =>
  i18n.translate(`${PREFIX}.runProgress`, {
    defaultMessage: 'Running: {done} of {total}',
    values: { done, total },
  });

export const CHANGED_RULE = i18n.translate(`${PREFIX}.changedRule`, {
  defaultMessage: 'Changed rule, not saved',
});

export const CHANGED_RULE_HELP = i18n.translate(`${PREFIX}.changedRuleHelp`, {
  defaultMessage:
    'The tests ran on the rule in the chat. Kibana does not store these results. Save the rule to run the tests on it.',
});

export const WITH_PROPOSED_EXCEPTION = i18n.translate(`${PREFIX}.withProposedException`, {
  defaultMessage: 'With the proposed exception',
});

export const PROPOSED_EXCEPTION_HELP = (name: string) =>
  i18n.translate(`${PREFIX}.proposedExceptionHelp`, {
    defaultMessage:
      'The tests ran as if the proposed exception "{name}" were saved. Kibana does not store these results.',
    values: { name },
  });

export const OPEN_TESTS_TAB = i18n.translate(`${PREFIX}.openTestsTab`, {
  defaultMessage: 'Open the Tests tab of the rule',
});

export const OPEN_TESTS_TAB_BUTTON = i18n.translate(`${PREFIX}.openTestsTabButton`, {
  defaultMessage: 'Open the Tests tab',
});

export const OPEN_IN_CANVAS = i18n.translate(`${PREFIX}.openInCanvas`, {
  defaultMessage: 'Open in canvas',
});

export const RUN_AGAIN = i18n.translate(`${PREFIX}.runAgain`, { defaultMessage: 'Run again' });

export const RUNNING = i18n.translate(`${PREFIX}.running`, { defaultMessage: 'Running' });

export const RUN_AGAIN_CHANGED_RULE = i18n.translate(`${PREFIX}.runAgainChangedRule`, {
  defaultMessage: 'The rule in the chat is not saved. Ask the agent to run the tests again.',
});

export const NO_TESTS = i18n.translate(`${PREFIX}.noTests`, { defaultMessage: 'No tests ran.' });

export const RULE_NOT_LOADED = i18n.translate(`${PREFIX}.ruleNotLoaded`, {
  defaultMessage: 'The rule cannot be read. It can be deleted, or you have no access to it.',
});

export const DRAFTS_LABEL = i18n.translate(`${DRAFTS_PREFIX}.label`, {
  defaultMessage: 'Proposed rule tests',
});

export const DRAFTS_SUMMARY = (count: number) =>
  i18n.translate(`${DRAFTS_PREFIX}.summary`, {
    defaultMessage:
      '{count} proposed {count, plural, one {test} other {tests}}, not saved. Each one ran on the saved rule.',
    values: { count },
  });

export const SAVE_SELECTED = (count: number) =>
  i18n.translate(`${DRAFTS_PREFIX}.saveSelected`, {
    defaultMessage: 'Save {count} selected {count, plural, one {test} other {tests}}',
    values: { count },
  });

export const SAVING = i18n.translate(`${DRAFTS_PREFIX}.saving`, { defaultMessage: 'Saving' });

export const NOTHING_SELECTED = i18n.translate(`${DRAFTS_PREFIX}.nothingSelected`, {
  defaultMessage: 'Select the drafts to save.',
});

export const TOO_MANY_SELECTED = (freeSlots: number) =>
  i18n.translate(`${DRAFTS_PREFIX}.tooManySelected`, {
    defaultMessage: 'The rule can take {freeSlots} more tests.',
    values: { freeSlots },
  });

export const SELECT_DRAFT = (name: string) =>
  i18n.translate(`${DRAFTS_PREFIX}.selectDraft`, {
    defaultMessage: 'Select the draft "{name}"',
    values: { name },
  });

export const EDIT_DRAFT = i18n.translate(`${DRAFTS_PREFIX}.editDraft`, { defaultMessage: 'Edit' });

export const EDIT_DRAFT_LABEL = (name: string) =>
  i18n.translate(`${DRAFTS_PREFIX}.editDraftLabel`, {
    defaultMessage: 'Edit the draft "{name}" before you save it',
    values: { name },
  });

export const SAVED = i18n.translate(`${DRAFTS_PREFIX}.saved`, { defaultMessage: 'Saved' });

export const OPEN_SAVED_TEST = i18n.translate(`${DRAFTS_PREFIX}.openSavedTest`, {
  defaultMessage: 'Open',
});

export const OPEN_SAVED_TEST_LABEL = (name: string) =>
  i18n.translate(`${DRAFTS_PREFIX}.openSavedTestLabel`, {
    defaultMessage: 'Open the saved test "{name}"',
    values: { name },
  });

export const NOT_RUN = i18n.translate(`${DRAFTS_PREFIX}.notRun`, { defaultMessage: 'Not run' });

export const EVENTS_COUNT = (count: number) =>
  i18n.translate(`${DRAFTS_PREFIX}.eventsCount`, {
    defaultMessage: '{count, plural, one {# event} other {# events}}',
    values: { count },
  });

export const FROM_ALERT = i18n.translate(`${DRAFTS_PREFIX}.fromAlert`, {
  defaultMessage: 'from an alert',
});

export const SAVE_ERROR = i18n.translate(`${DRAFTS_PREFIX}.saveError`, {
  defaultMessage: 'Some drafts were not saved',
});

export const ALL_DRAFTS_SAVED = (count: number) =>
  i18n.translate(`${DRAFTS_PREFIX}.allSaved`, {
    defaultMessage:
      '{count, plural, one {The proposed test is} other {All # proposed tests are}} saved.',
    values: { count },
  });

export const EXISTING_AND_PROPOSED = (existing: number, proposed: number) =>
  i18n.translate(`${DRAFTS_PREFIX}.existingAndProposed`, {
    defaultMessage:
      'The rule has {existing} {existing, plural, one {test} other {tests}}. {proposed} more {proposed, plural, one {is} other {are}} proposed.',
    values: { existing, proposed },
  });

export const EXISTING_AND_PROPOSED_FOR_GAP = (existing: number, proposed: number, gap: string) =>
  i18n.translate(`${DRAFTS_PREFIX}.existingAndProposedForGap`, {
    defaultMessage:
      'The rule has {existing} {existing, plural, one {test} other {tests}}. {proposed} more {proposed, plural, one {is} other {are}} proposed for a gap: {gap}',
    values: { existing, proposed, gap },
  });

export const COVERAGE = i18n.translate(`${DRAFTS_PREFIX}.coverage`, {
  defaultMessage: 'Coverage',
});

export const COVERAGE_CONDITIONS = (covered: number, total: number) =>
  i18n.translate(`${DRAFTS_PREFIX}.coverageConditions`, {
    defaultMessage: 'query conditions {covered} of {total}',
    values: { covered, total },
  });

export const COVERAGE_EXCEPTIONS = (covered: number, total: number) =>
  i18n.translate(`${DRAFTS_PREFIX}.coverageExceptions`, {
    defaultMessage: 'exceptions {covered} of {total}',
    values: { covered, total },
  });

export const COVERAGE_DECISIONS = (covered: number, total: number) =>
  i18n.translate(`${DRAFTS_PREFIX}.coverageDecisions`, {
    defaultMessage: 'decision kinds {covered} of {total}',
    values: { covered, total },
  });

export const NOT_COVERED = (items: string) =>
  i18n.translate(`${DRAFTS_PREFIX}.notCovered`, {
    defaultMessage: 'Not covered: {items}.',
    values: { items },
  });
