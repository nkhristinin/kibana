/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useMemo, useState } from 'react';
import type { EuiBasicTableColumn } from '@elastic/eui';
import {
  EuiBasicTable,
  EuiButtonEmpty,
  EuiDescriptionList,
  EuiFieldSearch,
  EuiFlexGroup,
  EuiFlexItem,
  EuiFlyoutBody,
  EuiFlyoutFooter,
  EuiFlyoutHeader,
  EuiHealth,
  EuiSpacer,
  EuiText,
  EuiTitle,
} from '@elastic/eui';
import { KbnDangerCallout, KbnInfoCallout } from '@kbn/ui-callout';
import { ALERT_REASON, ALERT_RULE_RULE_ID, ALERT_WORKFLOW_STATUS } from '@kbn/rule-data-utils';
import type {
  RuleTestEvent,
  RuleTestIndicator,
} from '../../../../../common/api/detection_engine/rule_tests';
import { getDocumentValue } from '../../../../../common/detection_engine/rule_tests/utils';
import { ALERT_GROUP_INDEX } from '../../../../../common/field_maps/field_names';
import { ALERTS_QUERY_NAMES } from '../../../../detections/containers/detection_engine/alerts/constants';
import { useQueryAlerts } from '../../../../detections/containers/detection_engine/alerts/use_query';
import { FormattedRelativePreferenceDate } from '../../../../common/components/formatted_date';
import { fetchAlertEvents } from '../../api/api';
import { formatValue } from '../../utils/events';
import * as i18n from '../../translations';

const MAX_ALERTS = 50;
const MAX_FIELD_COLUMNS = 3;
const DEFAULT_COLUMNS = ['host.name', 'user.name'];

const WORKFLOW_STATUS_LABEL: Readonly<Record<string, string>> = {
  open: i18n.WORKFLOW_STATUS_OPEN,
  acknowledged: i18n.WORKFLOW_STATUS_ACKNOWLEDGED,
  closed: i18n.WORKFLOW_STATUS_CLOSED,
};

interface AlertHit {
  _id: string;
  _source: Record<string, unknown>;
}

interface AlertEventsPanelProps {
  titleId: string;
  ruleId: string;
  ruleFields: string[];
  onCancel: () => void;
  /** A note for the rule type, above the alerts. */
  note?: string;
  /** Indicator match alerts also give their matched indicators. */
  onAdd: (
    events: RuleTestEvent[],
    alertId: string,
    indicators: RuleTestIndicator[],
    missingDocuments: number
  ) => void;
}

/**
 * Lists recent alerts of the rule in the child flyout. The user selects one, and Kibana
 * copies its source events, with the privileges of the user.
 */
export const AlertEventsPanel = ({
  titleId,
  ruleId,
  ruleFields,
  note,
  onCancel,
  onAdd,
}: AlertEventsPanelProps) => {
  const [loadingAlertId, setLoadingAlertId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const fieldColumns = useMemo(
    () => [...new Set([...DEFAULT_COLUMNS, ...ruleFields])].slice(0, MAX_FIELD_COLUMNS),
    [ruleFields]
  );

  const query = useMemo(
    () => ({
      size: MAX_ALERTS,
      sort: [{ '@timestamp': { order: 'desc' } }],
      _source: ['@timestamp', ALERT_REASON, ALERT_WORKFLOW_STATUS, ...fieldColumns],
      query: {
        bool: {
          filter: [{ term: { [ALERT_RULE_RULE_ID]: ruleId } }],
          // The building block alerts of a sequence are parts of the sequence alert.
          must_not: [{ exists: { field: ALERT_GROUP_INDEX } }],
        },
      },
    }),
    [fieldColumns, ruleId]
  );
  // The hook gives no error. After loading, a failed query has no data.
  const { loading, data } = useQueryAlerts<AlertHit, unknown>({
    query,
    queryName: ALERTS_QUERY_NAMES.BY_RULE_ID,
  });

  const alerts = useMemo(() => {
    const text = search.trim().toLowerCase();
    return (data?.hits.hits ?? []).filter(
      (hit) =>
        !text ||
        [ALERT_REASON, ...fieldColumns].some((field) =>
          formatValue(getDocumentValue(hit._source, field)).toLowerCase().includes(text)
        )
    );
  }, [data, fieldColumns, search]);

  const addAlertEvents = async (alertId: string) => {
    setLoadingAlertId(alertId);
    setError(null);
    try {
      const {
        events,
        indicators = [],
        missing_documents: missing = 0,
      } = await fetchAlertEvents(alertId);
      onAdd(events, alertId, indicators, missing);
    } catch (fetchError) {
      setError(fetchError?.body?.message ?? fetchError.message);
    } finally {
      setLoadingAlertId(null);
    }
  };

  // The child flyout is narrow. One column holds the time, the status and the field values, so they wrap.
  const columns: Array<EuiBasicTableColumn<AlertHit>> = [
    {
      name: i18n.ALERT_COLUMN_ALERT,
      render: (hit: AlertHit) => {
        const status = String(getDocumentValue(hit._source, ALERT_WORKFLOW_STATUS) ?? '');
        const values = fieldColumns.flatMap((field) => {
          const value = formatValue(getDocumentValue(hit._source, field));
          return value ? [{ title: field, description: value }] : [];
        });
        return (
          <div>
            <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false}>
              <EuiFlexItem grow={false}>
                <EuiText size="s">
                  <FormattedRelativePreferenceDate
                    value={String(getDocumentValue(hit._source, '@timestamp'))}
                  />
                </EuiText>
              </EuiFlexItem>
              <EuiFlexItem grow={false}>
                <EuiHealth color={status === 'open' ? 'primary' : 'subdued'}>
                  {WORKFLOW_STATUS_LABEL[status] ?? status}
                </EuiHealth>
              </EuiFlexItem>
            </EuiFlexGroup>
            {values.length > 0 && (
              <EuiDescriptionList
                type="column"
                compressed
                columnWidths={[2, 3]}
                listItems={values}
              />
            )}
          </div>
        );
      },
    },
    {
      name: i18n.COLUMN_ACTIONS,
      width: '130px',
      align: 'right',
      render: (hit: AlertHit) => (
        <EuiButtonEmpty
          size="xs"
          iconType="plusCircle"
          isLoading={loadingAlertId === hit._id}
          isDisabled={loadingAlertId != null}
          onClick={() => addAlertEvents(hit._id)}
          data-test-subj="ruleTestUseAlertButton"
        >
          {i18n.USE_ALERT}
        </EuiButtonEmpty>
      ),
    },
  ];

  return (
    <>
      <EuiFlyoutHeader hasBorder>
        <EuiTitle size="s">
          <h3 id={titleId}>{i18n.ALERT_MODAL_TITLE}</h3>
        </EuiTitle>
      </EuiFlyoutHeader>
      <EuiFlyoutBody>
        <EuiText size="s" color="subdued">
          <p>{i18n.ALERT_MODAL_HELP}</p>
        </EuiText>
        <EuiSpacer size="m" />
        {note && (
          <>
            <KbnInfoCallout size="s" title={note} />
            <EuiSpacer size="m" />
          </>
        )}
        {error && (
          <>
            <KbnDangerCallout size="s" title={i18n.ALERT_EVENTS_ERROR} text={error} />
            <EuiSpacer size="s" />
          </>
        )}
        {!loading && data == null && (
          <>
            <KbnDangerCallout size="s" title={i18n.ALERTS_LOAD_ERROR} />
            <EuiSpacer size="s" />
          </>
        )}
        <EuiFieldSearch
          fullWidth
          isClearable
          value={search}
          placeholder={i18n.ALERTS_SEARCH}
          aria-label={i18n.ALERTS_SEARCH}
          onChange={(change) => setSearch(change.target.value)}
        />
        <EuiSpacer size="s" />
        <EuiBasicTable<AlertHit>
          tableCaption={i18n.ALERTS_TABLE_CAPTION}
          items={alerts}
          itemId="_id"
          columns={columns}
          loading={loading}
          noItemsMessage={i18n.ALERTS_EMPTY}
          rowProps={(hit: AlertHit) => ({
            title: String(getDocumentValue(hit._source, ALERT_REASON) ?? ''),
          })}
          data-test-subj="ruleTestAlertsTable"
        />
      </EuiFlyoutBody>
      <EuiFlyoutFooter>
        <EuiButtonEmpty onClick={onCancel}>{i18n.CANCEL}</EuiButtonEmpty>
      </EuiFlyoutFooter>
    </>
  );
};
