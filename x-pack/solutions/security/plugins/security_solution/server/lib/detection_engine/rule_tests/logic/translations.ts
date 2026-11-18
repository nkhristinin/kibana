/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { i18n } from '@kbn/i18n';
import type { RuleTestExpected } from '../../../../../common/api/detection_engine/rule_tests';

export const RULE_TYPE_NOT_SUPPORTED = (ruleType: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.ruleTypeNotSupported', {
    values: { ruleType },
    defaultMessage: 'Tests are not available for rules of type "{ruleType}" yet.',
  });

export const NO_EVENTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.noEvents',
  {
    defaultMessage: 'The test has no events. Add at least one event.',
  }
);

export const NO_TIMESTAMP = (field: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.noTimestamp', {
    values: { field },
    defaultMessage:
      'No event has a valid "{field}" value. The rule uses this field as the event time.',
  });

export const EVENTS_REJECTED = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.eventsRejected', {
    values: { count },
    defaultMessage:
      'Elasticsearch did not accept {count, plural, one {# event} other {# events}}. A value does not match the field type of the source index.',
  });

export const RUN_FAILED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.runFailed',
  {
    defaultMessage: 'The rule did not run on the test events. See the errors.',
  }
);

export const RUN_TIMED_OUT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.runTimedOut',
  {
    defaultMessage: 'The rule run took too long and stopped.',
  }
);

export const FIELD_TYPES_NOT_READ = (indices: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.fieldTypesNotRead', {
    values: { indices },
    defaultMessage:
      'Kibana could not read the field types of {indices}. The test index uses default field types.',
  });

const createdText = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.alertsCreated', {
    values: { count },
    defaultMessage:
      'The rule created {count, plural, =0 {no alert} one {# alert} other {# alerts}}.',
  });

const expectedText = ({ outcome, count }: RuleTestExpected) => {
  if (outcome === 'no_alert') {
    return i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.expectsNoAlert', {
      defaultMessage: 'The test expects no alert.',
    });
  }
  if (count != null) {
    return i18n.translate(
      'xpack.securitySolution.detectionEngine.ruleTests.run.expectsExactCount',
      {
        values: { count },
        defaultMessage: 'The test expects exactly {count, plural, one {# alert} other {# alerts}}.',
      }
    );
  }
  return i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.expectsAlert', {
    defaultMessage: 'The test expects one alert or more.',
  });
};

export const RESULT_REASON = (alertsCount: number, expected: RuleTestExpected) =>
  `${createdText(alertsCount)} ${expectedText(expected)}`;

export const EVENT_VALUE_TYPE_ERROR = (position: number, field: string, type: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.eventValueTypeError', {
    values: { position, field, type },
    defaultMessage: 'Event {position}: the value of {field} is not a valid {type}.',
  });

export const EVENT_REJECTED = (position: number, reason: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.eventRejected', {
    values: { position, reason },
    defaultMessage: 'Event {position}: {reason}',
  });

export const EXPLAIN_NOT_MATCHING = (positions: string, count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainNotMatching', {
    values: { positions, count },
    defaultMessage:
      '{count, plural, one {Event {positions} does} other {Events {positions} do}} not match the query of the rule.',
  });

export const EXPLAIN_MATCHING = (positions: string, count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainMatching', {
    values: { positions, count },
    defaultMessage:
      '{count, plural, one {Event {positions} matches} other {Events {positions} match}} the query of the rule.',
  });

export const EXPLAIN_OUTSIDE_LOOKBACK = (positions: string, count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainOutsideLookback', {
    values: { positions, count },
    defaultMessage:
      '{count, plural, one {Event {positions} is} other {Events {positions} are}} older than the look-back of the rule, so the rule does not read {count, plural, one {it} other {them}}.',
  });

export const EXPLAIN_REMOVED_AFTER_QUERY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.explainRemovedAfterQuery',
  {
    defaultMessage:
      'The events match the query, but the rule made fewer alerts. A rule exception or alert suppression can remove alerts.',
  }
);

export const EXPLAIN_FIX_NO_ALERT = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.explainFixNoAlert',
  {
    defaultMessage:
      'To make this test pass, change the query or add a rule exception for these events.',
  }
);

export const EXPLAIN_THRESHOLD_GROUP = (group: string, count: number, threshold: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainThresholdGroup', {
    values: { group, count, threshold },
    defaultMessage:
      '{group}: {count, plural, one {# event matches} other {# events match}} the query. The threshold is {threshold}.',
  });

export const EXPLAIN_SEQUENCE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.explainSequence',
  {
    defaultMessage:
      'An EQL sequence needs all its steps, in order and within its time span. Kibana cannot check the steps one by one.',
  }
);

export const EXPLAIN_AGGREGATING = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.explainAggregating',
  {
    defaultMessage:
      'An aggregating ES|QL query counts groups of events. Kibana cannot check the events one by one.',
  }
);

export const EXPLAIN_SUPPRESSION = (fields: string, total: number, alerts: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainSuppression', {
    values: { fields, total, alerts },
    defaultMessage:
      'Alert suppression by {fields} merged {total, plural, one {# alert} other {# alerts}} into {alerts}.',
  });

export const EXPLAIN_EXCEPTION_NOT_CHECKED = (name: string) =>
  i18n.translate(
    'xpack.securitySolution.detectionEngine.ruleTests.run.explainExceptionNotChecked',
    {
      values: { name },
      defaultMessage:
        'The exception "{name}" uses a value list that the test cannot check. The rule run applies it.',
    }
  );

export const EXPLAIN_EXCEPTIONS_NOT_CHECKED = (count: number) =>
  i18n.translate(
    'xpack.securitySolution.detectionEngine.ruleTests.run.explainExceptionsNotChecked',
    {
      values: { count },
      defaultMessage:
        'The test did not check {count, plural, one {# exception} other {# exceptions}} of the rule against the events. The rule run applies them.',
    }
  );

export const RULE_DEFAULT_LIST_NAME = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.ruleDefaultListName',
  {
    defaultMessage: 'Rule exceptions',
  }
);

export const CONDITIONS_AND = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.conditionsAnd',
  {
    defaultMessage: 'AND',
  }
);

export const INDICATOR_VALUE_TYPE_ERROR = (position: number, field: string, type: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.indicatorValueTypeError', {
    values: { position, field, type },
    defaultMessage: 'Indicator {position}: the value of {field} is not a valid {type}.',
  });

export const INDICATOR_REJECTED = (position: number, reason: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.indicatorRejected', {
    values: { position, reason },
    defaultMessage: 'Indicator {position}: {reason}',
  });

export const INDICATORS_REJECTED = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.indicatorsRejected', {
    values: { count },
    defaultMessage:
      'Elasticsearch did not accept {count, plural, one {# indicator} other {# indicators}}. A value does not match the field type of the threat index.',
  });

export const AGE_DAYS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.ageDays', {
    values: { count },
    defaultMessage: '{count, plural, one {# day} other {# days}}',
  });

export const AGE_HOURS = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.ageHours', {
    values: { count },
    defaultMessage: '{count, plural, one {# hour} other {# hours}}',
  });

export const AGE_MINUTES = (count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.ageMinutes', {
    values: { count },
    defaultMessage: '{count, plural, one {# minute} other {# minutes}}',
  });

export const EXPLAIN_NO_INDICATORS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.explainNoIndicators',
  {
    defaultMessage:
      'The test has no threat indicators. An indicator match rule makes an alert only when an indicator matches an event.',
  }
);

export const EXPLAIN_INDICATORS_NOT_MATCHING = (positions: string, count: number) =>
  i18n.translate(
    'xpack.securitySolution.detectionEngine.ruleTests.run.explainIndicatorsNotMatching',
    {
      values: { positions, count },
      defaultMessage:
        '{count, plural, one {Indicator {positions} does not match} other {Indicators {positions} do not match}} the threat query of the rule. The rule does not use {count, plural, one {it} other {them}}.',
    }
  );

export const EXPLAIN_INDICATOR_MATCH = (
  position: number,
  indicators: string,
  count: number,
  value: string,
  indicatorField: string
) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainIndicatorMatch', {
    values: { position, indicators, count, value, indicatorField },
    defaultMessage:
      'Event {position} matches {count, plural, one {indicator} other {indicators}} {indicators}: {value} is in {indicatorField}.',
  });

export const EXPLAIN_NO_INDICATOR_MATCH = (position: number, values: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainNoIndicatorMatch', {
    values: { position, values },
    defaultMessage: 'No indicator matches event {position}: {values}.',
  });

export const EXPLAIN_NO_MAPPING_FIELDS = (position: number, fields: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainNoMappingFields', {
    values: { position, fields },
    defaultMessage: 'Event {position} has none of the fields of the threat mapping: {fields}.',
  });

export const EXPLAIN_BEFORE_HISTORY = (positions: string, count: number) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainBeforeHistory', {
    values: { positions, count },
    defaultMessage:
      '{count, plural, one {Event {positions} is} other {Events {positions} are}} older than the history window. The rule does not read {count, plural, one {it} other {them}}.',
  });

export const EXPLAIN_TERMS_SEEN = (
  position: number,
  terms: string,
  age: string,
  historyPosition: number
) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainTermsSeen', {
    values: { position, terms, age, historyPosition },
    defaultMessage:
      'Event {position}: {terms} was seen {age} before the run, in the history window (event {historyPosition}), so it is not new.',
  });

export const EXPLAIN_TERMS_NEW = (position: number, terms: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainTermsNew', {
    values: { position, terms },
    defaultMessage: 'Event {position}: {terms} was not seen in the history window, so it is new.',
  });

export const EXPLAIN_INDICATOR_EXCLUDED = (
  position: number,
  indicator: number,
  value: string,
  indicatorField: string
) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainIndicatorExcluded', {
    values: { position, indicator, value, indicatorField },
    defaultMessage:
      'No indicator matches event {position}. Indicator {indicator} has {value} in {indicatorField}, but the threat query of the rule excludes it.',
  });

export const TEST_NOT_READ = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.testNotRead',
  {
    defaultMessage: 'Kibana could not read this test. It can be deleted.',
  }
);

export const RUN_FAILED_WITH = (message: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.runFailedWith', {
    values: { message },
    defaultMessage: 'The run failed: {message}',
  });

export const DATA_VIEW_NOT_READ = (dataViewId: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.dataViewNotRead', {
    values: { dataViewId },
    defaultMessage:
      'Kibana could not read the data view {dataViewId} of the rule. Fields of events without _index get default types.',
  });

export const FIELD_TYPES_UNKNOWN = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.fieldTypesUnknown',
  {
    defaultMessage:
      'Kibana does not know the field types of some fields. Text fields become keyword fields. Add _index to the events to use the field types of their index.',
  }
);

export const ESQL_NO_FROM = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.esqlNoFrom',
  {
    defaultMessage: 'The ES|QL query of the rule has no FROM command.',
  }
);

export const ESQL_FROM_NOT_REPLACED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.esqlFromNotReplaced',
  {
    defaultMessage: 'Kibana cannot point the FROM command of the ES|QL query at the test events.',
  }
);

export const RULE_NOT_RUNNABLE = (issues: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.ruleNotRunnable', {
    values: { issues },
    defaultMessage: 'Kibana cannot run this rule: {issues}',
  });

export const ALERT_NOT_FOUND = (alertId: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.alertEvents.notFound', {
    values: { alertId },
    defaultMessage: 'Alert {alertId} not found.',
  });

export const THRESHOLD_ALERT_NO_EVENTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alertEvents.thresholdNoEvents',
  {
    defaultMessage: 'Threshold alerts have no source events. Add the events of the test by hand.',
  }
);

export const ALERT_NO_EVENTS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alertEvents.noEvents',
  {
    defaultMessage:
      'This alert has no source events. Aggregating ES|QL alerts are built from the query result.',
  }
);

export const ALERT_EVENTS_NOT_AVAILABLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.alertEvents.notAvailable',
  {
    defaultMessage:
      'The source events of this alert are not available. They can be deleted, or you cannot read their index.',
  }
);

export const RULE_NOT_FOUND = (ruleId: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.ruleNotFound', {
    values: { ruleId },
    defaultMessage: 'Rule with rule_id {ruleId} not found.',
  });

export const EXPLAIN_STEP_FAILED = (step: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.explainStepFailed', {
    values: { step },
    defaultMessage: 'Kibana could not check {step}. The result does not change.',
  });

export const STEP_QUERY = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.stepQuery',
  {
    defaultMessage: 'the events against the query',
  }
);

export const STEP_EXCEPTIONS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.stepExceptions',
  {
    defaultMessage: 'the rule exceptions',
  }
);

export const STEP_INDICATORS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.stepIndicators',
  {
    defaultMessage: 'the threat indicators',
  }
);

export const EXCEPTION_ITEM_NOT_VALID = (name: string) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.run.exceptionItemNotValid', {
    values: { name },
    defaultMessage: 'The entries of the exception item "{name}" are not valid.',
  });

export const LISTS_NOT_AVAILABLE = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.listsNotAvailable',
  {
    defaultMessage: 'Kibana cannot apply exception items: the lists plugin is not available.',
  }
);

export const ESQL_CHANGED_EXCEPTIONS = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.esqlChangedExceptions',
  {
    defaultMessage:
      'An ES|QL rule takes no filters, so the test removed the events that the exceptions match before the run. "Why" shows these events as not matching the query.',
  }
);

export const AGENT_EXCEPTION_MATCH_RULE_DEFAULT = (
  name: string,
  conditions: string,
  positions: string,
  count: number
) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.agent.exceptionMatchRule', {
    values: { name, conditions, positions, count },
    defaultMessage:
      'The rule exception "{name}" ({conditions}) removes {count, plural, one {event} other {events}} {positions}.',
  });

export const AGENT_EXCEPTION_MATCH_SHARED = (
  name: string,
  listName: string,
  conditions: string,
  positions: string,
  count: number
) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.agent.exceptionMatchShared', {
    values: { name, listName, conditions, positions, count },
    defaultMessage:
      'The exception "{name}" of the shared list "{listName}" ({conditions}) removes {count, plural, one {event} other {events}} {positions}.',
  });

export const AGENT_EXCEPTION_MATCH_ENDPOINT = (
  name: string,
  conditions: string,
  positions: string,
  count: number
) =>
  i18n.translate('xpack.securitySolution.detectionEngine.ruleTests.agent.exceptionMatchEndpoint', {
    values: { name, conditions, positions, count },
    defaultMessage:
      'The Endpoint exception "{name}" ({conditions}) removes {count, plural, one {event} other {events}} {positions}.',
  });

export const RUN_CANCELLED = i18n.translate(
  'xpack.securitySolution.detectionEngine.ruleTests.run.cancelled',
  {
    defaultMessage: 'The run was stopped before this test started.',
  }
);
