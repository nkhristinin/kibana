/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useEffect, useMemo, useState } from 'react';
import type { RuleResponse } from '../../../../common/api/detection_engine/model/rule_schema';
import { getRuleIndexPatterns } from '../../../../common/detection_engine/rule_tests/utils';
import { useKibana } from '../../../common/lib/kibana';

/**
 * The index patterns that the rule reads: its index patterns, or the index pattern of its data
 * view. The test editor reads the field types of these indices.
 */
export const useRuleIndexPatterns = (rule: RuleResponse): string[] => {
  const { dataViews } = useKibana().services.data;
  const dataViewId = 'data_view_id' in rule ? rule.data_view_id : undefined;
  const [dataViewPatterns, setDataViewPatterns] = useState<string[]>([]);

  useEffect(() => {
    if (!dataViewId) {
      return;
    }
    let isMounted = true;
    dataViews
      .get(dataViewId)
      .then((dataView) => {
        if (isMounted) {
          setDataViewPatterns(dataView.getIndexPattern().split(','));
        }
      })
      // Without the data view, the editor shows no field types. The run warns about it.
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [dataViewId, dataViews]);

  return useMemo(
    () => (dataViewId ? dataViewPatterns : getRuleIndexPatterns(rule)),
    [dataViewId, dataViewPatterns, rule]
  );
};
