/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { ElasticsearchClient } from '@kbn/core/server';
import { ALERT_RULE_RULE_ID, ALERT_RULE_TYPE } from '@kbn/rule-data-utils';
import { BadRequestError } from '@kbn/securitysolution-es-utils';
import type {
  RuleTestEvent,
  RuleTestIndicator,
} from '../../../../../common/api/detection_engine/rule_tests';
import { DEFAULT_ALERTS_INDEX } from '../../../../../common/constants';
import { ALERT_ANCESTORS } from '../../../../../common/field_maps/field_names';
import {
  INDICATOR_TIMESTAMP_FIELD,
  getDaysBefore,
  getDocumentValue,
  parseTime,
} from '../../../../../common/detection_engine/rule_tests/utils';
import { MAX_RULE_TEST_EVENTS } from '../../../../../common/detection_engine/rule_tests/constants';
import * as i18n from './translations';

interface Ancestor {
  id: string;
  index: string;
  type: string;
}

const isEventAncestor = (value: unknown): value is Ancestor => {
  const ancestor = value as Partial<Ancestor> | null;
  return (
    typeof ancestor?.id === 'string' &&
    typeof ancestor?.index === 'string' &&
    ancestor.index.length > 0 &&
    ancestor.type === 'event'
  );
};

interface MatchedIndicator {
  id: string;
  index: string;
}

/** The indicators that an indicator match alert matched, from `threat.enrichments`. */
const getMatchedIndicators = (alert: Record<string, unknown>): MatchedIndicator[] => {
  const enrichments = [getDocumentValue(alert, 'threat.enrichments') ?? []].flat() as Array<{
    matched?: { id?: unknown; index?: unknown };
  }>;
  const matched = enrichments.flatMap(({ matched: { id, index } = {} }) =>
    typeof id === 'string' && typeof index === 'string' ? [{ id, index }] : []
  );
  return matched
    .filter(
      (item, position) =>
        matched.findIndex(({ id, index }) => id === item.id && index === item.index) === position
    )
    .slice(0, MAX_RULE_TEST_EVENTS);
};

/**
 * Reads the matched indicators as the current user. The age of an indicator at the alert
 * becomes its age at the test run, so the threat query of the rule reads it the same way.
 */
const readMatchedIndicators = async (
  esClient: ElasticsearchClient,
  matched: MatchedIndicator[],
  alert: Record<string, unknown>
): Promise<RuleTestIndicator[]> => {
  if (matched.length === 0) {
    return [];
  }
  const alertTime = parseTime(getDocumentValue(alert, '@timestamp')) ?? Date.now();
  const { docs } = await esClient.mget<Record<string, unknown>>({
    docs: matched.map(({ id, index }) => ({ _id: id, _index: index })),
  });
  return docs.flatMap((doc) =>
    'found' in doc && doc.found && doc._source
      ? [
          {
            _index: doc._index,
            _source: doc._source,
            days_before_run: getDaysBefore(
              parseTime(getDocumentValue(doc._source, INDICATOR_TIMESTAMP_FIELD)),
              alertTime
            ),
          },
        ]
      : []
  );
};

export class AlertEventsNotFoundError extends Error {
  public readonly statusCode = 404;
}

/**
 * Reads the source events of a detection alert, as the current user. The alert keeps links to
 * its source events in `kibana.alert.ancestors`. An EQL sequence alert links to the events of
 * all steps of the sequence, in order. An indicator match alert also gives its matched indicators.
 */
export const getAlertEvents = async ({
  esClient,
  spaceId,
  alertId,
}: {
  esClient: ElasticsearchClient;
  spaceId: string;
  alertId: string;
}): Promise<{
  events: RuleTestEvent[];
  indicators: RuleTestIndicator[];
  /** Source events and indicators that the user cannot read, or that are deleted. */
  missingDocuments: number;
  /** The `rule_id` of the rule that created the alert. */
  ruleId: string | undefined;
}> => {
  const response = await esClient.search<Record<string, unknown>>({
    index: `${DEFAULT_ALERTS_INDEX}-${spaceId}`,
    size: 1,
    query: { ids: { values: [alertId] } },
    _source: [
      ALERT_ANCESTORS,
      ALERT_RULE_TYPE,
      ALERT_RULE_RULE_ID,
      'threat.enrichments',
      '@timestamp',
    ],
  });
  const alert = response.hits.hits[0]?._source;
  if (!alert) {
    throw new AlertEventsNotFoundError(i18n.ALERT_NOT_FOUND(alertId));
  }

  const ruleType = getDocumentValue(alert, ALERT_RULE_TYPE);
  if (ruleType === 'threshold') {
    throw new BadRequestError(i18n.THRESHOLD_ALERT_NO_EVENTS);
  }

  const ancestors = getDocumentValue(alert, ALERT_ANCESTORS);
  const eventAncestors = (Array.isArray(ancestors) ? ancestors : [])
    .filter(isEventAncestor)
    .slice(0, MAX_RULE_TEST_EVENTS);
  if (eventAncestors.length === 0) {
    throw new BadRequestError(i18n.ALERT_NO_EVENTS);
  }

  const { docs } = await esClient.mget<Record<string, unknown>>({
    docs: eventAncestors.map(({ id, index }) => ({ _id: id, _index: index })),
  });
  const events = docs.flatMap((doc) =>
    'found' in doc && doc.found && doc._source ? [{ _index: doc._index, _source: doc._source }] : []
  );
  if (events.length === 0) {
    throw new AlertEventsNotFoundError(i18n.ALERT_EVENTS_NOT_AVAILABLE);
  }
  const matchedIndicators = ruleType === 'threat_match' ? getMatchedIndicators(alert) : [];
  const indicators = await readMatchedIndicators(esClient, matchedIndicators, alert);
  const ruleId = getDocumentValue(alert, ALERT_RULE_RULE_ID);
  return {
    events,
    indicators,
    missingDocuments:
      eventAncestors.length - events.length + matchedIndicators.length - indicators.length,
    ruleId: typeof ruleId === 'string' ? ruleId : undefined,
  };
};
