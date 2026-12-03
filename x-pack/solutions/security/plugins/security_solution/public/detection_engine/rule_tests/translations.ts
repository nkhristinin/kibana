/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { i18n } from '@kbn/i18n';

// Tab
export const TAB_ABOUT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.about',
  {
    defaultMessage:
      'A rule test runs this rule on saved events and checks the result: an alert, or no alert. Tests run on temporary indices. They do not change your data or your alerts.',
  }
);
export const NOT_SUPPORTED_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.notSupportedTitle',
  {
    defaultMessage: 'Tests are not available for this rule type yet',
  }
);
export const NOT_SUPPORTED_BODY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.notSupportedBody',
  {
    defaultMessage:
      'You can add tests to custom query, saved query, EQL, ES|QL, threshold, indicator match and new terms rules.',
  }
);
export const LOAD_ERROR_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.loadErrorTitle',
  {
    defaultMessage: 'Unable to load rule tests',
  }
);
export const TRY_AGAIN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.tryAgain',
  {
    defaultMessage: 'Try again',
  }
);
export const EMPTY_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.emptyTitle',
  {
    defaultMessage: 'Add tests to this rule',
  }
);
export const EMPTY_BODY_1 = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.emptyBody1',
  {
    defaultMessage:
      'A test is a set of events and the result that the rule must give: an alert, or no alert. Kibana runs the rule on the events in a temporary index. Your data and your alerts do not change.',
  }
);
export const EMPTY_BODY_2 = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.emptyBody2',
  {
    defaultMessage:
      'When you change the rule or its exceptions, the tests show if a detection breaks.',
  }
);
export const CREATE_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.createTest',
  {
    defaultMessage: 'Create test',
  }
);
export const MORE_WAYS_TO_CREATE_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.moreWaysToCreateTest',
  {
    defaultMessage: 'More ways to create a test',
  }
);
export const CREATE_FROM_JSON = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.createFromJson',
  {
    defaultMessage: 'Paste events as JSON',
  }
);
export const RUN_ALL_TESTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.runAllTests',
  {
    defaultMessage: 'Run all tests',
  }
);
export const SEARCH_PLACEHOLDER = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.searchPlaceholder',
  {
    defaultMessage: 'Search tests by name or description',
  }
);
export const SEARCH_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.searchLabel',
  {
    defaultMessage: 'Search tests',
  }
);
export const TABLE_CAPTION = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.tableCaption',
  {
    defaultMessage: 'Rule tests',
  }
);
export const NO_MATCHING_TESTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.noMatchingTests',
  {
    defaultMessage: 'No tests match your search',
  }
);
export const COLUMN_RESULT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.columnResult',
  {
    defaultMessage: 'Result',
  }
);
export const COLUMN_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.columnTest',
  {
    defaultMessage: 'Test',
  }
);
export const COLUMN_EXPECTED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.columnExpected',
  {
    defaultMessage: 'The rule should create',
  }
);
export const COLUMN_EVENTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.columnEvents',
  {
    defaultMessage: 'Events',
  }
);
export const COLUMN_ACTIONS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.columnActions',
  {
    defaultMessage: 'Actions',
  }
);
export const RUN_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.runTest',
  {
    defaultMessage: 'Run test',
  }
);
export const EDIT_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.editTest',
  {
    defaultMessage: 'Edit test',
  }
);
export const DELETE_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.deleteTest',
  {
    defaultMessage: 'Delete test',
  }
);
export const DELETE_CONFIRM_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.deleteConfirmTitle',
  {
    defaultMessage: 'Delete this rule test?',
  }
);
export const DELETE_CONFIRM_BODY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.deleteConfirmBody',
  {
    defaultMessage: 'The test and its last result are deleted. You cannot undo this.',
  }
);
export const DELETE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.delete',
  {
    defaultMessage: 'Delete',
  }
);
export const CANCEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.cancel',
  {
    defaultMessage: 'Cancel',
  }
);
export const SOURCE_ALERT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.sourceAlert',
  {
    defaultMessage: 'From an alert',
  }
);
export const SHOWING_TESTS = (shown: number, total: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.tab.showingTests', {
    values: { shown, total },
    defaultMessage: 'Showing {shown} of {total} {total, plural, one {test} other {tests}}',
  });
export const EVENTS_COUNT = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.tab.eventsCount', {
    values: { count },
    defaultMessage: '{count, plural, one {# event} other {# events}}',
  });
export const RUN_BY = (user: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.tab.runBy', {
    values: { user },
    defaultMessage: 'by {user}',
  });
export const RUN_ERROR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.runError',
  {
    defaultMessage: 'Unable to run rule tests',
  }
);
export const DELETE_ERROR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.deleteError',
  {
    defaultMessage: 'Unable to delete the rule test',
  }
);
export const RUN_SUMMARY = (passed: number, total: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.tab.runSummary', {
    values: { passed, total },
    defaultMessage:
      '{passed} of {total} rule {total, plural, one {test passes} other {tests pass}}',
  });

// Status
export const STATUS_PASSED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.status.passed',
  {
    defaultMessage: 'Passed',
  }
);
export const STATUS_FAILED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.status.failed',
  {
    defaultMessage: 'Failed',
  }
);
export const STATUS_ERROR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.status.error',
  {
    defaultMessage: 'Did not run',
  }
);
export const STATUS_NOT_RUN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.status.notRun',
  {
    defaultMessage: 'Not run',
  }
);
export const STATUS_RUNNING = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.status.running',
  {
    defaultMessage: 'Running',
  }
);
export const STATUS_STALE = (revision: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.status.stale', {
    values: { revision },
    defaultMessage: 'Not run on revision {revision}',
  });
export const STATUS_STALE_RULE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.status.staleRule',
  { defaultMessage: 'Not run on this rule version' }
);
export const STATUS_ON_EARLIER_RULE = (status: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.status.onEarlierRule', {
    values: { status },
    defaultMessage: '{status} on an earlier version of the rule',
  });
export const STATUS_ON_REVISION = (status: string, revision: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.status.onRevision', {
    values: { status, revision },
    defaultMessage: '{status} on revision {revision}',
  });

// Expected result
export const EXPECT_ALERT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.expected.alert',
  {
    defaultMessage: 'An alert',
  }
);
export const EXPECT_NO_ALERT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.expected.noAlert',
  {
    defaultMessage: 'No alert',
  }
);
export const EXPECT_EXACT = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.expected.exact', {
    values: { count },
    defaultMessage: 'Exactly {count, plural, one {# alert} other {# alerts}}',
  });

// Flyout
export const FLYOUT_CREATE_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.createTitle',
  {
    defaultMessage: 'Create rule test',
  }
);
export const FLYOUT_EDIT_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.editTitle',
  {
    defaultMessage: 'Edit rule test',
  }
);
export const FLYOUT_SUBTITLE = (ruleName: string, revision: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.flyout.subtitle', {
    values: { ruleName, revision },
    defaultMessage: 'Rule: {ruleName} · revision {revision}',
  });
export const TAB_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.tabTest',
  {
    defaultMessage: 'Test',
  }
);
export const TAB_RESULT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.tabResult',
  {
    defaultMessage: 'Result',
  }
);
export const NAME_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.nameLabel',
  {
    defaultMessage: 'Name',
  }
);
export const NAME_PLACEHOLDER = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.namePlaceholder',
  {
    defaultMessage: 'What does this test prove?',
  }
);
export const NAME_REQUIRED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.nameRequired',
  {
    defaultMessage: 'Enter a name.',
  }
);
export const DESCRIPTION_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.descriptionLabel',
  {
    defaultMessage: 'Description',
  }
);
export const DESCRIPTION_PLACEHOLDER = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.descriptionPlaceholder',
  {
    defaultMessage: 'Why does this test exist? For example, the incident or the false positive.',
  }
);
export const EXPECTED_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.expectedLabel',
  {
    defaultMessage: 'On these events, the rule must create',
  }
);
export const COUNT_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.countLabel',
  {
    defaultMessage: 'Number of alerts',
  }
);
export const COUNT_INVALID = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.countInvalid',
  {
    defaultMessage: 'Enter a whole number from 1 to 1000.',
  }
);
export const EVENTS_TITLE = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.flyout.eventsTitle', {
    values: { count },
    defaultMessage: '{count, plural, =0 {Events} other {Events (#)}}',
  });
export const EVENTS_REQUIRED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.eventsRequired',
  {
    defaultMessage: 'Add at least one event.',
  }
);
export const ADD_EVENTS_PASTE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.addEventsPaste',
  {
    defaultMessage: 'Paste JSON',
  }
);
export const ADD_EVENTS_ALERT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.addEventsAlert',
  {
    defaultMessage: 'From an alert of this rule',
  }
);
export const ADD_EVENT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.addEvent',
  {
    defaultMessage: 'Add event',
  }
);
export const MORE_WAYS_TO_ADD_EVENTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.moreWaysToAddEvents',
  {
    defaultMessage: 'More ways to add events',
  }
);
export const ALERT_EVENTS_NOT_AVAILABLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.alertEventsNotAvailable',
  {
    defaultMessage:
      'Alerts of threshold rules and of aggregating ES|QL rules have no source events. Add the events by hand.',
  }
);
export const EDIT_AS_JSON = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.editAsJson',
  {
    defaultMessage: 'Edit all events as JSON',
  }
);
export const APPLY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.apply',
  {
    defaultMessage: 'Apply',
  }
);
export const EVENTS_EMPTY_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.eventsEmptyTitle',
  {
    defaultMessage: 'Add the events that the rule runs on',
  }
);
export const EVENTS_EMPTY_BODY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.eventsEmptyBody',
  {
    defaultMessage:
      'Start a new event with the fields that the rule uses, paste a real event, or take the events of an alert of this rule.',
  }
);
export const DELETE_EVENT = (position: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.flyout.deleteEvent', {
    values: { position },
    defaultMessage: 'Delete event {position}',
  });
export const SAVE_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.saveTest',
  {
    defaultMessage: 'Save test',
  }
);
export const CLOSE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.close',
  {
    defaultMessage: 'Close',
  }
);
export const SAVE_ERROR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.saveError',
  {
    defaultMessage: 'Unable to save the rule test',
  }
);
export const INVALID_JSON = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.invalidJson',
  {
    defaultMessage: 'The JSON is not valid',
  }
);
export const NOT_A_DOCUMENT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.notADocument',
  {
    defaultMessage: 'Each document must be a JSON object.',
  }
);

// Event details
export const NEW_EVENT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.newEvent',
  {
    defaultMessage: 'New event',
  }
);
export const EVENT_START = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.start',
  {
    defaultMessage: 'Start',
  }
);
export const TIME_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.timeLabel',
  {
    defaultMessage: 'Time',
  }
);
export const TIME_AMOUNT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.timeAmount',
  {
    defaultMessage: 'Time after the event before',
  }
);
export const TIME_UNIT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.timeUnit',
  {
    defaultMessage: 'Time unit',
  }
);
export const UNIT_SECONDS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.unitSeconds',
  {
    defaultMessage: 'seconds',
  }
);
export const UNIT_MINUTES = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.unitMinutes',
  {
    defaultMessage: 'minutes',
  }
);
export const UNIT_HOURS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.unitHours',
  {
    defaultMessage: 'hours',
  }
);
export const AFTER_EVENT = (position: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.afterEvent', {
    values: { position },
    defaultMessage: 'after event {position}',
  });
export const FROM_START = (total: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.fromStart', {
    values: { total },
    defaultMessage: '({total} after the start)',
  });
export const ADD_FIELD = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.addField',
  {
    defaultMessage: 'Add field',
  }
);
export const ADD_FIELD_PLACEHOLDER = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.addFieldPlaceholder',
  {
    defaultMessage: 'Select a field',
  }
);
export const REMOVE_FIELD = (field: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.removeField', {
    values: { field },
    defaultMessage: 'Remove {field}',
  });
export const COPY_EVENT = (position: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.copy', {
    values: { position },
    defaultMessage: 'Copy event {position}',
  });
export const EVENTS_RUN_SUMMARY = (lookback: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.runSummary', {
    values: { lookback },
    defaultMessage:
      'The rule runs one time, 1 second after the last event. It reads the events of the last {lookback} (the look-back of the rule schedule).',
  });
export const RUN_OUTSIDE_TITLE = (positions: string, count: number, lookback: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.runOutsideTitle', {
    values: { positions, count, lookback },
    defaultMessage:
      'The rule does not read {count, plural, one {event {positions}: it is} other {events {positions}: they are}} more than {lookback} before the run.',
  });
export const EVENT_TITLE = (position: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.title', {
    values: { position },
    defaultMessage: 'Event {position}',
  });
export const EVENT_FIELDS_COUNT = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.fieldsCount', {
    values: { count },
    defaultMessage: '{count, plural, one {# field} other {# fields}}',
  });
export const EVENT_PAGINATION = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.pagination',
  {
    defaultMessage: 'Event pagination',
  }
);
export const EVENT_TAB_JSON = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.tabJson',
  {
    defaultMessage: 'JSON',
  }
);
export const EVENT_SEARCH = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.search',
  {
    defaultMessage: 'Search field names or values',
  }
);
export const EVENT_INDEX_UNKNOWN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.indexUnknown',
  {
    defaultMessage: 'No source index',
  }
);

// Paste modal
export const PASTE_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.paste.title',
  {
    defaultMessage: 'Add events from JSON',
  }
);
export const PASTE_HELP = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.paste.help',
  {
    defaultMessage:
      'Paste what you copied from Discover, from an alert, or from the Elasticsearch API. Kibana accepts one document, an array, NDJSON (one document on each line), and search hits with _index and _source.',
  }
);
export const PASTE_FILE_PROMPT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.paste.filePrompt',
  {
    defaultMessage: 'Select or drag a .json or .ndjson file',
  }
);
export const PASTE_EDITOR_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.paste.editorLabel',
  {
    defaultMessage: 'Events as JSON',
  }
);
export const DOCUMENTS_FOUND = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.paste.documentsFound', {
    values: { count },
    defaultMessage: '{count, plural, one {# document} other {# documents}} found',
  });
export const ADD_N_EVENTS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.paste.addEvents', {
    values: { count },
    defaultMessage: '{count, plural, one {Add event} other {Add # events}}',
  });
export const TOO_MANY_EVENTS = (max: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.paste.tooManyEvents', {
    values: { max },
    defaultMessage: 'A test can have {max} events or less.',
  });

// Alert modal
export const ALERT_MODAL_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alerts.title',
  {
    defaultMessage: 'Add events from an alert of this rule',
  }
);
export const ALERT_MODAL_HELP = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alerts.help',
  {
    defaultMessage:
      'Kibana copies the source events of the alert, with your privileges. For a sequence alert, Kibana copies the events of all steps. Use an alert of a real attack for "An alert", or a false positive for "No alert".',
  }
);
export const ALERTS_TABLE_CAPTION = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alerts.tableCaption',
  {
    defaultMessage: 'Recent alerts of this rule',
  }
);
export const ALERTS_EMPTY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alerts.empty',
  {
    defaultMessage: 'This rule has no alerts.',
  }
);
export const USE_ALERT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alerts.useAlert',
  {
    defaultMessage: 'Use this alert',
  }
);
export const ALERT_EVENTS_ERROR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alerts.eventsError',
  {
    defaultMessage: 'Unable to get the events of this alert',
  }
);

// Result
export const RESULT_RUNNING_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.runningTitle',
  {
    defaultMessage: 'Running the rule on the test events',
  }
);
export const RESULT_RUNNING_BODY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.runningBody',
  {
    defaultMessage:
      'Kibana writes the events to a temporary index, runs the rule one time, and counts the alerts.',
  }
);
export const RESULT_EMPTY_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.emptyTitle',
  {
    defaultMessage: 'No result',
  }
);
export const RESULT_EMPTY_BODY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.emptyBody',
  {
    defaultMessage: 'Run the test to see if the rule creates an alert on these events.',
  }
);
export const RESULT_RULE_REVISION = (revision: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.result.ruleRevision', {
    values: { revision },
    defaultMessage: 'rule revision {revision}',
  });
export const COPY_RESULT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.copy',
  {
    defaultMessage: 'Copy result as text',
  }
);
export const ERRORS_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.errorsTitle',
  {
    defaultMessage: 'Errors',
  }
);
export const WARNINGS_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.warningsTitle',
  {
    defaultMessage: 'Warnings',
  }
);
export const ALERTS_TITLE = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.result.alertsTitle', {
    values: { count },
    defaultMessage: 'Alerts that the rule created ({count})',
  });
export const RESULT_EXPECTED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.expected',
  {
    defaultMessage: 'The test expects',
  }
);
export const RESULT_CREATED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.created',
  {
    defaultMessage: 'The rule created',
  }
);
export const CREATED_ALERTS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.result.createdAlerts', {
    values: { count },
    defaultMessage: '{count, plural, =0 {No alert} one {# alert} other {# alerts}}',
  });
export const STATUS_CREATED = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.status.created', {
    values: { count },
    defaultMessage:
      'The rule created {count, plural, =0 {no alert} one {# alert} other {# alerts}}',
  });
export const FAILED_TESTS_BADGE = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.tab.failedTestsBadge', {
    values: { count },
    defaultMessage: '{count, plural, one {# rule test fails} other {# rule tests fail}}',
  });
export const ALERTS_HELP = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.alertsHelp',
  {
    defaultMessage: 'Test alerts are temporary. They are not in the Alerts table.',
  }
);
export const ALERTS_SHOWN = (shown: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.result.alertsShown', {
    values: { shown },
    defaultMessage: 'The table shows the first {shown}.',
  });
export const RESULT_ALERTS_CAPTION = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.alertsCaption',
  {
    defaultMessage: 'Alerts that the rule created',
  }
);
export const COLUMN_REASON = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.columnReason',
  {
    defaultMessage: 'Reason',
  }
);
export const COLUMN_SUPPRESSED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.columnSuppressed',
  {
    defaultMessage: 'Suppressed alerts',
  }
);

// Auto-run after a rule save

export const SAVED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.saved',
  {
    defaultMessage: 'Rule test saved',
  }
);
export const VIEW_EVENT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.view',
  {
    defaultMessage: 'View',
  }
);
export const EDIT_EVENT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.edit',
  {
    defaultMessage: 'Edit',
  }
);
export const SOURCE_MANUAL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.sourceManual',
  {
    defaultMessage: 'Written in Kibana',
  }
);
export const SOURCE_PASTE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.sourcePaste',
  {
    defaultMessage: 'Pasted',
  }
);
export const SOURCE_AGENT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.sourceAgent',
  {
    defaultMessage: 'Written by AI',
  }
);
export const COUNT_HELP = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.countHelp',
  {
    defaultMessage:
      'Without an exact number, the test passes with one alert or more. Use an exact number to test suppression, thresholds or sequences.',
  }
);
export const EVENTS_HELP = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.eventsHelp',
  {
    defaultMessage:
      'The rule runs on these events in time order. Open an event to change its fields or its time.',
  }
);
export const RESULT_NOT_STORED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.notStored',
  {
    defaultMessage:
      'This result is for changes that are not saved. Save the test to keep the result.',
  }
);
export const ADD_DESCRIPTION = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.addDescription',
  {
    defaultMessage: 'Add a description',
  }
);
export const ADD_VALUE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.addValue',
  {
    defaultMessage: 'Add a value',
  }
);
export const ALERTS_SEARCH = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alerts.search',
  {
    defaultMessage: 'Search the alerts',
  }
);
export const ALERTS_UNIT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.alertsUnit',
  {
    defaultMessage: 'alerts',
  }
);
export const EXACT_COUNT_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.exactCount',
  {
    defaultMessage: 'Exactly',
  }
);
export const CHECK_MATCHES = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.check.matches',
  {
    defaultMessage: 'Matches the query',
  }
);
export const CHECK_NOT_MATCHES = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.check.notMatches',
  {
    defaultMessage: 'Does not match the query',
  }
);
export const CHECK_OUTSIDE_LOOKBACK = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.check.outsideLookback',
  {
    defaultMessage: 'Outside the look-back',
  }
);
export const CHECK_REMOVED_BY_EXCEPTION = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.check.removedByException',
  {
    defaultMessage: 'Removed by an exception',
  }
);
export const EVENT_CHECK = (position: number, check: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.check.event', {
    values: { position, check },
    defaultMessage: 'Event {position}: {check}',
  });
export const COLUMN_THRESHOLD_COUNT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.columnThresholdCount',
  {
    defaultMessage: 'Count',
  }
);
export const EVENTS_TIMELINE_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.eventsTimeline',
  {
    defaultMessage: 'Test events in time order',
  }
);
export const EVENT_TAB_FIELDS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.tabFields',
  {
    defaultMessage: 'Fields',
  }
);
export const FILTER_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.filterLabel',
  {
    defaultMessage: 'Filter tests by result',
  }
);
export const FILTER_FAILED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.filterFailed',
  {
    defaultMessage: 'Failed',
  }
);
export const FILTER_NOT_RUN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.filterNotRun',
  {
    defaultMessage: 'Not run',
  }
);
export const FILTER_PASSED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.filterPassed',
  {
    defaultMessage: 'Passed',
  }
);
export const MISSING_RULE_FIELDS = (fields: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.missingRuleFields', {
    values: { fields },
    defaultMessage: 'Missing rule fields: {fields}',
  });
export const NO_CHANGES_TO_SAVE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.noChanges',
  {
    defaultMessage: 'No changes to save',
  }
);
export const RULE_FIELDS_SECTION = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.ruleFieldsSection', {
    values: { count },
    defaultMessage: 'Fields that the rule uses ({count})',
  });
export const OTHER_FIELDS_SECTION = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.otherFieldsSection', {
    values: { count },
    defaultMessage: 'Other fields ({count})',
  });
export const PASTED_DOCUMENT = (
  position: number,
  fields: number,
  ruleFields: number,
  totalRuleFields: number
) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.paste.document', {
    values: { position, fields, ruleFields, totalRuleFields },
    defaultMessage:
      'Document {position}: {fields} fields, {ruleFields} of {totalRuleFields} rule fields.',
  });
export const RULE_RUN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.ruleRun',
  {
    defaultMessage: 'Rule run.',
  }
);
export const SHOW_MORE_EVENTS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.flyout.showMoreEvents', {
    values: { count },
    defaultMessage: 'Show {count} more {count, plural, one {event} other {events}}',
  });
export const START_FROM_ALERT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.startFromAlert',
  {
    defaultMessage: 'Start from an alert of this rule',
  }
);
export const VIEW_RESULT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.viewResult',
  {
    defaultMessage: 'View the last result',
  }
);
export const VIEW_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.viewTest',
  {
    defaultMessage: 'View test',
  }
);
export const WHY_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.whyTitle',
  {
    defaultMessage: 'Why',
  }
);

export const EXCEPTION_MATCH_RULE_DEFAULT = (
  name: string,
  conditions: string,
  positions: string,
  count: number
) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.result.exceptionMatchRule', {
    values: { name, conditions, positions, count },
    defaultMessage:
      'The rule exception "{name}" ({conditions}) removes {count, plural, one {event} other {events}} {positions}.',
  });

export const EXCEPTION_MATCH_SHARED = (
  name: string,
  listName: string,
  conditions: string,
  positions: string,
  count: number
) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.result.exceptionMatchShared', {
    values: { name, listName, conditions, positions, count },
    defaultMessage:
      'The exception "{name}" of the shared list "{listName}" ({conditions}) removes {count, plural, one {event} other {events}} {positions}.',
  });

export const EXCEPTION_MATCH_ENDPOINT = (
  name: string,
  conditions: string,
  positions: string,
  count: number
) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.result.exceptionMatchEndpoint', {
    values: { name, conditions, positions, count },
    defaultMessage:
      'The Endpoint exception "{name}" ({conditions}) removes {count, plural, one {event} other {events}} {positions}.',
  });

export const OPEN_RULE_EXCEPTIONS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.openRuleExceptions',
  {
    defaultMessage: 'Open rule exceptions',
  }
);

export const OPEN_ENDPOINT_EXCEPTIONS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.result.openEndpointExceptions',
  {
    defaultMessage: 'Open endpoint exceptions',
  }
);

export const VALUE_NOT_JSON = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.valueNotJson',
  {
    defaultMessage: 'This value is not valid JSON.',
  }
);

export const VALUE_NOT_NUMBER = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.valueNotNumber',
  {
    defaultMessage: 'This field is a number field. Enter a number.',
  }
);

export const VALUE_NOT_BOOLEAN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.valueNotBoolean',
  {
    defaultMessage: 'This field is a boolean field. Enter true or false.',
  }
);

export const VALUE_NOT_DATE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.valueNotDate',
  {
    defaultMessage: 'This field is a date field. Enter a date, for example 2026-11-17T10:00:00Z.',
  }
);

export const FIELD_ALREADY_IN_EVENT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.fieldAlreadyInEvent',
  {
    defaultMessage: 'The event already has this field. Change its value in the list.',
  }
);

export const NEW_FIELD_VALUE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.newFieldValue',
  {
    defaultMessage: 'Value of the new field',
  }
);

export const REMOVE_NEW_FIELD = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.removeNewField',
  {
    defaultMessage: 'Remove the new field',
  }
);

export const APPLY_EVENT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.apply',
  {
    defaultMessage: 'Apply changes',
  }
);

export const ADD_EVENT_TO_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.addToTest',
  {
    defaultMessage: 'Add event',
  }
);

export const APPLY_EVENT_HELP = (saveLabel: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.applyHelp', {
    values: { saveLabel },
    defaultMessage: 'The changes go into the test. Click "{saveLabel}" to store the test.',
  });

export const APPLY_OR_CANCEL_FIRST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.applyOrCancelFirst',
  {
    defaultMessage: 'Apply or cancel the changes of this event first.',
  }
);

export const REMOVE_FIELD_HINT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.removeFieldHint',
  {
    defaultMessage: 'An empty value removes the field.',
  }
);

export const INDICATOR_TITLE = (position: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.indicator.title', {
    values: { position },
    defaultMessage: 'Indicator {position}',
  });

export const NEW_INDICATOR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicator.new',
  {
    defaultMessage: 'New indicator',
  }
);

export const COPY_INDICATOR = (position: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.indicator.copy', {
    values: { position },
    defaultMessage: 'Copy indicator {position}',
  });

export const DELETE_INDICATOR = (position: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.indicator.delete', {
    values: { position },
    defaultMessage: 'Delete indicator {position}',
  });

export const ADD_INDICATOR_TO_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicator.addToTest',
  {
    defaultMessage: 'Add indicator',
  }
);

export const ADD_N_INDICATORS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.indicator.addN', {
    values: { count },
    defaultMessage: '{count, plural, one {Add indicator} other {Add # indicators}}',
  });

export const PASTE_INDICATORS_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicator.pasteTitle',
  {
    defaultMessage: 'Add indicators from JSON',
  }
);

export const PASTE_INDICATORS_HELP = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicator.pasteHelp',
  {
    defaultMessage:
      'Paste indicator documents from the threat index of the rule. Kibana keeps the age of each indicator: an indicator from 2 days ago is 2 days old at each run.',
  }
);

export const INDICATORS_TITLE = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.indicators.title', {
    values: { count },
    defaultMessage: '{count, plural, =0 {Threat indicators} other {Threat indicators (#)}}',
  });

export const ADD_INDICATOR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicators.addOne',
  {
    defaultMessage: 'Add indicator',
  }
);

export const MORE_WAYS_TO_ADD_INDICATORS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicators.moreWaysToAdd',
  {
    defaultMessage: 'More ways to add indicators',
  }
);

export const INDICATORS_HELP = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicators.help',
  {
    defaultMessage:
      'The rule reads these indicators as its threat index. Each indicator has an age at the run, because the threat query compares indicator times with the real time.',
  }
);

export const INDICATORS_EMPTY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicators.empty',
  {
    defaultMessage:
      'No indicators. An indicator match rule makes an alert only when an indicator matches an event. A new indicator gets the values of the events for the fields of the threat mapping.',
  }
);

export const INDICATORS_TIMELINE_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicators.timelineLabel',
  {
    defaultMessage: 'Threat indicators of the test',
  }
);

export const DAYS_BEFORE_RUN = (days: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.indicator.daysBeforeRun', {
    values: { days },
    defaultMessage:
      '{days, plural, =0 {At the run} one {# day before the run} other {# days before the run}}',
  });

export const INDICATOR_AGE_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicator.ageLabel',
  {
    defaultMessage: 'Age',
  }
);

export const INDICATOR_AGE_DAYS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicator.ageDays',
  {
    defaultMessage: 'Days before the run',
  }
);

export const INDICATOR_AGE_HELP = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicator.ageHelp',
  {
    defaultMessage: 'days before the run',
  }
);

export const INDICATOR_FIELDS_SECTION = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.indicator.ruleFields', {
    values: { count },
    defaultMessage: 'Fields of the threat mapping and the threat query ({count})',
  });

export const CHECK_MATCHES_THREAT_QUERY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.check.matchesThreatQuery',
  {
    defaultMessage: 'Matches the threat query',
  }
);

export const CHECK_NOT_MATCHES_THREAT_QUERY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.check.notMatchesThreatQuery',
  {
    defaultMessage: 'Does not match the threat query',
  }
);

export const INDICATOR_CHECK = (position: number, check: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.check.indicator', {
    values: { position, check },
    defaultMessage: 'Indicator {position}: {check}',
  });

export const PHASE_RUN_WINDOW = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.newTerms.phaseRunWindow',
  {
    defaultMessage: 'In the run window',
  }
);

export const PHASE_HISTORY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.newTerms.phaseHistory',
  {
    defaultMessage: 'History',
  }
);

export const PHASE_TOO_OLD = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.newTerms.phaseTooOld',
  {
    defaultMessage: 'Before the history window',
  }
);

export const BEFORE_THE_RUN = (duration: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.newTerms.beforeTheRun', {
    values: { duration },
    defaultMessage: '{duration} before the run',
  });

export const NEW_TERMS_RUN_SUMMARY = (history: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.newTerms.runSummary', {
    values: { history },
    defaultMessage:
      'It compares their terms with the history events of the {history} before the look-back (the history window).',
  });

export const DURATION_SECONDS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.duration.seconds', {
    values: { count },
    defaultMessage: '{count} s',
  });

export const DURATION_MINUTES = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.duration.minutes', {
    values: { count },
    defaultMessage: '{count} min',
  });

export const DURATION_HOURS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.duration.hours', {
    values: { count },
    defaultMessage: '{count} h',
  });

export const DURATION_DAYS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.duration.days', {
    values: { count },
    defaultMessage: '{count, plural, one {# day} other {# days}}',
  });

export const UNIT_DAYS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.unitDays',
  {
    defaultMessage: 'days',
  }
);

export const BEFORE_THE_RUN_SUFFIX = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.event.beforeTheRunSuffix',
  {
    defaultMessage: 'before the run',
  }
);

export const NEW_TERMS_NO_HISTORY_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.newTerms.noHistoryTitle',
  {
    defaultMessage: 'Add history events to test known values',
  }
);

export const NEW_TERMS_NO_HISTORY_BODY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.newTerms.noHistoryBody',
  {
    defaultMessage:
      'A new terms rule makes an alert only for values that it did not see in the history window. Without history events, each value is new. Add an event with the same values and set its time to days before the run.',
  }
);

export const NEW_TERMS_ALERT_NOTE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.newTerms.alertNote',
  {
    defaultMessage:
      'An alert of a new terms rule gives only the event in the run window. Add history events by hand to test that known values make no alert.',
  }
);

export const ALERT_COLUMN_ALERT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alertPicker.columnAlert',
  {
    defaultMessage: 'Alert',
  }
);

export const INDICATOR_AGE_NOTE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.indicator.ageNote',
  {
    defaultMessage: 'Kibana writes the time of the indicator at each run.',
  }
);

export const EVENTS_AND_INDICATORS_COUNT = (events: number, indicators: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.table.eventsAndIndicators', {
    values: { events, indicators },
    defaultMessage:
      '{events, plural, one {# event} other {# events}}, {indicators, plural, one {# indicator} other {# indicators}}',
  });

export const LOAD_TEST_ERROR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.tab.loadTestError',
  {
    defaultMessage: 'Kibana could not open the test',
  }
);

export const MISSING_DOCUMENTS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.alertPicker.missingDocuments', {
    values: { count },
    defaultMessage:
      '{count, plural, one {# source document of the alert is} other {# source documents of the alert are}} not available. They can be deleted, or you cannot read their index.',
  });

export const ALERTS_LOAD_ERROR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alertPicker.loadError',
  {
    defaultMessage:
      'Kibana could not read the alerts of this rule. Make sure that you can read the alerts index.',
  }
);

export const WORKFLOW_STATUS_OPEN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alertPicker.statusOpen',
  {
    defaultMessage: 'Open',
  }
);

export const WORKFLOW_STATUS_ACKNOWLEDGED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alertPicker.statusAcknowledged',
  {
    defaultMessage: 'Acknowledged',
  }
);

export const WORKFLOW_STATUS_CLOSED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alertPicker.statusClosed',
  {
    defaultMessage: 'Closed',
  }
);

export const FILE_TOO_LARGE = (maxMegabytes: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.paste.fileTooLarge', {
    values: { maxMegabytes },
    defaultMessage: 'The file is too large. A test can have {maxMegabytes} MB of events.',
  });

export const FILE_NOT_READ = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.paste.fileNotRead',
  {
    defaultMessage: 'Kibana could not read the file.',
  }
);

export const MAX_DOCUMENTS_REACHED = (max: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.event.maxReached', {
    values: { max },
    defaultMessage: 'A test can have {max} events and {max} indicators.',
  });

export const DISCARD_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.discardTitle',
  {
    defaultMessage: 'Discard the changes of this test?',
  }
);

export const DISCARD_BODY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.discardBody',
  {
    defaultMessage:
      'The test has changes that are not saved. If you close it, the changes are lost.',
  }
);

export const DISCARD_CONFIRM = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.discardConfirm',
  {
    defaultMessage: 'Discard changes',
  }
);

export const KEEP_EDITING = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.flyout.keepEditing',
  {
    defaultMessage: 'Keep editing',
  }
);

export const RUN_TIME_FIXED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.newTerms.runTimeFixed',
  {
    defaultMessage: 'This is the latest event. The rule runs 1 second after it.',
  }
);

export const PANEL_TAB_PREVIEW = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.tabPreview',
  {
    defaultMessage: 'Preview',
  }
);

export const PANEL_TAB_TESTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.tabTests',
  {
    defaultMessage: 'Tests',
  }
);

export const EDIT_TESTS_EMPTY_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.emptyTitle',
  {
    defaultMessage: 'This rule has no tests',
  }
);

export const EDIT_TESTS_EMPTY_BODY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.emptyBody',
  {
    defaultMessage:
      'Add tests on the Tests tab of the rule. Then they run here on the changes in the form, before each save.',
  }
);

export const EDIT_TESTS_TITLE = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.editPage.title', {
    values: { count },
    defaultMessage: 'Rule tests ({count})',
  });

export const EDIT_TESTS_RUN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.run',
  {
    defaultMessage: 'Run tests',
  }
);

export const EDIT_TESTS_HELP = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.help',
  {
    defaultMessage:
      'The tests run on the changes in the form. Kibana stores the results when you save the rule.',
  }
);

export const EDIT_TESTS_OUTDATED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.outdated',
  {
    defaultMessage:
      'The form changed after the last run. Run the tests again, or save with "Run tests and save".',
  }
);

export const FAILED_TESTS_MODAL_TITLE = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.editPage.failedTitle', {
    values: { count },
    defaultMessage:
      '{count, plural, one {# rule test does not pass} other {# rule tests do not pass}} on these changes',
  });

export const FAILED_TESTS_MODAL_BODY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.failedBody',
  {
    defaultMessage:
      'The changed rule does not give the expected result of these tests, or they did not run. Save the rule anyway, or review the tests first.',
  }
);

export const REVIEW_THE_TESTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.review',
  {
    defaultMessage: 'Review the tests',
  }
);

export const SAVE_ANYWAY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.saveAnyway',
  {
    defaultMessage: 'Save anyway',
  }
);

export const RUN_TESTS_AND_SAVE = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.editPage.runAndSave', {
    values: { count },
    defaultMessage: 'Run {count, plural, one {# test} other {# tests}} and save',
  });

export const SAVE_WITHOUT_TESTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.saveWithoutTests',
  {
    defaultMessage: 'Save without tests',
  }
);

export const RUN_MODAL_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.runModalTitle',
  {
    defaultMessage: 'Running rule tests',
  }
);

export const RUN_MODAL_HELP = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.runModalHelp',
  {
    defaultMessage:
      'The tests run on the changes in the form. When all tests pass, the rule is saved.',
  }
);

export const ALL_TESTS_PASS_TITLE = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.editPage.allPassTitle', {
    values: { count },
    defaultMessage: '{count, plural, one {The rule test passes} other {All # rule tests pass}}',
  });

export const SAVING_RULE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.savingRule',
  {
    defaultMessage: 'Saving the rule',
  }
);

export const RUN_MODAL_PROGRESS_LABEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.runModalProgressLabel',
  {
    defaultMessage: 'Tests that ended',
  }
);

export const RUN_MODAL_PROGRESS = (done: number, total: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.editPage.runModalProgress', {
    values: { done, total },
    defaultMessage: '{done} of {total}',
  });

export const RUN_MODAL_ERROR_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.runModalErrorTitle',
  {
    defaultMessage: 'The tests did not run. The rule is not saved.',
  }
);

export const RUN_MODAL_CANCEL = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.runModalCancel',
  {
    defaultMessage: 'Cancel',
  }
);

export const RUN_MODAL_CANCEL_HELP = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.runModalCancelHelp',
  {
    defaultMessage: 'Stops the tests. The rule is not saved.',
  }
);

export const RUN_MODAL_CLOSE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.runModalClose',
  {
    defaultMessage: 'Close',
  }
);

export const FAILED_BEFORE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.failedBefore',
  {
    defaultMessage: 'Failed before this change',
  }
);

export const STATUS_WAITING = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.status.waiting',
  {
    defaultMessage: 'Waiting',
  }
);

export const RULE_CHANGED_DURING_RUN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.editPage.ruleChangedDuringRun',
  {
    defaultMessage:
      'The saved rule changed during the run, so the results are not for one rule. Run the tests again.',
  }
);

export const SAVE_SUMMARY_NOT_RUN = (names: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.editPage.summaryNotRun', {
    values: { names },
    defaultMessage: 'Did not run: {names}.',
  });

export const SAVE_SUMMARY_FAILED = (names: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.editPage.summaryFailed', {
    values: { names },
    defaultMessage: 'Failed: {names}.',
  });

export const EXCEPTION_BREAKS_TESTS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.exception.breaksTests', {
    values: { count },
    defaultMessage: 'This exception breaks {count, plural, one {# rule test} other {# rule tests}}',
  });

export const EXCEPTION_BREAKS_TESTS_HINT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.exception.breaksTestsHint',
  {
    defaultMessage: 'Change the conditions of the exception, or continue anyway.',
  }
);

export const EXCEPTION_SHARED_LIST_NOTE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.exception.sharedListNote',
  {
    defaultMessage:
      'Kibana tests only the rule of this flyout. Other rules that use the shared exception list are not tested.',
  }
);

export const ADD_ANYWAY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.exception.addAnyway',
  {
    defaultMessage: 'Add anyway',
  }
);

export const CHECKING_TESTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.exception.checkingTests',
  {
    defaultMessage: 'Running rule tests',
  }
);

export const SAVE_ALERT_AS_TEST = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.exception.saveAlertAsTest',
  {
    defaultMessage:
      'Save the events of this alert as a rule test: the rule must not create an alert',
  }
);

export const ALERT_TEST_DESCRIPTION = (exceptionName: string) =>
  i18n.translate(
    'xpack.securitySolution.detectionEngine.ruleTests.exception.alertTestDescription',
    {
      values: { exceptionName },
      defaultMessage:
        'Saved from an alert when the rule exception "{exceptionName}" was added. The rule must not create an alert.',
    }
  );

export const ALERT_TEST_SAVED = (name: string, status: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.exception.alertTestSaved', {
    values: { name, status },
    defaultMessage: 'Rule test "{name}" saved. Result: {status}',
  });

export const ALERT_TEST_ERROR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.exception.alertTestError',
  {
    defaultMessage: 'Kibana could not save the alert as a rule test',
  }
);

export const RUN_STOPPED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.stopped',
  {
    defaultMessage: 'The run was stopped.',
  }
);

export const RUN_STREAM_ENDED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.streamEnded',
  {
    defaultMessage: 'The connection to Kibana ended before the run ended. Run the tests again.',
  }
);

export const WRITE_TESTS_WITH_AI = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.askAi.writeTests',
  {
    defaultMessage: 'Write tests with AI',
  }
);

export const WRITE_MORE_TESTS_WITH_AI = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.askAi.writeMoreTests',
  {
    defaultMessage: 'Write more tests with AI',
  }
);

export const ASK_AI_WHY_IT_FAILS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.askAi.whyItFails',
  {
    defaultMessage: 'Ask AI why it fails',
  }
);

export const ASK_AI = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.askAi.button',
  {
    defaultMessage: 'Ask AI',
  }
);

export const ASK_AI_WRITE_TESTS_QUESTION = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.askAi.writeTestsQuestion',
  {
    defaultMessage: 'Write tests for this rule.',
  }
);

export const ASK_AI_WRITE_MORE_TESTS_QUESTION = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.askAi.writeMoreTestsQuestion',
  {
    defaultMessage: 'Write more tests for this rule, only for cases that no test covers yet.',
  }
);

export const ASK_AI_WHY_FAILS_QUESTION = (name: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.askAi.whyFailsQuestion', {
    values: { name },
    defaultMessage: 'Why does the rule test "{name}" fail?',
  });

export const ASK_AI_FAILED_ON_CHANGES_QUESTION = (names: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.askAi.failedOnChangesQuestion', {
    values: { names },
    defaultMessage:
      'These rule tests fail on my changes of the rule (the rule in the attachment, not saved): {names}. Why?',
  });

export const DETAILS_EVENT = (position: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.details.event', {
    values: { position },
    defaultMessage: 'Event {position}',
  });

export const DETAILS_MORE_EVENTS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.details.moreEvents', {
    values: { count },
    defaultMessage: 'and {count} more {count, plural, one {event} other {events}}',
  });

export const DETAILS_WHY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.details.why',
  {
    defaultMessage: 'Why',
  }
);

export const NEEDS_REVIEW = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.review.needsReview',
  { defaultMessage: 'Needs review' }
);
export const NEEDS_REVIEW_TYPE_CHANGED = (from: string, to: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.review.typeChanged', {
    values: { from, to },
    defaultMessage:
      'Needs review: the rule type changed from {from} to {to}. The events may not fit.',
  });
export const IMPORTED_RESULT = (status: string, version: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.imported.result', {
    values: { status, version },
    defaultMessage:
      'Imported. In the source cluster it {status, select, passed {passed} failed {failed} other {had an error}} on rule version {version}.',
  });
export const IMPORTED_RESULT_NO_VERSION = (status: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.imported.resultNoVersion', {
    values: { status },
    defaultMessage:
      'Imported. In the source cluster it {status, select, passed {passed} failed {failed} other {had an error}}.',
  });
export const IMPORTED_NOT_RUN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.imported.notRun',
  { defaultMessage: 'Imported. It did not run in the source cluster.' }
);

// Bulk runs on the rules page
export const BULK_ACTION_RUN_TESTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.action',
  { defaultMessage: 'Run tests' }
);
export const BULK_RUN_CONFIRM_TITLE = (total: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.bulkRun.confirmTitle', {
    values: { total },
    defaultMessage: 'Run the tests of {total, plural, one {# rule} other {# rules}}?',
  });
export const BULK_RUN_CONFIRM_NO_RULES_TITLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.confirmNoRulesTitle',
  { defaultMessage: 'No rules to test' }
);
export const BULK_RUN_CONFIRM_BODY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.confirmBody',
  {
    defaultMessage:
      'All tests of each rule run, one rule after the other, in the background. You can leave this page. The results replace the last results of the tests.',
  }
);
export const BULK_RUN_CONFIRM_SKIPPED = (skipped: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.bulkRun.confirmSkipped', {
    values: { skipped },
    defaultMessage:
      '{skipped, plural, one {# rule is} other {# rules are}} skipped: {skipped, plural, one {it has} other {they have}} no tests, or tests do not support the rule type.',
  });
export const BULK_RUN_CONFIRM_BUTTON = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.confirmButton',
  { defaultMessage: 'Run tests' }
);
export const BULK_RUN_CANCEL_BUTTON = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.cancelButton',
  { defaultMessage: 'Cancel' }
);
export const BULK_RUN_SELECT_ERROR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.selectError',
  { defaultMessage: 'Could not find the rules with tests' }
);
export const BULK_RUN_START_ERROR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.startError',
  { defaultMessage: 'Could not start the tests' }
);
export const BULK_RUN_STARTED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.started',
  { defaultMessage: 'The tests started. The callout on this page shows the progress.' }
);
export const BULK_RUN_ALREADY_RUNNING = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.alreadyRunning',
  {
    defaultMessage:
      'Tests of rules already run in this space. A second run did not start. The callout on this page shows the run.',
  }
);
export const BULK_RUN_SELECTING = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.selecting',
  { defaultMessage: 'Running rule tests: finding the rules with tests' }
);
export const BULK_RUN_RUNNING = (done: number, total: number, failed: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.bulkRun.running', {
    values: { done, total, failed },
    defaultMessage:
      'Running rule tests: {done, number} of {total, number} rules, {failed, number} failed',
  });
export const BULK_RUN_COMPLETED = (rules: number, failed: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.bulkRun.completed', {
    values: { rules, failed },
    defaultMessage:
      'Rule tests finished: {rules, plural, one {# rule} other {# rules}}, {failed, number} failed',
  });
export const BULK_RUN_CANCELLED = (done: number, total: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.bulkRun.cancelled', {
    values: { done, total },
    defaultMessage: 'Rule tests cancelled: {done, number} of {total, number} rules ran',
  });
export const BULK_RUN_FAILED = (done: number, total: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.bulkRun.failed', {
    values: { done, total },
    defaultMessage: 'Rule tests stopped with an error: {done, number} of {total, number} rules ran',
  });
export const BULK_RUN_FAILED_RULES = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.failedRules',
  { defaultMessage: 'Rules with tests that failed or did not run:' }
);

export const BULK_RUN_FAILED_RULE_TESTS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.bulkRun.failedRuleTests', {
    values: { count },
    defaultMessage: '{count, plural, one {# test} other {# tests}}',
  });

export const BULK_RUN_MORE_FAILED_RULES = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.bulkRun.moreFailedRules', {
    values: { count },
    defaultMessage: 'and {count, plural, one {# more rule} other {# more rules}}',
  });

export const BULK_RUN_CANCEL_RUN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.cancelRun',
  { defaultMessage: 'Cancel' }
);
export const BULK_RUN_CANCEL_ERROR = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.cancelError',
  { defaultMessage: 'Could not cancel the tests' }
);
export const BULK_RUN_DISMISS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.bulkRun.dismiss',
  { defaultMessage: 'Dismiss' }
);
