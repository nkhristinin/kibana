/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { SecuritySolutionPluginRouter } from '../../../../types';
import type { RunRulePreviewDeps } from '../../rule_preview/api/preview_rules/run_rule_preview';
import type { WorkflowsManagementApi } from '../logic/maintenance/worker_reviews';
import { buildMaintenanceProposalRoute } from './build_maintenance_proposal_route';
import { bulkCreateRuleTestsRoute } from './bulk_create_rule_tests_route';
import { bulkDeleteRuleTestsRoute } from './bulk_delete_rule_tests_route';
import { cancelBulkRuleTestsRoute } from './cancel_bulk_rule_tests_route';
import { createRuleTestRoute } from './create_rule_test_route';
import { deleteRuleTestRoute } from './delete_rule_test_route';
import { findRuleTestsRoute } from './find_rule_tests_route';
import { getRuleTestAlertEventsRoute } from './get_alert_events_route';
import { getBulkRuleTestsStatusRoute } from './get_bulk_rule_tests_status_route';
import { getRuleTestRoute } from './get_rule_test_route';
import { getFailedRuleTestsByRuleRoute } from './get_failed_rule_tests_by_rule_route';
import { getMaintenanceCandidatesRoute } from './get_maintenance_candidates_route';
import { runBulkRuleTestsBatchRoute } from './run_bulk_rule_tests_batch_route';
import { runRuleTestsRoute } from './run_rule_tests_route';
import { saveRuleTestResultsRoute } from './save_rule_test_results_route';
import { selectBulkRuleTestsRulesRoute } from './select_bulk_rule_tests_rules_route';
import { startBulkRuleTestsRoute } from './start_bulk_rule_tests_route';
import { updateRuleTestRoute } from './update_rule_test_route';

export const registerRuleTestsRoutes = (
  router: SecuritySolutionPluginRouter,
  previewDeps: RunRulePreviewDeps,
  getWorkflowsApi: () => WorkflowsManagementApi | undefined
) => {
  findRuleTestsRoute(router);
  getRuleTestRoute(router);
  getFailedRuleTestsByRuleRoute(router);
  createRuleTestRoute(router);
  bulkCreateRuleTestsRoute(router);
  updateRuleTestRoute(router);
  deleteRuleTestRoute(router);
  bulkDeleteRuleTestsRoute(router);
  runRuleTestsRoute(router, previewDeps);
  saveRuleTestResultsRoute(router);
  getRuleTestAlertEventsRoute(router);
  getMaintenanceCandidatesRoute(router, previewDeps, getWorkflowsApi);
  buildMaintenanceProposalRoute(router, previewDeps);
  startBulkRuleTestsRoute(router, previewDeps, getWorkflowsApi);
  selectBulkRuleTestsRulesRoute(router);
  runBulkRuleTestsBatchRoute(router, previewDeps);
  getBulkRuleTestsStatusRoute(router, getWorkflowsApi);
  cancelBulkRuleTestsRoute(router, getWorkflowsApi);
};
