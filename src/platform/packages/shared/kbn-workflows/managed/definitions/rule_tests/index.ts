/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the "Elastic License
 * 2.0", the "GNU Affero General Public License v3.0 only", and the "Server Side
 * Public License v 1"; you may not use this file except in compliance with, at
 * your election, the "Elastic License 2.0", the "GNU Affero General Public
 * License v3.0 only", or the "Server Side Public License, v 1".
 */

import type { ManagedWorkflowDefinition } from '../../types';
import { readManagedWorkflowYaml } from '../read_managed_workflow_yaml';

export const SECURITY_BULK_RULE_TESTS_WORKFLOW_ID = 'system-security-bulk-rule-tests';

// Installed once in the global space. The rules page starts it in the space of the user, with the
// request of the user, so each run reads and writes the rules and tests of that space only.
export const SECURITY_BULK_RULE_TESTS_WORKFLOW = {
  id: SECURITY_BULK_RULE_TESTS_WORKFLOW_ID,
  pluginId: 'securitySolution',
  version: 1,
  billable: false,
  get yaml() {
    return readManagedWorkflowYaml(__dirname, 'bulk_rule_tests.yaml');
  },
  // The "Run tests" bulk action of the rules table fails when the workflow is off.
  management: {
    lifecycle: 'static',
    versionStrategy: 'auto',
    enablement: 'enforced',
  },
} as const satisfies ManagedWorkflowDefinition;
