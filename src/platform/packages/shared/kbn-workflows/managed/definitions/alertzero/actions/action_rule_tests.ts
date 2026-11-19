/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the "Elastic License
 * 2.0", the "GNU Affero General Public License v3.0 only", and the "Server Side
 * Public License v 1"; you may not use this file except in compliance with, at
 * your election, the "Elastic License 2.0", the "GNU Affero General Public
 * License v3.0 only", or the "Server Side Public License, v 1".
 */

import type { ManagedWorkflowDefinition } from '../../../types';
import { readManagedWorkflowYaml } from '../../read_managed_workflow_yaml';
import {
  ALERTZERO_MANAGED_WORKFLOW_PLUGIN_ID,
  ALERTZERO_RULE_WORKFLOW_MANAGEMENT,
} from '../constants';

/** The actions of the proposals of the rule maintenance worker. They run as the approver. */
export const ALERTZERO_ACTION_SAVE_RULE_TESTS_WORKFLOW_ID =
  'system-alertzero-action-save-rule-tests';
export const ALERTZERO_ACTION_UPDATE_RULE_TEST_WORKFLOW_ID =
  'system-alertzero-action-update-rule-test';
export const ALERTZERO_ACTION_DELETE_RULE_TESTS_WORKFLOW_ID =
  'system-alertzero-action-delete-rule-tests';
export const ALERTZERO_ACTION_REPLACE_RULE_EXCEPTION_WORKFLOW_ID =
  'system-alertzero-action-replace-rule-exception';

export const ALERTZERO_ACTION_SAVE_RULE_TESTS_WORKFLOW = {
  billable: false,
  id: ALERTZERO_ACTION_SAVE_RULE_TESTS_WORKFLOW_ID,
  management: ALERTZERO_RULE_WORKFLOW_MANAGEMENT,
  pluginId: ALERTZERO_MANAGED_WORKFLOW_PLUGIN_ID,
  version: 2,
  get yaml() {
    return readManagedWorkflowYaml(__dirname, 'action_save_rule_tests.yaml');
  },
} as const satisfies ManagedWorkflowDefinition;

export const ALERTZERO_ACTION_UPDATE_RULE_TEST_WORKFLOW = {
  billable: false,
  id: ALERTZERO_ACTION_UPDATE_RULE_TEST_WORKFLOW_ID,
  management: ALERTZERO_RULE_WORKFLOW_MANAGEMENT,
  pluginId: ALERTZERO_MANAGED_WORKFLOW_PLUGIN_ID,
  version: 2,
  get yaml() {
    return readManagedWorkflowYaml(__dirname, 'action_update_rule_test.yaml');
  },
} as const satisfies ManagedWorkflowDefinition;

export const ALERTZERO_ACTION_DELETE_RULE_TESTS_WORKFLOW = {
  billable: false,
  id: ALERTZERO_ACTION_DELETE_RULE_TESTS_WORKFLOW_ID,
  management: ALERTZERO_RULE_WORKFLOW_MANAGEMENT,
  pluginId: ALERTZERO_MANAGED_WORKFLOW_PLUGIN_ID,
  version: 2,
  get yaml() {
    return readManagedWorkflowYaml(__dirname, 'action_delete_rule_tests.yaml');
  },
} as const satisfies ManagedWorkflowDefinition;

export const ALERTZERO_ACTION_REPLACE_RULE_EXCEPTION_WORKFLOW = {
  billable: false,
  id: ALERTZERO_ACTION_REPLACE_RULE_EXCEPTION_WORKFLOW_ID,
  management: ALERTZERO_RULE_WORKFLOW_MANAGEMENT,
  pluginId: ALERTZERO_MANAGED_WORKFLOW_PLUGIN_ID,
  version: 2,
  get yaml() {
    return readManagedWorkflowYaml(__dirname, 'action_replace_rule_exception.yaml');
  },
} as const satisfies ManagedWorkflowDefinition;
