/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { EuiCallOut, EuiFlexGroup, EuiLink, EuiResizableContainer, EuiSpacer } from '@elastic/eui';
import { FormattedMessage } from '@kbn/i18n-react';
import type { AppHeaderTab } from '@kbn/app-header';
import type { FC } from 'react';
import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ruleTypeMappings } from '@kbn/securitysolution-rules';
import { ENDPOINT_ARTIFACT_LISTS } from '@kbn/securitysolution-list-constants';
import { useGetEndpointExceptionsPerPolicyOptIn } from '../../../../management/hooks/artifacts/use_endpoint_per_policy_opt_in';
import { EndpointExceptionsMovedCallout } from '../../../../exceptions/components/endpoint_exceptions_moved_callout';
import { useConfirmValidationErrorsModal } from '../../../../common/hooks/use_confirm_validation_errors_modal';
import { useAppToasts } from '../../../../common/hooks/use_app_toasts';
import { isEsqlRule } from '../../../../../common/detection_engine/utils';
import { RulePreview } from '../../components/rule_preview';
import type {
  RuleCreateProps,
  RuleResponse,
  RuleUpdateProps,
} from '../../../../../common/api/detection_engine/model/rule_schema';
import { useRule, useUpdateRule } from '../../../rule_management/logic';
import { useListsConfig } from '../../../../detections/containers/detection_engine/lists/use_lists_config';
import { SecuritySolutionPageWrapper } from '../../../../common/components/page_wrapper';
import {
  getDetectionEngineUrl,
  getRuleDetailsUrl,
} from '../../../../common/components/link_to/redirect_to_detection_engine';
import { SpyRoute } from '../../../../common/utils/route/spy_routes';
import { useUserData } from '../../../../detections/components/user_info';
import { StepPanel } from '../../../rule_creation/components/step_panel';
import { StepAboutRule } from '../../components/step_about_rule';
import { StepDefineRule } from '../../components/step_define_rule';
import { useExperimentalFeatureFieldsTransform } from '../../components/step_define_rule/use_experimental_feature_fields_transform';
import { StepScheduleRule } from '../../components/step_schedule_rule';
import { StepRuleActions } from '../../../rule_creation/components/step_rule_actions';
import { formatRule, getApiOnlyThreatMatchFields } from '../rule_creation/helpers';
import {
  getActionMessageParams,
  getStepsData,
  MaxWidthEuiFlexItem,
  redirectToDetections,
} from '../../../common/helpers';
import * as ruleI18n from '../../../common/translations';
import type { DefineStepRule } from '../../../common/types';
import { RuleStep } from '../../../common/types';
import * as i18n from './translations';
import { SecurityPageName } from '../../../../app/types';
import { ruleStepsOrder } from '../../../common/utils';
import { useKibana, useUiSetting$ } from '../../../../common/lib/kibana';
import { APP_UI_ID, DEFAULT_INDEX_KEY } from '../../../../../common/constants';
import { useStartTransaction } from '../../../../common/lib/apm/use_start_transaction';
import { SINGLE_RULE_ACTIONS } from '../../../../common/lib/apm/user_actions';
import { useGetSavedQuery } from '../../../common/use_get_saved_query';
import { extractValidationMessages } from '../../../rule_creation/logic/extract_validation_messages';
import { VALIDATION_WARNING_CODE_FIELD_NAME_MAP } from '../../../rule_creation/constants/validation_warning_codes';
import { useRuleForms, useRuleIndexPattern } from '../form';
import { useEsqlIndex, useEsqlQueryForAboutStep } from '../../hooks';
import { RuleFormAppHeader } from '..';
import { usePrebuiltRulesCustomizationStatus } from '../../../rule_management/logic/prebuilt_rules/use_prebuilt_rules_customization_status';
import { ALERT_SUPPRESSION_FIELDS_FIELD_NAME } from '../../../rule_creation/components/alert_suppression_edit';
import { usePrebuiltRuleCustomizationUpsellingMessage } from '../../../rule_management/logic/prebuilt_rules/use_prebuilt_rule_customization_upselling_message';
import { useRuleUpdateCallout } from '../../../rule_management/hooks/use_rule_update_callout';
import { useUserPrivileges } from '../../../../common/components/user_privileges';
import { useAddRuleAttachmentToChatMenuItem } from '../../components/add_rule_attachment_to_chat_button';
import { useGetSecuritySolutionUrl } from '../../../../common/components/link_to';
import { PAGE_TITLE as RULE_DETAILS_PAGE_TITLE } from '../../../rule_details_ui/pages/rule_details/translations';
import { useAgentBuilderRuleCreation } from '../rule_creation/hooks/use_agent_builder_rule_creation';
import { RuleCreationEventTypes } from '../../../../common/lib/telemetry/types';
import { EditRuleFormButtons } from './edit_rule_form_buttons';
import { saveRuleTestResults } from '../../../rule_tests/api/api';
import type { RuleEditTestsRun } from '../../../rule_tests/hooks/use_rule_edit_tests';
import {
  summarizeRuleEditRun,
  useRuleEditTests,
} from '../../../rule_tests/hooks/use_rule_edit_tests';
import type { RulePreviewPanelTab } from '../../../rule_tests/components/rule_edit_tests';
import {
  RuleEditTestsPanel,
  RulePreviewPanelTabs,
  RuleTestsRunModal,
} from '../../../rule_tests/components/rule_edit_tests';
import * as ruleTestsI18n from '../../../rule_tests/translations';
import { useAskAiAboutRuleTests } from '../../../rule_tests/hooks/use_ask_ai_about_rule_tests';

const SAVE_AFTER_PASS_DELAY_MS = 600;

const EditRulePageComponent: FC<{ rule: RuleResponse }> = ({ rule }) => {
  const { addSuccess, addWarning } = useAppToasts();
  const { application, triggersActionsUi, telemetry, aiRuleCreation } = useKibana().services;
  const { navigateToApp } = application;
  const [{ loading: userInfoLoading, isSignalIndexExists, isAuthenticated, hasEncryptionKey }] =
    useUserData();
  const { loading: listsConfigLoading, needsConfiguration: needsListsConfiguration } =
    useListsConfig();
  const {
    rules: { edit: canEditRules, read: canReadRules },
    investigationGuide: { edit: canEditInvestigationGuides },
    customHighlightedFields: { edit: canEditCustomHighlightedFields },
  } = useUserPrivileges().rulesPrivileges;
  const hasRulePermissionsForEditPage =
    canEditRules ||
    (canReadRules && canEditInvestigationGuides) ||
    (canReadRules && canEditCustomHighlightedFields);

  const { isRulesCustomizationEnabled } = usePrebuiltRulesCustomizationStatus();
  const isRuleEditable = isRulesCustomizationEnabled || !rule.immutable;

  const prebuiltCustomizationUpsellingMessage = usePrebuiltRuleCustomizationUpsellingMessage(
    'prebuilt_rule_customization_description'
  );

  const { detailName: ruleId } = useParams<{ detailName: string }>();

  const getStartingActiveStep = () => {
    if (isRuleEditable) {
      return canEditRules ? RuleStep.defineRule : RuleStep.aboutRule;
    } else {
      return RuleStep.ruleActions;
    }
  };

  const [activeStep, setActiveStep] = useState<RuleStep>(getStartingActiveStep());
  const { mutateAsync: updateRule, isLoading } = useUpdateRule();
  const [isRulePreviewVisible, setIsRulePreviewVisible] = useState(true);
  const [previewPanelTab, setPreviewPanelTab] = useState<RulePreviewPanelTab>('preview');
  /**
   * The modal of "Run N tests and save": `run` is null while the tests run. After the run, a test
   * that fails or does not run keeps the modal open (the user decides to review the tests or to
   * save anyway); with all tests passed, `isSaving` is true while the rule saves.
   */
  const [testsRunModal, setTestsRunModal] = useState<{
    run: RuleEditTestsRun | null;
    isSaving?: boolean;
  } | null>(null);
  const previewPanelRef = useRef<HTMLDivElement>(null);
  const collapseFn = useRef<() => void | undefined>();
  const [isQueryBarValid, setIsQueryBarValid] = useState(false);

  const getSecuritySolutionUrl = useGetSecuritySolutionUrl();
  const back = useMemo(
    () => ({
      label: rule?.name ?? RULE_DETAILS_PAGE_TITLE,
      href: getSecuritySolutionUrl({
        deepLinkId: SecurityPageName.rules,
        path: getRuleDetailsUrl(ruleId ?? ''),
      }),
    }),
    [getSecuritySolutionUrl, rule?.name, ruleId]
  );

  const [indicesConfig] = useUiSetting$<string[]>(DEFAULT_INDEX_KEY);

  const { aboutRuleData, defineRuleData, scheduleRuleData, ruleActionsData } = getStepsData({
    rule,
  });

  const {
    defineStepForm,
    defineStepData,
    aboutStepForm,
    aboutStepData,
    scheduleStepForm,
    scheduleStepData,
    actionsStepForm,
    actionsStepData,
    handleNewConnectorCreated,
  } = useRuleForms({
    defineStepDefault: defineRuleData,
    aboutStepDefault: aboutRuleData,
    scheduleStepDefault: scheduleRuleData,
    actionsStepDefault: ruleActionsData,
  });

  const { isAiRuleUpdateRef } = useAgentBuilderRuleCreation({
    defineStepForm,
    aboutStepForm,
    scheduleStepForm,
    actionsStepForm,
    defineStepData,
    aboutStepData,
    scheduleStepData,
    actionsStepData,
    actionTypeRegistry: triggersActionsUi.actionTypeRegistry,
    // From the URL, not `rule?.id` — available synchronously at mount, before the rule loads.
    pageRuleId: ruleId,
  });

  const { modal: confirmSavingWithWarningModal, confirmValidationErrors } =
    useConfirmValidationErrorsModal();

  const esqlQueryForAboutStep = useEsqlQueryForAboutStep({ defineStepData, activeStep });

  const esqlIndex = useEsqlIndex(defineStepData.queryBar.query.query, defineStepData.ruleType);

  const memoizedIndex = useMemo(
    () => (isEsqlRule(defineStepData.ruleType) ? esqlIndex : defineStepData.index),
    [defineStepData.index, esqlIndex, defineStepData.ruleType]
  );

  const loading = userInfoLoading || listsConfigLoading;
  const { isSavedQueryLoading, savedQuery } = useGetSavedQuery({
    savedQueryId: 'saved_id' in rule ? rule.saved_id : undefined,
    ruleType: rule?.type,
  });

  // Since in the edit step we start with an existing rule, we assume that
  // the steps are valid if isValid is undefined. Once the user triggers validation by
  // trying to submit the edits, the isValid statuses will be tracked and the callout appears
  // if some steps are invalid
  const stepIsValid = useCallback(
    (step: RuleStep): boolean => {
      switch (step) {
        case RuleStep.defineRule:
          return defineStepForm.isValid ?? true;
        case RuleStep.aboutRule:
          return aboutStepForm.isValid ?? true;
        case RuleStep.scheduleRule:
          return scheduleStepForm.isValid ?? true;
        case RuleStep.ruleActions:
          return actionsStepForm.isValid ?? true;
        default:
          return true;
      }
    },
    [
      aboutStepForm.isValid,
      actionsStepForm.isValid,
      defineStepForm.isValid,
      scheduleStepForm.isValid,
    ]
  );

  const invalidSteps = ruleStepsOrder.filter((step) => {
    return !stepIsValid(step);
  });
  const actionMessageParams = useMemo(() => getActionMessageParams(rule?.type), [rule?.type]);

  const { indexPattern, isIndexPatternLoading, isIndexPatternSettled } = useRuleIndexPattern({
    dataSourceType: defineStepData.dataSourceType,
    index: memoizedIndex,
    dataViewId: defineStepData.dataViewId,
  });

  const customizationDisabledTooltip =
    !isRuleEditable && !isRulesCustomizationEnabled
      ? prebuiltCustomizationUpsellingMessage
      : undefined;

  const tabs = useMemo(
    () => [
      {
        'data-test-subj': 'edit-rule-define-tab',
        id: RuleStep.defineRule,
        name: ruleI18n.DEFINITION,
        disabled: !isRuleEditable || !canEditRules,
        tooltip: customizationDisabledTooltip,
        content: (
          <div
            style={{
              display: activeStep === RuleStep.defineRule ? undefined : 'none',
            }}
          >
            <EuiSpacer />
            <StepPanel loading={loading || isSavedQueryLoading} title={ruleI18n.DEFINITION}>
              {!isSavedQueryLoading && (
                <StepDefineRule
                  isLoading={loading || isLoading || isSavedQueryLoading}
                  isUpdateView
                  indicesConfig={indicesConfig}
                  defaultSavedQuery={savedQuery}
                  form={defineStepForm}
                  key="defineStep"
                  indexPattern={indexPattern}
                  isIndexPatternLoading={isIndexPatternLoading}
                  isQueryBarValid={isQueryBarValid}
                  setIsQueryBarValid={setIsQueryBarValid}
                  index={memoizedIndex}
                  threatIndex={defineStepData.threatIndex}
                  alertSuppressionFields={defineStepData[ALERT_SUPPRESSION_FIELDS_FIELD_NAME]}
                  dataSourceType={defineStepData.dataSourceType}
                  shouldLoadQueryDynamically={defineStepData.shouldLoadQueryDynamically}
                  queryBarTitle={defineStepData.queryBar.title}
                  queryBarSavedId={defineStepData.queryBar.saved_id}
                />
              )}
              <EuiSpacer />
            </StepPanel>
          </div>
        ),
      },
      {
        'data-test-subj': 'edit-rule-about-tab',
        id: RuleStep.aboutRule,
        name: ruleI18n.ABOUT,
        disabled: !isRuleEditable,
        tooltip: customizationDisabledTooltip,
        content: (
          <div
            style={{
              display: activeStep === RuleStep.aboutRule ? undefined : 'none',
            }}
          >
            <EuiSpacer />
            <StepPanel loading={loading} title={ruleI18n.ABOUT}>
              {aboutStepData != null && defineStepData != null && (
                <StepAboutRule
                  isLoading={isLoading}
                  isUpdateView
                  ruleType={defineStepData.ruleType}
                  machineLearningJobId={defineStepData.machineLearningJobId}
                  index={memoizedIndex}
                  dataViewId={defineStepData.dataViewId}
                  timestampOverride={aboutStepData.timestampOverride}
                  form={aboutStepForm}
                  esqlQuery={esqlQueryForAboutStep}
                  key="aboutStep"
                  ruleSource={rule.rule_source}
                />
              )}
              <EuiSpacer />
            </StepPanel>
          </div>
        ),
      },
      {
        'data-test-subj': 'edit-rule-schedule-tab',
        id: RuleStep.scheduleRule,
        name: ruleI18n.SCHEDULE,
        disabled: !isRuleEditable || !canEditRules,
        tooltip: customizationDisabledTooltip,
        content: (
          <div
            style={{
              display: activeStep === RuleStep.scheduleRule ? undefined : 'none',
            }}
          >
            <EuiSpacer />
            <StepPanel loading={loading} title={ruleI18n.SCHEDULE}>
              {scheduleStepData != null && (
                <StepScheduleRule
                  isLoading={isLoading}
                  isUpdateView
                  form={scheduleStepForm}
                  key="scheduleStep"
                />
              )}
              <EuiSpacer />
            </StepPanel>
          </div>
        ),
      },
      {
        'data-test-subj': 'edit-rule-actions-tab',
        id: RuleStep.ruleActions,
        name: ruleI18n.ACTIONS,
        content: (
          <div
            style={{
              display: activeStep === RuleStep.ruleActions ? undefined : 'none',
            }}
          >
            <EuiSpacer />
            <StepPanel loading={loading}>
              {actionsStepData != null && (
                <StepRuleActions
                  ruleId={rule?.id}
                  ruleTypeId={ruleTypeMappings[rule?.type]}
                  isLoading={isLoading}
                  isUpdateView
                  actionMessageParams={actionMessageParams}
                  summaryActionMessageParams={actionMessageParams}
                  form={actionsStepForm}
                  key="actionsStep"
                  ruleInterval={scheduleStepData.interval}
                  onNewConnectorCreated={handleNewConnectorCreated}
                />
              )}
              <EuiSpacer />
            </StepPanel>
          </div>
        ),
      },
    ],
    [
      isRuleEditable,
      canEditRules,
      customizationDisabledTooltip,
      activeStep,
      loading,
      isSavedQueryLoading,
      isLoading,
      indicesConfig,
      savedQuery,
      defineStepForm,
      indexPattern,
      isIndexPatternLoading,
      isQueryBarValid,
      memoizedIndex,
      defineStepData,
      aboutStepData,
      aboutStepForm,
      esqlQueryForAboutStep,
      rule.rule_source,
      rule?.id,
      rule?.type,
      scheduleStepData,
      scheduleStepForm,
      actionsStepData,
      actionMessageParams,
      actionsStepForm,
      handleNewConnectorCreated,
    ]
  );

  const headerTabs = useMemo<AppHeaderTab[]>(
    () =>
      tabs.map(({ id, name, disabled, tooltip, 'data-test-subj': dataTestSubj }) => ({
        id,
        label: name,
        isSelected: id === activeStep,
        onClick: () => setActiveStep(id),
        disabled,
        toolTipContent: tooltip,
        'data-test-subj': dataTestSubj,
      })),
    [tabs, activeStep]
  );

  const { startTransaction } = useStartTransaction();

  const defineFieldsTransform = useExperimentalFeatureFieldsTransform<DefineStepRule>();

  /** The rule in the form, for the tests on the Tests tab of the right panel and before a save. */
  const changedRule = useMemo((): RuleCreateProps | undefined => {
    if (!isRuleEditable || !rule) {
      return undefined;
    }
    return {
      ...formatRule<RuleCreateProps>(
        defineFieldsTransform({ ...defineStepData }),
        aboutStepData,
        scheduleStepData,
        actionsStepData,
        triggersActionsUi.actionTypeRegistry,
        rule.exceptions_list
      ),
      ...getApiOnlyThreatMatchFields(rule),
    } as RuleCreateProps;
  }, [
    aboutStepData,
    actionsStepData,
    defineFieldsTransform,
    defineStepData,
    isRuleEditable,
    rule,
    scheduleStepData,
    triggersActionsUi.actionTypeRegistry,
  ]);
  const ruleEditTests = useRuleEditTests({ rule, changedRule });
  const askAiAboutTests = useAskAiAboutRuleTests(rule);

  /** "3 of 3 rule tests pass", with the tests that failed or did not run. */
  const showTestsSummary = useCallback(
    (testsRun: RuleEditTestsRun) => {
      const { passed, total, failed, notRun } = summarizeRuleEditRun(testsRun, ruleEditTests.tests);
      const names = (items: typeof failed) => items.map(({ test }) => test.name).join(', ');
      const text = [
        failed.length ? ruleTestsI18n.SAVE_SUMMARY_FAILED(names(failed)) : '',
        notRun.length ? ruleTestsI18n.SAVE_SUMMARY_NOT_RUN(names(notRun)) : '',
      ]
        .filter(Boolean)
        .join(' ');
      const toast = { title: ruleTestsI18n.RUN_SUMMARY(passed, total), ...(text ? { text } : {}) };
      if (passed === total) {
        addSuccess(toast);
      } else {
        addWarning(toast);
      }
    },
    [addSuccess, addWarning, ruleEditTests.tests]
  );

  const saveChanges = useCallback(
    async (testsRun?: RuleEditTestsRun) => {
      startTransaction({ name: SINGLE_RULE_ACTIONS.SAVE });
      const localDefineStepData: DefineStepRule = defineFieldsTransform({
        ...defineStepData,
      });
      const formattedRule = formatRule<RuleUpdateProps>(
        localDefineStepData,
        aboutStepData,
        scheduleStepData,
        actionsStepData,
        triggersActionsUi.actionTypeRegistry,
        rule?.exceptions_list
      );

      if (rule?.meta) {
        formattedRule.meta = { ...rule.meta, ...formattedRule.meta };
      }

      const updatedRule = await updateRule({
        ...formattedRule,
        ...getApiOnlyThreatMatchFields(rule),
        ...(ruleId ? { id: ruleId } : {}),
      } as RuleUpdateProps);

      const aiSession = aiRuleCreation.getSession();
      const isAiEdited = isAiRuleUpdateRef.current;
      telemetry.reportEvent(RuleCreationEventTypes.RuleEdited, {
        creationSource: isAiEdited ? 'ai' : 'manual',
        sessionId: aiSession?.sessionId ?? '',
        ruleType: updatedRule.type,
        enabled: updatedRule.enabled,
        numberOfAiEdits: aiSession?.applyCount ?? 0,
        durationSinceSessionStartMs: aiSession ? Date.now() - aiSession.startTimestamp : 0,
      });
      if (isAiEdited) {
        aiRuleCreation.clearSession();
      }

      addSuccess(i18n.SUCCESSFULLY_SAVED_RULE(updatedRule?.name ?? ''));
      if (testsRun) {
        showTestsSummary(testsRun);
        // The tests ran on the form before the save. The server stores the results with the new
        // revision, when the saved rule has the detection logic of the run. No second run.
        saveRuleTestResults({
          rule_id: updatedRule.rule_id,
          rule_fingerprint: testsRun.fingerprint,
          results: testsRun.results,
        }).catch(() => {});
      }
      navigateToApp(APP_UI_ID, {
        deepLinkId: SecurityPageName.rules,
        path: getRuleDetailsUrl(ruleId ?? ''),
      });
    },
    [
      aboutStepData,
      actionsStepData,
      aiRuleCreation,
      defineStepData,
      defineFieldsTransform,
      addSuccess,
      isAiRuleUpdateRef,
      navigateToApp,
      rule,
      ruleId,
      scheduleStepData,
      showTestsSummary,
      startTransaction,
      telemetry,
      triggersActionsUi.actionTypeRegistry,
      updateRule,
    ]
  );

  const onSubmit = useCallback(
    async ({ withTests }: { withTests: boolean }) => {
      const actionsStepFormValid = await actionsStepForm.validate();
      if (!isRuleEditable) {
        // Since users cannot edit Define, About and Schedule tabs of the rule, we skip validation of those to avoid
        // user confusion of seeing that those tabs have error and not being able to see or do anything about that.
        if (actionsStepFormValid) {
          await saveChanges();
        }
        return;
      }

      const defineStepFormValid = await defineStepForm.validate();
      const aboutStepFormValid = await aboutStepForm.validate();
      const scheduleStepFormValid = await scheduleStepForm.validate();

      if (
        !defineStepFormValid ||
        !aboutStepFormValid ||
        !scheduleStepFormValid ||
        !actionsStepFormValid
      ) {
        return;
      }

      const defineRuleWarnings = defineStepForm.getValidationWarnings();
      const aboutRuleWarnings = aboutStepForm.getValidationWarnings();
      const scheduleRuleWarnings = scheduleStepForm.getValidationWarnings();
      const ruleActionsWarnings = actionsStepForm.getValidationWarnings();

      const warnings = extractValidationMessages(
        [
          ...defineRuleWarnings,
          ...aboutRuleWarnings,
          ...scheduleRuleWarnings,
          ...ruleActionsWarnings,
        ],
        VALIDATION_WARNING_CODE_FIELD_NAME_MAP
      );

      if (!(await confirmValidationErrors(warnings))) {
        return;
      }

      if (!withTests || ruleEditTests.tests.length === 0) {
        // "Save without tests": the stored results stay on the old revision ("not run" on the new one).
        await saveChanges();
        return;
      }
      // "Run N tests and save": the modal shows each test while it runs.
      setTestsRunModal({ run: null });
      const testsRun = await ruleEditTests.runTests();
      if (!testsRun) {
        // Cancel closes the modal. An error stays in the modal. The rule is not saved.
        return;
      }
      // A test that fails or does not run stops the save until the user decides, also when it
      // failed before this change.
      if (summarizeRuleEditRun(testsRun, ruleEditTests.tests).notPassed.length) {
        setTestsRunModal({ run: testsRun });
        return;
      }
      // All tests pass: the modal says so while the rule saves. The short wait lets the user read
      // it, because a few tests end in about a second.
      setTestsRunModal({ run: testsRun, isSaving: true });
      await new Promise((resolve) => setTimeout(resolve, SAVE_AFTER_PASS_DELAY_MS));
      try {
        await saveChanges(testsRun);
      } finally {
        setTestsRunModal(null);
      }
    },
    [
      actionsStepForm,
      isRuleEditable,
      defineStepForm,
      aboutStepForm,
      scheduleStepForm,
      confirmValidationErrors,
      ruleEditTests,
      saveChanges,
    ]
  );

  const goToDetailsRule = useCallback(
    (ev: React.SyntheticEvent) => {
      ev.preventDefault();
      navigateToApp(APP_UI_ID, {
        deepLinkId: SecurityPageName.rules,
        path: getRuleDetailsUrl(ruleId ?? ''),
      });
    },
    [navigateToApp, ruleId]
  );

  const upgradeCallout = useRuleUpdateCallout({
    rule,
    message: ruleI18n.HAS_RULE_UPDATE_EDITING_CALLOUT_MESSAGE,
    actionButton: (
      <EuiLink onClick={goToDetailsRule} data-test-subj="ruleEditingUpdateRuleCalloutButton">
        {ruleI18n.HAS_RULE_UPDATE_EDITING_CALLOUT_BUTTON}
      </EuiLink>
    ),
  });

  const addToChatAction = useAddRuleAttachmentToChatMenuItem({
    defineStepData,
    aboutStepData,
    scheduleStepData,
    actionsStepData,
    actionTypeRegistry: triggersActionsUi.actionTypeRegistry,
    existingRuleId: rule?.id,
    pathway: 'rule_editing',
  });

  const toggleRulePreview = useCallback(() => {
    collapseFn.current?.();
    setIsRulePreviewVisible((isVisible) => !isVisible);
  }, []);

  const verifyRuleDefinitionForPreview = useCallback(
    () => defineStepForm.validate(),
    [defineStepForm]
  );

  const isEndpointExceptionListLinked: boolean = useMemo(
    () =>
      rule?.exceptions_list?.some(
        (list) => list.list_id === ENDPOINT_ARTIFACT_LISTS.endpointExceptions.id
      ) ?? false,
    [rule]
  );

  const { data: endpointPerPolicyOptIn } = useGetEndpointExceptionsPerPolicyOptIn();
  const shouldShowEndpointExceptionsCannotBeAddedToRuleCallout =
    endpointPerPolicyOptIn?.status === true && endpointPerPolicyOptIn.reason === 'userOptedIn';

  if (
    redirectToDetections(
      isSignalIndexExists,
      isAuthenticated,
      hasEncryptionKey,
      needsListsConfiguration
    )
  ) {
    navigateToApp(APP_UI_ID, {
      deepLinkId: SecurityPageName.alerts,
      path: getDetectionEngineUrl(),
    });
    return null;
  } else if (!hasRulePermissionsForEditPage) {
    navigateToApp(APP_UI_ID, {
      deepLinkId: SecurityPageName.rules,
      path: getRuleDetailsUrl(ruleId ?? ''),
    });
    return null;
  }

  return (
    <>
      {confirmSavingWithWarningModal}
      {testsRunModal && (
        <RuleTestsRunModal
          tests={ruleEditTests.tests}
          progress={ruleEditTests.progress}
          isRunning={ruleEditTests.isRunning}
          error={ruleEditTests.error}
          failedCount={
            testsRunModal.run && !testsRunModal.isSaving
              ? summarizeRuleEditRun(testsRunModal.run, ruleEditTests.tests).notPassed.length
              : 0
          }
          isSaving={testsRunModal.isSaving ?? false}
          onCancel={() => {
            ruleEditTests.cancelRun();
            setTestsRunModal(null);
          }}
          onClose={() => setTestsRunModal(null)}
          onReview={() => {
            setTestsRunModal(null);
            setPreviewPanelTab('tests');
            if (!isRulePreviewVisible) {
              toggleRulePreview();
            }
            // The page is scrolled to the save button. The Tests tab is at the top of the panel.
            requestAnimationFrame(() =>
              previewPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            );
          }}
          onAskAi={
            askAiAboutTests.isAvailable && testsRunModal.run
              ? () => {
                  const run = testsRunModal.run;
                  const names = run
                    ? summarizeRuleEditRun(run, ruleEditTests.tests)
                        .notPassed.map(({ test }) => `"${test.name}"`)
                        .join(', ')
                    : '';
                  setTestsRunModal(null);
                  // The chat gets the rule of the form (not saved), linked to the saved rule.
                  askAiAboutTests.askAi(
                    ruleTestsI18n.ASK_AI_FAILED_ON_CHANGES_QUESTION(names),
                    changedRule
                  );
                }
              : undefined
          }
          onSaveAnyway={() => {
            const testsRun = testsRunModal.run;
            setTestsRunModal(null);
            if (testsRun) {
              saveChanges(testsRun);
            }
          }}
        />
      )}
      <SecuritySolutionPageWrapper>
        <RuleFormAppHeader
          title={i18n.PAGE_TITLE}
          back={back}
          isRulePreviewVisible={isRulePreviewVisible}
          onToggleRulePreview={toggleRulePreview}
          addToChatAction={addToChatAction}
          tabs={headerTabs}
        />
        <EuiResizableContainer>
          {(EuiResizablePanel, EuiResizableButton, { togglePanel }) => {
            collapseFn.current = () => togglePanel?.('preview', { direction: 'left' });
            return (
              <>
                <EuiResizablePanel initialSize={70} minSize={'40%'} mode="main">
                  <EuiFlexGroup direction="row" justifyContent="spaceAround">
                    <MaxWidthEuiFlexItem>
                      {shouldShowEndpointExceptionsCannotBeAddedToRuleCallout &&
                        isEndpointExceptionListLinked && (
                          <EndpointExceptionsMovedCallout
                            id="ruleEdit-whenEndpointExceptionListLinked"
                            dismissable
                            title="noLongerEvaluatedOnRules"
                          />
                        )}
                      {shouldShowEndpointExceptionsCannotBeAddedToRuleCallout &&
                        !isEndpointExceptionListLinked && (
                          <EndpointExceptionsMovedCallout
                            id="ruleEdit-whenEndpointExceptionListNotLinked"
                            dismissable
                            title="cannotBeAddedToRules"
                          />
                        )}

                      {isRulesCustomizationEnabled && upgradeCallout}
                      {invalidSteps.length > 0 && (
                        <EuiCallOut
                          announceOnMount
                          title={i18n.SORRY_ERRORS}
                          color="danger"
                          iconType="warning"
                        >
                          <FormattedMessage
                            id="xpack.securitySolution.detectionEngine.rule.editRule.errorMsgDescription"
                            defaultMessage="You have an invalid input in {countError, plural, one {this tab} other {these tabs}}: {tabHasError}"
                            values={{
                              countError: invalidSteps.length,
                              tabHasError: invalidSteps
                                .map((t) => {
                                  if (t === RuleStep.aboutRule) {
                                    return ruleI18n.ABOUT;
                                  } else if (t === RuleStep.defineRule) {
                                    return ruleI18n.DEFINITION;
                                  } else if (t === RuleStep.scheduleRule) {
                                    return ruleI18n.SCHEDULE;
                                  } else if (t === RuleStep.ruleActions) {
                                    return ruleI18n.RULE_ACTIONS;
                                  }
                                  return t;
                                })
                                .join(', '),
                            }}
                          />
                        </EuiCallOut>
                      )}

                      {tabs.map((tab) => tab.content)}

                      <EuiSpacer />

                      <EuiFlexGroup
                        alignItems="center"
                        gutterSize="s"
                        justifyContent="flexEnd"
                        responsive={false}
                      >
                        <EditRuleFormButtons
                          onCancel={goToDetailsRule}
                          onSubmit={onSubmit}
                          isLoading={isLoading || ruleEditTests.isRunning}
                          isDisabled={loading || !isIndexPatternSettled}
                          // A rule that the user cannot change (only its actions) runs no tests.
                          testsCount={isRuleEditable ? ruleEditTests.tests.length : 0}
                        />
                      </EuiFlexGroup>
                    </MaxWidthEuiFlexItem>
                  </EuiFlexGroup>
                </EuiResizablePanel>
                <EuiResizableButton />

                <EuiResizablePanel
                  id={'preview'}
                  mode="collapsible"
                  initialSize={30}
                  minSize={'20%'}
                  onToggleCollapsed={() => setIsRulePreviewVisible((isVisible) => !isVisible)}
                >
                  <div ref={previewPanelRef} />
                  <RulePreviewPanelTabs
                    selectedTab={previewPanelTab}
                    onSelectTab={setPreviewPanelTab}
                    failedCount={
                      ruleEditTests.run && !ruleEditTests.isRunOutdated
                        ? summarizeRuleEditRun(ruleEditTests.run, ruleEditTests.tests).failed.length
                        : 0
                    }
                    preview={
                      <RulePreview
                        verifyRuleDefinition={verifyRuleDefinitionForPreview}
                        defineRuleData={defineStepData}
                        aboutRuleData={aboutStepData}
                        scheduleRuleData={scheduleStepData}
                        exceptionsList={rule?.exceptions_list}
                      />
                    }
                    tests={
                      <RuleEditTestsPanel
                        ruleObjectId={rule.id}
                        tests={ruleEditTests.tests}
                        run={ruleEditTests.run}
                        isRunning={ruleEditTests.isRunning}
                        isRunOutdated={ruleEditTests.isRunOutdated}
                        progress={ruleEditTests.progress}
                        error={ruleEditTests.error}
                        onRun={ruleEditTests.runTests}
                      />
                    }
                  />
                </EuiResizablePanel>
              </>
            );
          }}
        </EuiResizableContainer>
      </SecuritySolutionPageWrapper>

      <SpyRoute pageName={SecurityPageName.rules} state={{ ruleName: rule?.name }} />
    </>
  );
};

const EditRulePageWrapper: FC = () => {
  const { detailName: ruleId } = useParams<{ detailName: string }>();
  const { data: rule } = useRule(ruleId, true);
  return rule != null ? <EditRulePageComponent rule={rule} /> : <></>;
};

export const EditRulePage = memo(EditRulePageWrapper);
