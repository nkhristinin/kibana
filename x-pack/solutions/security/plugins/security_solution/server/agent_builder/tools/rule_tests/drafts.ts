/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { v4 as uuidv4 } from 'uuid';
import { ToolResultType } from '@kbn/agent-builder-common/tools/tool_result';
import type { ToolHandlerContext } from '@kbn/agent-builder-server';
import { SecurityAgentBuilderAttachments } from '../../../../common/constants';
import type { RuleResponse } from '../../../../common/api/detection_engine/model/rule_schema';
import type {
  RuleTestStatus,
  RuleTestUpdateProps,
} from '../../../../common/api/detection_engine/rule_tests';
import { MAX_RULE_TESTS_PER_RULE } from '../../../../common/detection_engine/rule_tests/constants';
import type {
  RuleTestCoverageItem,
  RuleTestDraftItem,
} from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { MAX_AI_RULE_TESTS } from '../../../../common/detection_engine/rule_tests/agent_attachment';
import { createRuleTestsClient } from '../../../lib/detection_engine/rule_tests/logic/rule_tests_client';
import { runRuleTestsRequest } from '../../../lib/detection_engine/rule_tests/logic/run_rule_tests_request';
import { formatRuleTestExpected } from '../../attachments/rule_tests';
import type { RuleTestToolsDeps } from './shared';
import { getRunDeps, getWhy, saveAttachment } from './shared';

/** A draft before its run. */
export type DraftInput = RuleTestUpdateProps & { warning?: string; origin?: string };

const FALSE_POSITIVE_STILL_ALERTS =
  'The rule still alerts on this false positive. Save the test to keep the decision of the analyst: it fails until an exception or a query change removes this event.';
const DRAFT_FAILS =
  'This draft fails on the saved rule. Check the events and the expected result before you save it.';

const getDraftWarning = (
  draft: DraftInput,
  status: RuleTestStatus,
  reason: string
): string | undefined => {
  if (draft.warning) {
    return draft.warning;
  }
  if (status === 'failed') {
    return draft.source.alert_id && draft.expected.outcome === 'no_alert'
      ? FALSE_POSITIVE_STILL_ALERTS
      : DRAFT_FAILS;
  }
  return status === 'error' ? `The draft did not run: ${reason}` : undefined;
};

/**
 * Runs the drafts on the saved rule (one run, shared temporary indices), and shows them in a
 * card of proposed tests. Nothing is saved: the user saves the selected drafts in the card.
 */
export const proposeDrafts = async ({
  deps,
  context,
  rule,
  drafts,
  note,
  gap,
  coverage,
}: {
  deps: RuleTestToolsDeps;
  context: ToolHandlerContext;
  rule: RuleResponse;
  drafts: DraftInput[];
  note?: string;
  /** The gap that drafts above the soft limit of tests close. */
  gap?: string;
  coverage?: RuleTestCoverageItem[];
}) => {
  const runDeps = await getRunDeps(deps, context);
  const tests = await createRuleTestsClient(context.savedObjectsClient).findSummariesByRuleId(
    rule.rule_id
  );
  const freeSlots = Math.max(0, MAX_RULE_TESTS_PER_RULE - tests.length);
  let started = 0;
  const { results } = await runRuleTestsRequest(
    runDeps,
    { rule_id: rule.rule_id },
    {
      onTestStart: (_, position) => {
        started += 1;
        context.events.reportProgress(
          `Draft ${started} of ${drafts.length}: ${drafts[position]?.name ?? ''}`
        );
      },
    },
    { drafts: drafts.map(({ expected, events, indicators }) => ({ expected, events, indicators })) }
  );

  const items: RuleTestDraftItem[] = drafts.map(({ warning: _warning, ...draft }, position) => {
    const result = results[position]?.result;
    const warning = result
      ? getDraftWarning(drafts[position], result.status, result.reason)
      : undefined;
    return {
      ...draft,
      draft_id: uuidv4(),
      ...(result
        ? { result: { status: result.status, reason: result.reason, why: getWhy(result) } }
        : {}),
      ...(warning ? { warning } : {}),
    };
  });
  const capacityNote =
    items.length > freeSlots
      ? `The rule can take ${freeSlots} more tests. Select ${freeSlots} drafts or less.`
      : undefined;
  const card = await saveAttachment(context.attachments, {
    id: `security-rule-test-drafts-${uuidv4()}`,
    type: SecurityAgentBuilderAttachments.ruleTestDrafts,
    description: `Proposed rule tests: ${rule.name}`,
    data: {
      attachmentLabel: `Proposed rule tests: ${rule.name}`,
      rule_id: rule.rule_id,
      rule_object_id: rule.id,
      rule_name: rule.name,
      drafts: items,
      free_slots: freeSlots,
      existing_tests: tests.length,
      ...(gap ? { gap } : {}),
      ...(coverage?.length ? { coverage } : {}),
      ...(note || capacityNote ? { note: [note, capacityNote].filter(Boolean).join(' ') } : {}),
    },
  });

  return {
    results: [
      {
        type: ToolResultType.other,
        data: {
          ...card,
          message:
            'Render the card. Nothing is saved: the user selects drafts and saves them with the button of the card. Keep your answer short: the card shows each draft and its result.',
          free_slots: freeSlots,
          existing_tests: tests.length,
          soft_limit: MAX_AI_RULE_TESTS,
          drafts: items.map(({ name, expected, events, result, warning, source, origin }) => ({
            name,
            ...(origin ? { origin } : {}),
            expected: formatRuleTestExpected(expected),
            events_count: events.length,
            ...(source.alert_id ? { alert_id: source.alert_id } : {}),
            run_on_saved_rule: result?.status ?? 'not run',
            ...(warning ? { warning } : {}),
          })),
        },
      },
    ],
  };
};
