/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { EuiCallOut, EuiLoadingSpinner } from '@elastic/eui';
import { useRule } from '../../../detection_engine/rule_management/logic/use_rule';
import { RuleTestsTab } from '../../../detection_engine/rule_tests/components/rule_tests_tab';
import * as i18n from './translations';

/**
 * The tests of the rule in the canvas of the chat: search, filters, and each test with its
 * events and its "Why". "Run" and "Edit" work as in the Tests tab, without leaving the chat.
 */
export const RuleTestsCanvas = ({ ruleObjectId }: { ruleObjectId: string }) => {
  const { data: rule, isLoading } = useRule(ruleObjectId, false);
  if (isLoading) {
    return <EuiLoadingSpinner />;
  }
  if (!rule) {
    return (
      <EuiCallOut
        announceOnMount
        color="warning"
        iconType="warning"
        size="s"
        title={i18n.RULE_NOT_LOADED}
      />
    );
  }
  return <RuleTestsTab rule={rule} isReadOnly={false} showDetails hideAskAi />;
};
