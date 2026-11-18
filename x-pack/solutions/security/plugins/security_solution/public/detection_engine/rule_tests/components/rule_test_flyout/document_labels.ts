/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { RuleTestIndicator } from '../../../../../common/api/detection_engine/rule_tests';
import * as i18n from '../../translations';

/** The documents of a test: its events, or the threat indicators of an indicator match rule. */
export type TestDocumentKind = 'event' | 'indicator';

/** An event or an indicator. Only an indicator has an age at the run. */
export type TestDocument = RuleTestIndicator;

interface TestDocumentLabels {
  title: (position: number) => string;
  newTitle: string;
  copy: (position: number) => string;
  remove: (position: number) => string;
  addToTest: string;
  addN: (count: number) => string;
  pasteTitle: string;
  pasteHelp: string;
  ruleFieldsSection: (count: number) => string;
  timelineLabel: string;
}

export const DOCUMENT_LABELS: Readonly<Record<TestDocumentKind, TestDocumentLabels>> = {
  event: {
    title: i18n.EVENT_TITLE,
    newTitle: i18n.NEW_EVENT,
    copy: i18n.COPY_EVENT,
    remove: i18n.DELETE_EVENT,
    addToTest: i18n.ADD_EVENT_TO_TEST,
    addN: i18n.ADD_N_EVENTS,
    pasteTitle: i18n.PASTE_TITLE,
    pasteHelp: i18n.PASTE_HELP,
    ruleFieldsSection: i18n.RULE_FIELDS_SECTION,
    timelineLabel: i18n.EVENTS_TIMELINE_LABEL,
  },
  indicator: {
    title: i18n.INDICATOR_TITLE,
    newTitle: i18n.NEW_INDICATOR,
    copy: i18n.COPY_INDICATOR,
    remove: i18n.DELETE_INDICATOR,
    addToTest: i18n.ADD_INDICATOR_TO_TEST,
    addN: i18n.ADD_N_INDICATORS,
    pasteTitle: i18n.PASTE_INDICATORS_TITLE,
    pasteHelp: i18n.PASTE_INDICATORS_HELP,
    ruleFieldsSection: i18n.INDICATOR_FIELDS_SECTION,
    timelineLabel: i18n.INDICATORS_TIMELINE_LABEL,
  },
};
