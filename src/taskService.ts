import { createTaskContainerTools, taskReadOnlyContainerMounts } from "./taskContainerTools.ts";
import { trackTaskHostToolWrite } from "./taskServiceHelpers.ts";
import { resolveICodeModelBinding } from "./icodeModelBinding.ts";
import {
  availableUtGenerationMethod, DEFAULT_BUILD_CACHE_MAX_GB, DEFAULT_BUILD_CACHE_RETENTION_DAYS,
  DEFAULT_REPAIR_ROUNDS, DEFAULT_WORKSPACE_RETENTION_DAYS, discussionKeyFromParts, latestBuildMilestone, personalTaskLink, removeTaskTree,
  reviewTaskLink, taskHostSkillsDir, taskTitle, undeliveredInterrupts, userFacingDeliveryFailure, waitingTaskDetail,
} from "./taskServiceHelpers.ts";
export {
  availableUtGenerationMethod, DEFAULT_BUILD_CACHE_MAX_GB, DEFAULT_BUILD_CACHE_RETENTION_DAYS,
  DEFAULT_REPAIR_ROUNDS, DEFAULT_WORKSPACE_RETENTION_DAYS, userFacingDeliveryFailure,
} from "./taskServiceHelpers.ts";
import { deliveryUnitBrief } from "./deliveryUnitBrief.ts";
import { dataIntegrityNotices } from "./dataIntegrity.ts";
import type {
  TaskServiceOptions, TaskCommandContainer, TaskContainerFactoryInput, SystemCheckResult,
} from "./taskHostOptions.ts";
export type {
  TaskServiceOptions, TaskCommandContainer, TaskContainerFactoryInput, TaskContainerFactory,
  SystemCheckStatus, SystemCheckItem, SystemCheckResult,
} from "./taskHostOptions.ts";
import type {
  TaskState, PrePushBuildWaiter, PipelineAttestation, UserInterventionReconciliation, GitPushReceipt,
} from "./taskRuntimeState.ts";
export type { TaskState } from "./taskRuntimeState.ts";
import { normalizeDecisionSubmission, type DecisionSubmission } from "./taskDecisionSubmission.ts";
import { finishOwnerMessages, markOwnerFeedbackForUnreviewedHead, ownerFeedbackSource, ownerMessagesForRecovery, rememberOwnerMessage, removeLegacyOwnerMessage, restorePendingMainSteers, savePendingMainSteers } from "./taskOwnerMessages.ts";
export type { DeliveryCompileAction, DecisionSubmission } from "./taskDecisionSubmission.ts";
import { REPAIR_CROSS_REPO_SEARCH } from "./repairCrossRepoSearch.ts";
import { PRESERVE_PIPELINE_REPAIR_BEHAVIOR } from "./pipelineRepairGuidance.ts";
import { fixedDocumentReceipt, taskDiagramTool, verifyDiagramReceipts } from "./taskDiagramCheck.ts";
import { kernelReviewWork } from "./reviewWorkScope.ts";
import { summarizeReviewRound } from "./reviewRoundTitle.ts";
import { ReviewRoundChanges, reviewArchiveDirectory } from "./reviewRoundChanges.ts";
import { createICodeMutationsInput, listICodeChangePeriods,
  annotationForDisplay, matchAnnotationFixingTurn, type ICodeMutationsInput } from "./icodeMutationsAdapter.ts";
import { TaskChangeHistory, nativeRoundId } from "./taskChangeHistory.ts";
import { ICodeCloudSession } from "./icodeSessionDriver.ts";
import { defaultTaskAgentEngine, restoreTaskAgentEngine, savedTaskAgentEngine } from "./taskSessionEngine.ts";
import { draftTextFromAnnotations } from "./unifiedIntervention.ts";
import type {
  QueuedInterventionItem, SteerKnowledgeReference, UnifiedInterventionRequest, UnifiedInterventionResult,
} from "./unifiedIntervention.ts";
import {
  assertAnnotationsNotQueued, cancelQueuedIntervention, consumeQueuedInterventions, hasSendableIntervention, listInterventionQueue, pendingInterruptRowsFromQueue, reconcileQueuedInterventions, saveICodeInterventionAttempts, promoteQueuedIntervention, runTaskIntervention,
  type TaskInterventionHost,
} from "./taskInterventionRuntime.ts";
import { parseRequirementProjectionSources, validateRequirementProjection,
  REQUIREMENT_ASSESSMENT_EXAMPLE, REQUIREMENT_UNIT_EXAMPLE,
} from "./requirementProjection.ts";
export type { RequirementRepositoryAssessment, RequirementDependency } from "./requirementProjection.ts";
import type {
  CrossRepositoryUpdate, PrePushRuntimeState, PushReviewPresentation, RequirementGraph,
  RequirementRepository, SplitEscalation, TaskDeletionResult, TaskProgress, TaskStatus, TaskSummary,
} from "./taskSummary.ts";
export type {
  CrossRepositoryUpdate, PrePushRuntimeState, PushReviewPresentation, RequirementGraph,
  RequirementRepository, SplitEscalation, TaskDeletionResult, TaskProgress, TaskStatus, TaskSummary,
};
import { runCodecheckPrepush } from "./codecheckPrepush.ts";
import { resolveThinkingLevel, type ThinkingLevel } from "./agentThinking.ts";
import { isReviewTaskEnded } from "./reviewParticipation.ts";
import { runCodecheckSkillSession } from "./codecheckSkillSession.ts";
import { createContainerBashOperations } from "./issueFlow/containerBash.ts";
import { assertNoCodecheckCommits, CodecheckArtifactCommitError } from "./codecheckArtifacts.ts";
import { storeTaskAttachment, taskAttachment, taskAttachmentContext, materializeTaskAttachments } from "./taskAttachments.ts";
import type { IncomingMessage } from "node:http";
import { resolveBusinessModuleId, resolveBusinessModuleRef } from "./businessModuleIdentity.ts";
import { resolveModuleKnowledgeLocation } from "./businessModuleKnowledge.ts";
import { KnowledgeTaskCapacity } from "./knowledgeTaskCapacity.ts";
import { createDomainKnowledgeExtraction, createComponentKnowledgeExtraction, syncKnowledgeSource, type DomainKnowledgeExtraction, type ComponentResearch } from "./knowledgeExtractionFactory.ts";
import { KnowledgeAnswers, KnowledgeAnswerError } from "./knowledgeAnswers.ts";
import { syncModuleKnowledge, readModuleKnowledgeSync } from "./knowledgeRepositorySync.ts";
import { readModuleKnowledgeContentRevision } from "./knowledgeRepositorySnapshots.ts";
import { createKnowledgeAnswerRunner } from "./knowledgeAnswerRunner.ts";
import { COMMIT_CONTENT_GUIDANCE, OWNER_MESSAGE_GUIDANCE } from "./ownerDecisionContext.ts";
import { pendingPushFiles, type PushFileList } from "./deliveryFileList.ts";
import { humanFeedbackReason, resolvedWorkspaceFeedback, resumeRecordedFeedback } from "./feedbackCompletion.ts";
import { gitNullPaths, recoverQuotedGitPaths } from "./gitPaths.ts";
import { closeKernelWorkspaceFeedback, correctKernelTicket } from "./kernelDelivery.ts";
import { closeMergeRequest } from "./mrClient.ts";
import { recoverCorrectedMr, ticketCorrectionBlocks, prepareTicketRewrite, applyTicketRewrite, correctionJournal, validateCorrectionTicket, validateTicketCorrectionArtifacts, writeCorrectionJson, mapCorrectionReferences, migrateTicketArtifacts, type TicketCorrection, type TicketCorrectionJournal } from "./ticketCorrection.ts";
import { annotationSubmissionView, type AnnotationSubmissionView } from "./annotationSubmissionView.ts";
import { queuedDecisionAnnotation, unclosedReviewAnnotation } from "./annotationPending.ts";
import { validateRepositoryAddress } from "./repositoryAddress.ts";
import { applyGitCommitIdentity, gitCommitIdentityConfigs } from "./gitCommitIdentity.ts";
import { DeliveryExperiences } from "./deliveryExperience.ts";
import { DeliverySummaries, deliveryReportView } from "./deliverySummary.ts";
import { DeliveryImprovements, initializeImprovementPolicy, readImprovementPolicy, updateImprovementPolicy } from "./deliveryImprovement.ts";
import { memoryFeedbackEvidence } from "./memoryFeedback.ts";
import { progressAdvanced, taskProgressTimestamp } from "./taskProgressTime.ts";
import type { ComponentRepository } from "./componentRepositories.ts";
import { distinctReviewNotes, importStoredExternalReviews, mrFeedbackNote, notifyExternalReviews, unmatchedMrFeedback } from "./externalReviewInbox.ts";
import { awaitTaskDeliveryAnalytics, buildDeliveryAnalysis, observeDeliveryCode, recordDeliveryPublication } from "./deliveryAnalytics.ts";
import { resolveProductBranch } from "./configurationCenter.ts";
import { createMemoryContext, type MemoryContextMode } from "./memoryContext.ts";
import { repositoryIdentity } from "./knowledgeAssetModel.ts";
import { applyEarlyStart, previewEarlyStart, refreshDependencyQueue, createTicketConflictLookup, scheduledGraphDependencies, runnableQueuePositions, dependencyScheduleContext, type EarlyStartInput } from "./dependencyScheduling.ts";
import { resumePrePushVerification } from "./prepushRecovery.ts";
import { fetchMrDiscussions, observeMrDiscussions, discussionRevision, discussionKey, type DiscussionItem, type DiscussionFetch } from "./mrDiscussions.ts";
import { MrReplyNeedsReview, postMrDiscussionReply } from "./mrDiscussionReply.ts";
import { reconcileRemoteDelivery, remoteDeliveryAllowsProceed, observePublishedBranch, mergedIncludesLocalHead, needsRemoteRecovery, type RemoteReconcileHost } from "./remoteDeliveryReconcile.ts";
import { confirmsRequirementGraph, REQUIREMENT_GRAPH_APPROVE, isMainTaskDelivery, isRequirementGraphConfirmation } from "./requirementDecisionContract.ts";
import { analysisRepositories, prepareTaskRepository, readCheckoutGit, taskRepositoryPath, type AuxiliaryRepository } from "./taskRepositories.ts";
import { recoverTaskCwd, resolveTaskArtifactRoot } from "./taskWorkspaceRecovery.ts";
import { retireKernelReviewRequest } from "./kernelReviewRequest.ts";
import { currentPipelineArtifactScope, scopePipelineArtifacts } from "./pipelineArtifactScope.ts";
import { hasCurrentReviewReport, isFinalCodeReview, REQUIREMENT_OVERALL_ANCHOR, STAGE_REVIEW_PREFIX, type StageReviewReply, annotationReviewAnswer, submitAnnotationReviewDecision, explicitlyRequestsReviewFeedback, simpleApprovalOption, reviewDecisionContract, pendingReviewAnnotation } from "./reviewDecisionContract.ts";
import { recordMemoryUsage, readMemoryUsage, type MemoryUsageEvent } from "./memoryUsage.ts";
import { resumedWarmupBaselineMatches } from "./baselineWarmup.ts";
import { historicalPipelineFeedback, readTaskPipelineRun, recordedPipelineRun, pipelineObservation, projectPipelineRun, enterRepairVerification, projectPushReceipt, validPushReceipt, unchangedPipelineFacts, type PipelineObservation } from "./pipelineHandoff.ts";
import { deliveryMrIid } from "./mrImportTypes.ts";
import { verificationIsObservationOnly, verificationOwner } from "./taskVerificationControl.ts";
import { taskTestHandoff } from "./taskTestGuidance.ts";
import { previousPublicationRunId, publicationScope, receiptTargetsRepository, reconcilePublicationRun, sameBranchCommit, samePublication } from "./taskPublicationScope.ts";
import { watchTaskPipeline } from "./taskPipelineWatch.ts";
import { deliveryQueryRetryNotice, nextDeliveryQueryRetry } from "./deliveryQueryRetry.ts";
import { requestPublishedPipeline, StaleTaskPublicationError } from "./taskPipelinePublication.ts";
import { type PipelineRun } from "./pipelineClient.ts";
import { readResourceBlocks } from "./repositoryResourcePolicy.ts";
import { orderedRecord, decisionRequestDigest } from "./decisionRequestDigest.ts";
import { HOST_PUSH_CHOICE_EFFECTS, HOST_PUSH_CONFIRM_STEP, LEGACY_HOST_PUSH_REPAIR, legacyPushAdjustmentSelected, legacyPushAdjustmentText } from "./taskPushConfirmation.ts";
import { analysisRepositoryNames, requirementAnalysisPrompt } from "./requirementAnalysisPrompt.ts";
import { readAnalysisArchitectureInput } from "./storyArchitectureValidation.ts";
import { confirmMrReplyResolutions, knownMrDiscussionVersions, matchesMrReply, matchesOutboxMr, publishedMrReply, publishedMrReplies, reviewReplyKey, reusePublishedMrReply, updateMrReplyWait, mrReplySources, projectTsFeedbackReply, resolveTsFeedbackReply, staleOutboxMrReply } from "./taskTsFeedbackReply.ts";
import { feedbackReceiptInstructions, missingFeedbackResults, readTaskFeedbackReceipt,
  type ActiveFeedbackReceipt } from "./taskFeedbackReceipt.ts";
import type { AnnotationResolution } from "./annotations.ts";
import { readRequirementPlan, currentRequirementPlan } from "./requirementPlan.ts";
import { assertRequirementReviewVersion, openCompletedRequirementReview, prepareAnalysisPlanSubmission } from "./requirementPlanSubmission.ts";
import { requirementDiff } from "./documentDiff.ts";
import { withLiveReviewReceipts } from "./liveReviewReceipts.ts";
import { recordTaskCreationAudit } from "./taskCreationAudit.ts";
import { finishDocumentReview, readDocumentReviewDraft } from "./documentReviewReceipts.ts";
import { OverallStoryCoordinator } from "./overallStory.ts";
import { OVERALL_STORY_ARTIFACT, currentStoryFile, readCurrentStory, readStoryState, syncPublishedStoryCopy } from "./overallStoryStore.ts";
import { readStoryOutput, runOverallStorySession } from "./overallStoryAgent.ts";
import { auxiliarySessionEpoch, hasAuxiliarySessions, trackAuxiliarySession, untrackAuxiliarySession, abortAuxiliarySessions, interruptWarmupReceipt } from "./auxiliarySessions.ts";
/**
 * 任务编排(主 spec §5.2 的任务 API + 流程编排两个模块的骨架)。
 *
 * 一个任务 = 一个工作区 + 一个进程内 pi 会话 + 三份现场文件
 * (events.jsonl / transcript.jsonl / waiting.json)。状态由 outcome
 * 驱动,不由 Web 推断(主 spec §5.1:Web 只承担交互与展示)。
 *
 * 并发受限:超出 maxConcurrent 的任务排队(§4 受限并发任务队列)。
 * 决定消费走 HumanGate 的先到生效语义,冲突原样抛给 API 层变 409。
 */

import { taskAgentMaterialInstructions, prepareReviewReplyFile, repairTaskAgentFileOwnership } from "./taskAgentFiles.ts";
import { createRequirementAnalysisGateContract } from "./requirementAnalysisGate.ts";
export { createRequirementAnalysisGateContract } from "./requirementAnalysisGate.ts";
import {
  accessSync,
  appendFileSync,
  chmodSync,
  constants,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
  openSync, fsyncSync, closeSync,} from "node:fs";
import { rm as removeDirectory } from "node:fs/promises";
import { readAppendOnlyJsonl } from "./jsonlTailRepair.ts";
import { createHash, randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { listTaskSkills, type TaskSkillsResult } from "./taskSkills.ts";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { hostSkillNames } from "./hostSkillRuntime.ts";
import { launchRepositoryOptions } from "./launchRepositoryOptions.ts";
import { annotationSubmissionReceipt, resumeQueuedAnnotationSubmission, assertAnnotationOwnerAccess, annotationSubmissionPlan, pickAnnotationSubmission, requirementSubmissionReceipt, submitAnnotationSnapshot, submitAnnotationWithReceipts } from "./annotationSubmission.ts";
import { resetQueuedRequirementReviews, submitRequirementReview, interruptRequirementReviews } from "./requirementReviewQueue.ts";
import {
  AnnotationPermissionError,
  AnnotationStore,
  REQUIREMENT_GRAPH_ARTIFACT,
  TASK_REQUIREMENT_ARTIFACT,
  previousAnnotationAttempt,
  reanchor,
  renderAnnotations,
  type Annotation,
  type AnnotationResponse,
  type AnnotationOperation,
  type AnchorCheck,
  type AnnotationInput,
  type SentVia,
} from "./annotations.ts";
import {
  MemoryError,
  MemoryStore,
  memoryAccessible,
  repoSlug,
  type MemoryInput,
  type MemoryRecord,
  type MemoryInsights,
  type MemoryRepoInsight,
  type MemoryStats,
  EMPTY_STATS,
  memoryWeight,
} from "./taskMemory.ts";
import { MemorySidecar, DEFAULT_MEMORY_BUDGETS, type MemorySearchHit } from "./memorySidecar.ts";
import { createMemoryTools, memoryContextQuery, resolveMemoryHits } from "./memoryTools.ts";
import { KnowledgeSearch, resolveKnowledgeModules, type KnowledgeContext } from "./knowledgeSearch.ts";
import { withKnowledgeIndexHealth } from "./knowledgeIndexHealth.ts";
import { createKnowledgeTool } from "./knowledgeTools.ts";
import { ComponentKnowledgeConsumption } from "./componentKnowledgeConsumption.ts";
import { ComponentPlan } from "./componentPlan.ts";
import type { TaskDeliverySummary } from "./taskDeliverySummary.ts";
import { createSplitProposalTool, type SplitProposalInput } from "./splitProposalTool.ts";
import { kernelFeedbackBatches, projectKernelFeedback } from "./feedbackProjection.ts";
import { readTaskHostDocument } from "./taskHostDocuments.ts";
import { assertTaskReadRoot, collectAgentDiagnostics } from "./taskHostDiagnostics.ts";
import { TaskHostLedger, goalAfterHostOperation, createTaskHostTools, finishTaskHostOperation, recordTaskConversationInput, recordTaskHostInstruction, refreshOwnerInputProjection, taskDeferredFeedback, deferredAnnotationIds, deferredPipeline, taskHostGoal, relatedHostTask, settleVerificationStop, recoverHostPushProjection, type TaskHostRuntime } from "./taskHostTools.ts";
import { prepareHostPush } from "./hostPushPreparation.ts";
import { deliveryCommitTree } from "./deliveryCommitTree.ts";
import { prepareMainTaskDelivery, mainTaskDeliveryContext } from "./requirementSingleDelivery.ts";
import { ANALYSIS_REPOSITORY_CHOICES, ANALYSIS_REPOSITORY_STEP, analysisRepositoryDecision, analysisRepositoryName,
  appendAnalysisRepositories, createAnalysisRepositoryTool, pendingAnalysisRepositories, prepareAnalysisRepositories } from "./requirementAnalysisRepositories.ts";
import {
  dirname as pathDirname,
  isAbsolute as pathIsAbsolute,
  relative as pathRelative,
  sep as pathSep,
} from "node:path";
import {
  annotationClosure,
  annotationClosures,
  answeredClarificationReceipt,
  blockingAnnotations,
  agentReviewAnnotations,
  clarificationRoundsLeft,
  describeReviewProcessingGap,
  MAX_CLARIFICATION_ROUNDS,
  pendingReviewProcessing,
  reviewProcessingKey,
  workspaceReviewReady,
  type AnnotationClosure,
  type AnnotationClosureFacts,
  parseWorkspaceReviewReceipts,
  unansweredAnnotations,
  workspaceReviewReceiptInstructions,
  type WorkspaceReviewReceipt,
} from "./feedbackPolicy.ts";
import {
  describeDirtyPaths, listedPaths, normalizedDeliveryPaths, samePaths,
} from "./pushReviewPolicy.ts";
import {
  DeliveryOutbox,
  parseReviewReplies,
  type DeliveryOutboxItem,
} from "./deliveryOutbox.ts";
import {
  compareDeliveryRevisions,
  deliveryChangeSnapshot,
  frozenTaskBaseline,
  DIFF_NAME,
  PIPELINE_EVIDENCE_GAP_ARTIFACT,
  PIPELINE_EVIDENCE_GAP_FILE,
  pipelineEvidenceMaterial,
  type PipelineEvidenceSource,
  readArtifact,
  readArtifactAsync,
  readArtifactFileDiffAsync,
  reviewDocumentFiles,
  type DeliveryRevisionComparison,
} from "./artifacts.ts";
import { KernelHost } from "./kernelHost.ts";
import {
  bootstrapTsRequirementFlow,
  createRequirementFlowTools, checkTsStageConfirmation, prepareTsStageQuestion, projectTsRequirementProgress, requirementQuestionForDisplay,
  tsStageChoiceEffects, tsStageConfirmationContext, tsStageDecision, TS_REQUIREMENT_PHASE_NAMES,
  isTsRequirementFlowEnabled,
  assertSafeTicketSegment, createTsAnalysisOutputTool, inferTaskFlowEngine, initializeNextTsDelivery, tsBranchCheckoutArgs, tsContinuationHasStarted,
  tsWorkspaceReviewBatches,
  readTsFlowState,
  recordTsPipelineEvidence,
  renderStageGuidance,
  TS_REQUIREMENT_STAGES,
} from "./requirementFlowEngine.ts";
import {
  collectTaskDiagnostics,
  writeTaskDiagnostics,
  type DiagnosticsInput,
} from "./taskDiagnostics.ts";
import {
  matchesStepChoice,
  stepChoiceEffects,
  stepReviewSurface,
  preselectedWorkflow,
  workflowChoices,
  workflowLabel,
  type StepChoiceEffect,
  kernelSpecsTruth,
} from "./kernelChoices.ts";
import {
  hasStructuralWorkflowProjectionMismatch,
  readCurrentExecutionPlanReading,
  readCurrentExecutionPlanReadingAsync,
  type ExecutionPlanReading,
  readExecutionPlaybookOptions,
  type ExecutionPlaybookOption,
} from "./executionPlan.ts";
import {
  buildTaskSupplements,
  normalizeTaskExecutionInstructions,
  resolveRepositorySupplement,
} from "./executionProfile.ts";
import { compileWorkflow } from "./workflowCompiler.ts";
import { readWorkflowStandardSnapshot } from "./workflowCatalog.ts";
import {
  materializeWorkflowProfile,
  reconcileWorkflowProfileAssets,
  withWorkflowSupplements,
  workflowProfilePrompt,
} from "./workflowProfileRuntime.ts";
import {
  resolveWorkflowAssets,
} from "./workflowAssetResolution.ts";
import type {
  WorkflowExecutionProfileV2,
  WorkflowResolvedAsset,
  WorkflowSourceRef,
  WorkflowStandardSnapshot,
} from "./workflowDefinition.ts";
import { normalizeWorkflowDefinition } from "./workflowDefinition.ts";
import { requireTechnologyStacks } from "./technologyStacks.ts";
import {
  probeDeliveryPlatform,
  type DeliveryPlatformCheck,
} from "./deliveryPlatformProbe.ts";

import {
  AGENT_REQUIREMENT_DOCUMENT,
  MAX_REQUIREMENT_DOCUMENT_BYTES,
  STORED_REQUIREMENT_DOCUMENT,
  materializeRequirementDocument,
  requirementContext,
  requirementDocumentMeta,
  storeRequirementDocument,
  type RequirementDocumentMeta,
  readRequirementRevision,
  storeRequirementRevision,
} from "./requirementDocument.ts";
import { DELIVERY_CHAIN, DELIVERY_DOCUMENTS, DELIVERY_UNIT, hasDeliverySeed, prepareDeliveryDocument, publishDeliveryDocument, readDeliverySeed } from "./deliveryUnitDocuments.ts";
import {
  loadRequirementAssets,
  materializeRequirementAssets,
  readRequirementAsset as readStoredRequirementAsset,
  storeRequirementAssets,
  type RequirementAsset,
} from "./requirementBundle.ts";
import {
  loadRequirementSources,
  materializeRequirementSources,
  readRequirementSource as readStoredRequirementSource,
  storeRequirementSources,
  type RequirementSource,
} from "./requirementMaterials.ts";
import { readJson } from "./jsonBody.ts";
import { withRemoteReadTimeout } from "./remoteReadTimeout.ts";
import { fetchMrGates } from "./mrGateClient.ts";
import {
  isBlindPipelineInput,
  mirrorPipelineArtifacts as mirrorPipelineArtifactsShared,
} from "./pipelineMirror.ts";
import type {
  NotifyQuestion,
  NotifyRecord,
} from "./notifier.ts";
import { EventLog, type SemanticEvent } from "./semanticEvents.ts";
import { DisplayEventReader, annotationReply } from "./displayEvents.ts";
import { pushWithFreshBranch, rejectedByBranchAdvance, RemoteBranchAdvancedError, RemoteBranchBusyError } from "./pushRace.ts";
import {
  buildActivity, readActivityEvents, type ActivityView,
} from "./activity.ts";
import { buildConversation, type ConversationView } from "./conversation.ts";
import { TranscriptStore } from "./transcriptStore.ts";
import { GateService } from "./gateService.ts";
import {
  HumanGate,
  StateConflictError,
  renderDecision,
  type WaitingRecord,
} from "./humanGate.ts";
import { humanizeRepositoryIds } from "./repositoryNames.ts";
import { CloudSession, type Outcome } from "./sessionDriver.ts";
import { continueRetainedSession, discardRetainedSession, retainIdleSession, handoffSession } from "./hostSessionContinuity.ts";
import {
  probeVisionCapability,
  type VisionModelChoice,
  type VisionProbeResult,
} from "./visionCapability.ts";
import {
  TaskContainer,
  TaskContainerExecTimeoutError,
  TaskContainerUnavailableError,
  sweepManagedTaskContainers,
  taskContainerInstance,
} from "./containerRuntime.ts";
import {
  repairContainerCloneOwnership,
  repairContainerGitWorktreeOwnership,
  repairContainerKernelOwnership,
  repairContainerMutationOwnership,
  repairContainerTaskGitOwnership,
} from "./containerOwnership.ts";
import { prepareContainerHostPathsAsync } from "./containerOwnershipBackground.ts";
import type { ExternalAction } from "./projection.ts";
import { knowledgeIndexHasForegroundRequests, SystemCheckTrace } from "./runtimeDiagnostics.ts";
import { runDeploymentCheck } from "./deploymentSystemCheck.ts";
import { personalLaneChoice, resolveModelConfig, type ResolvedModelConfig } from "./modelResolution.ts";
import { ReviewStore, assertReviewCanComplete, type ReviewRequest } from "./reviews.ts";
import {
  onlyUnfixableToolFailures,
  summarizeFailedChecks,
  type PipelineCheck,
} from "./pipelineContract.ts";
import {
  assessPipelineRepairEvidence,
  hasActionablePipelineSummary,
  PIPELINE_DIMENSION_TEXT,
  type PipelineArtifactText,
  type PipelineEvidenceAssessment,
} from "./pipelineEvidence.ts";
import {
  inspectKernelPosition, inspectKernelDeliveryReady,
  inspectKernelTaskCompletion,
  type KernelCompletionAttestation,
} from "./terminalAttestation.ts";
import {
  closeKernelDelivery,
  createKernelHostProof,
  ensureKernelHostCapability,
  kernelHostCapabilityPresent,
  KernelUnavailableError,
  openKernelFeedback,
  recordKernelFeedbackResult,
  recordKernelPublishedPush,
  refreshKernelPanel,
  trustedKernelHostFeedback,
  type KernelFeedbackBatch,
} from "./kernelDelivery.ts";
import { kernelPhases, type KernelPhaseVocabulary } from "./kernelPhases.ts";
import { discoverKernelRoot } from "./kernelDiscovery.ts";
import {
  ContinuousReviewMigrationError,
  migrateContinuousReviewTask,
} from "./continuousReviewMigration.ts";
import {
  FeedbackStore,
  endedMrFeedback,
  FeedbackStoreCorruptionError,
  type FeedbackRecord,
  type FeedbackSource,
} from "./feedbackStore.ts";
import { feedbackBatchId, feedbackIdentity } from "./feedbackLoop.ts";
import {
  materializeRepositorySkills,
  type SelectedRepositorySkill,
  validRepositorySkillPath,
} from "./repositorySkillRuntime.ts";
import { listBusinessModules, readBusinessModule, readBusinessKnowledgeAsset } from "./businessModuleLibrary.ts";
import {
  materializeBusinessModuleKnowledge,
  copyBusinessModuleSnapshots,
  snapshotBusinessModules,
  type MaterializedBusinessModuleKnowledge,
  type SelectedBusinessModule,
} from "./businessModuleRuntime.ts";
import {
  requireRepositoryProfiles,
  resolveRepositoryProfiles,
  type RepositoryProfile,
} from "./repositoryProfiles.ts";
import {
  effectiveLaunchKnowledgeSelections,
  previewLaunchKnowledge,
  type LaunchKnowledgePreview,
  type LaunchKnowledgePreviewInput,
} from "./launchKnowledgePreview.ts";
import {
  TaskRepositoryLaunch, type RepositoryProbeInput, type RepositoryProbeResponse,
  type RepositorySkillCatalogInput, type RepositorySkillCatalogResponse,
} from "./taskRepositoryLaunch.ts";
export type { RepositoryProbeResponse, RepositoryProbeResult, RepositorySkillCatalogResponse } from "./taskRepositoryLaunch.ts";
import {
  KnowledgeTrace,
  knowledgeUsageSnapshot,
  type KnowledgeResourceRef,
} from "./knowledgeTrace.ts";
import {
  buildHostSkillEffects,
  buildTeamKnowledgeInsights,
  type HostSkillEffect,
  type KnowledgeInsightTask,
  type TeamKnowledgeInsights,
} from "./knowledgeInsights.ts";
import {
  listHostSkillShelf,
  listHostSkillShelfRoot,
  type HostSkillShelf,
  type HostSkillShelfEntry,
} from "./hostSkillShelf.ts";
import { materializeHostSkills } from "./hostSkillRuntime.ts";
import { readHostSkillDocument, scanForSecrets, recoverSkillSubmissions, readSkillSubmissionPackage, SkillLibraryError } from "./hostSkillLibrary.ts";
import {
  EXTRACTION_TIMEOUT_MS,
  buildExtractionMission,
  parseExtractionDraft,
  persistExtractionJob,
  readExtractionJob,
  type ExtractionJobRecord,
} from "./knowledgeExtraction.ts";
import {
  REQUIREMENT_REVIEW_DOCUMENT,
  REQUIREMENT_REVIEW_SESSION_POLICY,
  createRequirementReviewGateContract,
  prepareRequirementReviewWorkspace,
  requirementAnnotationInstructions,
  requirementReviewMission,
} from "./requirementReviewAgent.ts";

import { GIT_TRANSFER_TIMEOUT_MS } from "./gitTransferBudget.ts";
const MAX_REQUIREMENT_RECEIPTS_BYTES = 128 * 1024;

/** 货架条目在读侧的完整形态:资产事实+效果账。 */
export type DecoratedHostSkillShelf = HostSkillShelf & {
  skills: Array<HostSkillShelfEntry
    & { effect?: HostSkillEffect }>;
};
import {
  PrePushCommands,
  unfinishedPrePushTools,
  recordInterruptedPrePushTools,
  buildFixScopeReview,
  createPrePushGateContract,
  parsePrePushAgentReport,
  prePushMission,
  verifyPrePushEvidence,
  type PrePushAgentReport,
  type PrePushRunRequest,
  type PrePushRunResult,
  prePushEvidenceFacts,
} from "./prepushAgent.ts";
import {
  parseWarmupReport,
  warmupMission,
  type WarmupRunRequest,
  type WarmupRunResult,
} from "./warmupAgent.ts";
import {
  detectPrePushBuildProfile,
  isPrePushBuildCommand,
  fullSuiteCommandVerdict,
  PrePushCommandRepeatGuard,
  prePushCommandIdentity,
  prePushCommandTimeoutSeconds,
  resolvePrePushExecutionBudget,
} from "./prepushBuildPlaybook.ts";
import {
  hasContainerVolumeDestination,
  inspectPrePushEnvironment,
  prePushEnvironmentCommand,
} from "./prepushEnvironment.ts";
import {
  PRE_PUSH_EXECUTION_SCHEMA,
  attestPrePushExecution,
  beginPrePushAttempt,
  createPrePushVerification,
  failPrePushEnvironment,
  getReusablePushReceipt,
  observePrePushRevision,
  recordPrePushReport,
  rebindEquivalentPrePushRevision,
  retryPrePushVerification,
  restorePrePushVerification,
  sameRevision,
  type PrePushExecutionAttestation,
  type PrePushReport,
  type PrePushRevision,
  type PrePushVerificationState,
} from "./prePushVerification.ts";
import {
  CommitMessagePolicyError,
  DEFAULT_COMMIT_CONVENTION,
  cloudCommitSubject,
  validTaskCommitSubject,
  type CommitSubjectRecord,
} from "./commitPolicy.ts";
import { continuationTarget, finalMrContinuationBlock } from "./finalMrContinuationPolicy.ts";
import { applyFinalMrLink, refreshLinkedFinalMr } from "./taskFinalMrTracking.ts";
import { captureOriginalMr, type FinalDeliveryMr } from "./taskFinalMr.ts";
import { FinalMrSamples } from "./finalMrSamples.ts";
import { readFinalDeliveryMr, normalizeRepairMrUrl } from "./mrImport.ts";
import { HostGitSandbox, runGitProcess } from "./hostGitSandbox.ts";
import { cleanRemoteUrl, hardenAgentGitBoundary, registerAgentPlatformLocalExcludes } from "./taskGitBoundary.ts";
import { preserveGitAiNotes, publishGitAiNotes } from "./gitAiNotes.ts";
import { archiveContinuationRuntime, continuationInstructions, continuationPending, resetContinuationBranch, snapshotContinuation, restoreContinuationReview, type TaskContinuation } from "./taskContinuation.ts";
import { rewriteTaskCommitGraph } from "./taskCommitRewrite.ts";
import { TaskBranchSync, type BranchSyncRequest } from "./taskBranchSync.ts";
import {
  classifyDeliveryFailure,
  deliveryFailureMessage,
  FEEDBACK_RESULT_INVALID,
  FEEDBACK_RESULT_MISSING,
  heldForKernelUnavailable,
  ownerDecisionConflict,
} from "./deliveryFailure.ts";
import {
  evidenceRetryStillValid, recoveryDelayMs, recoveryStillNeeded as stillNeedsRecovery,
  resolveVerifyDeadline, routeReceiptFailure, stallClassForError, stallDetail,
  stallNotice, stallReasonOf, stallWrite, verificationBudgetMs,
} from "./deliveryRecovery.ts";
import {
  CLOSED_MR_WRITE, REOPENED_MR_WRITE, autoRepairDisabledText, classifyGates, gateRepairFacts, openMrDriftReason, sourceShaDrift,
  mergedCompletionDetail, mergedPendingAttestationWrite,
  nextWatchStep, stopFailures, waitingWrite,
  type GateRepair, type GateView,
} from "./mergeWatch.ts";
import { crossRepositoryUpdateContext, syncCrossRepositoryGroup } from "./crossRepositoryUpdates.ts";
import { materializeReviewAssets, readReviewAsset, storeReviewAsset } from "./reviewAssets.ts";
import { type StallClass } from "./stallPolicy.ts";
import {
  emptyTokenUsageState,
  recordTokenUsage,
  restoreTokenUsageState,
  tokenUsageSnapshot,
  type ModelTokenUsageSample,
} from "./tokenUsage.ts";
import {
  createSafeGitView,
  runSafeWorktreeGit,
  runSafeWorktreeGitAsync,
} from "./safeGit.ts";
import {
  AGENT_PLATFORM_ROOTS,
  FLOW_RUNTIME_LOCAL_EXCLUDES,
  AGENT_PLATFORM_PATHSPECS,
  describeAgentPlatformRoots,
  isAgentPlatformPath,
} from "./agentPlatformPaths.ts";
import {
  humanBytes,
  judgeReclaim,
  reclaimWorkspace,
} from "./workspaceReclaim.ts";
import {
  buildCacheKey,
  cacheKeyFromPath,
  inspectBuildCaches,
  reclaimBuildCaches,
  type BuildCacheReclaimResult,
  type BuildCacheStatus,
} from "./buildCache.ts";
import { perRepoBuildCacheMounts } from "./buildCacheMounts.ts";
import {
  IssueEnvironmentVault,
  type IssueEnvironmentInput,
  type IssueEnvironmentRef,
} from "./issueEnvironment.ts";
import {
  deliveryStopped, projectRepairStopped, projectStatusLabel, projectTaskFocus,
} from "./taskFocus.ts";
import { MergeWorktreeBlockedError, NotFoundError, TaskControlError } from "./errors.ts";
import { createMergeRequest } from "./mrClient.ts";
import { resolveModuleMrParticipants } from "./moduleMrParticipants.ts";
import { MR_DESCRIPTION_STEP, askMrDescription, savedMrDescription } from "./mrDescription.ts";
import {
  DEVELOPER_ASSISTANT_SESSION,
  appendDeveloperAssistantMessage,
  beginDeveloperAssistantWork,
  developerAssistantConversation,
  developerAssistantGateContract,
  developerAssistantHandoffPrompt,
  developerAssistantMission,
  developerAssistantTools,
  writeDeveloperAssistant,
  interruptDeveloperAssistant,
  readDeveloperAssistant,
  type DeveloperAssistantView,
} from "./developerAssistant.ts";
import {
  beginDeveloperAssistantHandoff,
  captureDeveloperAssistantWorktree,
  deliveryAfterWorkspaceChange,
  publicationAtHandoff,
  finishDeveloperAssistantHandoff,
  inspectDeveloperAssistantAvailability,
  markDeveloperAssistantReturned,
  summarizeDeveloperAssistantChangedPaths,
  type DeveloperAssistantAvailability,
  type DeveloperAssistantHandoff,
} from "./developerAssistantHandoff.ts";

const FINAL_MR_ASSISTANT_READ_ONLY = "已关联最终 MR，请在本地修改代码。任务完成后可按任务详情中的提示开始下一轮修改。";

const HARD_DELETE_STATUSES: readonly TaskStatus[] = [
  "completed", "failed", "canceled",
];

/** Cloud 的质量动作分工是部署事实，不由用户或每单参数选择。 */
const CLOUD_EXECUTION_CONTRACT = {
  schema: "mae-flow-execution/1",
  host: "cloud",
  compile: "pipeline",
  ut_write: "agent",
  ut_run: "pipeline",
  codecheck: "pipeline",
  git_push: "host",
} as const;

const MERGE_CONTAINER_IDLE_MS = 5 * 60_000;

/** push 前确认卡的云端原生步骤名与选项原文。步骤不在内核流程里,
 * stepReviewSurface 对未知步骤默认给 "diff"，只读展示实际改动。 */
const CLOUD_PUSH_CONFIRM_STEP = "cloud_push_confirm";
const PUSH_CONFIRM_ACCEPT = "确认推送";
const PUSH_CONFIRM_REWORK = "需要调整代码";
/** 新下单进入需求分析前的显式人工边界。它是 Cloud 入口闸门，不属于
 * 内核步骤：确认前只由文档 Agent 按意见改正本，不启动正式执行会话；
 * 确认后才入队。 */
const CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP =
  "cloud_requirement_analysis_confirm";
const CLOUD_REQUIREMENT_PLAN_REVIEW_STEP = "cloud_requirement_plan_review";
/** Agent 提议拆分的决定卡:Cloud 自己的步骤,不在内核流程里。人有最后一票
 * ——选「不拆」编码会话原地继续,零成本;选拆才转身成分析单。 */
const CLOUD_SPLIT_PROPOSAL_STEP = "cloud_split_proposal";
/** "这批还没人处理"与"回执不合格"是两回事。批次刚登记就被重启/异常打断
 * 时 Agent 一次都没跑过,回执文件当然不存在——那不该报"Agent 没有留下
 * 回执"再停摆等人(私有网络 task-38 实锤:12:29 建 build_fix 批次、12:48 部署
 * 重启,Agent 从没被拉起来,恢复时直接判停摆)。带这个前缀的原因表示
 * "尚未处理",恢复路径据此重新派单;Agent 刚跑完一轮却没写的那条路径
 * 不看前缀,照旧自动补交一次。 */

const SPLIT_PROPOSAL_ACCEPT = "先分析再拆分";
const SPLIT_PROPOSAL_DECLINE = "不拆，一个任务干完";
const REQUIREMENT_ANALYSIS_ACCEPT =
  "需求已确认，进入需求分析";

export class TaskService {
  private readonly displayEvents = new DisplayEventReader({ log: message => this.options.log?.(message) });

  async readDisplayEvents(id: string): Promise<SemanticEvent[]> {
    if (!this.tasks.has(id)) throw new NotFoundError(`任务 ${id} 不存在`);
    return this.displayEvents.read(this.eventLogPath(id));
  }

  async activityAsync(id: string) { return this.activity(id, await this.readDisplayEvents(id)); }
  async conversationAsync(id: string) { return this.conversation(id, await this.readDisplayEvents(id)); }
  async listInterruptsAsync(id: string) { return this.listInterrupts(id, await this.readDisplayEvents(id)); }
  async developerAssistantAsync(id: string) { return this.developerAssistant(id, await this.readDisplayEvents(id)); }
  /** 没有部署级 public URL 时，记住最近一次已登录用户实际访问的地址。
   * 通知由该次请求触发时即可带上同事能访问的私有网络 Host，而不是回环地址。 */
  private observedLinkBase?: string;
  private tasks = new Map<string, TaskState>();
  private runningCount = 0;
  private queue: string[] = [];
  private counter = 0;
  /** 编译槽与普通 Agent 并发彻底分账。槽位释放才唤醒下一单，等待者
   * 仍保留在任务现场里，可暂停/取消，不靠不可见的 Promise 排队。 */
  private activePrePushBuilds = 0;
  private prePushBuildQueue: PrePushBuildWaiter[] = [];
  private mainContainerWorkspaces = new WeakMap<TaskCommandContainer, string>();
  /** 所有已创建且尚未确认删除的容器。任务字段只指向“当前”一个，
   * 这个集合还能覆盖 system-check 与正在 finally 清理的旧 attempt。 */
  private activeContainers = new Set<TaskCommandContainer>();
  private activeContainerContexts = new Map<TaskCommandContainer, {
    name: string;
    image: string;
    role: string;
    taskId: string;
    cacheKeys: string[];
  }>();
  private shuttingDown = false;
  private shutdownPromise?: Promise<void>;
  private reviews: ReviewStore;
  private readonly repositoryLaunch: TaskRepositoryLaunch;
  /** 逐任务决定锁：处理决定含异步操作，两次点击可能在真正落锁前
   * 同时越过校验。相同请求共享结果，不同请求仍由先到决定语义拒绝。 */
  private activeDecisions = new Map<string, {
    waitingId: string;
    digest: string;
    promise: Promise<TaskSummary>;
  }>();
  /** 原位重跑与彻底删除共享同一把逐任务锁，防止两个破坏性请求在
   * projection await 期间都拿着旧 TaskState 继续执行。 */
  private historyMutationActive = new Set<string>();
  private readonly finalMrSamples = new FinalMrSamples<TaskState>({
    current: task => !this.shuttingDown && this.tasks.get(task.summary.id) === task,
    platformUrl: () => this.effectivePlatformUrl(),
    settings: task => ({ credential: this.options.gitCredential?.(task.summary.luban_account),
      dataDir: this.options.dataDir, log: this.options.log }),
    detail: (task, url) => this.readFinalMr(task, url),
    save: task => this.writeTaskState(task),
    sampled: task => this.considerDeliveryImprovement(task),
    background: (task, description, work) => this.bypass(task, description, work),
  });
  /** 每次体积扫描都可能很重；自动回收与管理员手动回收不许重叠。 */
  private buildCacheReclaimActive = false;
  /** 平台探测是异步的，launchOptions 只消费最近一次事实。serve 在开放
   * HTTP 前先探一次，管理页每次“重新检查”都会刷新。 */
  private deliveryPlatformCheck?: DeliveryPlatformCheck;
  private activeSystemCheck?: Promise<SystemCheckResult>;
  private systemCheckTrace?: SystemCheckTrace;

  private readonly deliveryExperiences = new DeliveryExperiences<TaskState>(task => ({
    store: this.memories(), repo: this.memoryRepo(task),
    module: (task.summary.business_module ?? this.tasks.get(task.summary.parent_task_id ?? "")?.summary.business_module)?.id,
    agentEngine: this.taskAgentEngine(task), model: this.sessionModels(task), onTokenUsage: sample => this.recordTaskTokenUsage(task, sample), log: this.options.log, onPublished: () => { task.summary.memories_recorded = this.memories().list({ task: task.summary.id }).length; this.persist(task); },
    evidence: () => [
      ...this.annotations(task).list().map(row => ({ ...row, id: `annotation:${row.id}` })),
      ...new FeedbackStore(join(task.summary.workspace, "feedback/index.jsonl")).list().map(row => ({ ...row, id: `feedback:${row.id}` })),
    ],
    notify: async (count, firstId) => {
      if (!this.options.notifier || !task.summary.luban_account) return;
      await this.options.notifier.notifyOutcome({ taskId: task.summary.id, account: task.summary.luban_account,
        status: "交付后经验草稿已生成", summary: `本次交付整理出 ${count} 条经验草稿，请尽快审核内容与适用范围，可修改后决定哪些采纳入库。`,
        link: `${(this.notificationLinkBase() ?? "").replace(/\/$/, "")}/?kbPage=experience&memory_id=${firstId}&source_task=${task.summary.id}` });
    },
  }));
  private readonly deliverySummaries = new DeliverySummaries<TaskState>(task => ({
    notifier: this.options.notifier, taskLink: personalTaskLink(this.notificationLinkBase(), task.summary.luban_account ?? "", task.summary.id),
    agentEngine: this.taskAgentEngine(task), model: this.sessionModels(task), onTokenUsage: sample => this.recordTaskTokenUsage(task, sample), log: this.options.log, onPublished: () => this.persist(task),
  }));
  private readonly deliveryImprovements = new DeliveryImprovements<TaskState>(task => ({
    dataDir: this.options.dataDir, kernelRoot: this.options.host?.kernelRoot,
    agentEngine: this.taskAgentEngine(task), model: this.sessionModels(task), onTokenUsage: sample => this.recordTaskTokenUsage(task, sample), log: this.options.log,
    vision: this.taskVision(task), knowledgeHistory: () => memoryFeedbackEvidence(task.summary.workspace, this.memories()),
    platformContext: () => ({ runtime_overrides: this.options.settings?.runtime(), execution_policy: this.options.settings?.executionPolicy(),
      warmup_enabled: this.options.warmup?.enabled === true, prepush_enabled: this.options.prepush?.enabled === true,
      prepush_build_slots: this.options.prepush?.buildSlots,
      repair_rounds: this.options.delivery?.repairRounds, poll_interval_ms: this.options.delivery?.pollIntervalMs,
      poll_timeout_ms: this.options.delivery?.pollTimeoutMs, continuous_review: this.options.host?.continuousReview }),
    related: [...this.tasks.values()].filter(other => other.summary.id === task.summary.parent_task_id
      || other.summary.parent_task_id === task.summary.id
      || (!!task.summary.parent_task_id && other.summary.parent_task_id === task.summary.parent_task_id)
      || task.summary.blocked_by?.includes(other.summary.id)),
  }));
  readonly overallStories: OverallStoryCoordinator<TaskState>;

  constructor(readonly options: TaskServiceOptions) {
    this.repositoryLaunch = new TaskRepositoryLaunch(options);
    this.overallStories = new OverallStoryCoordinator<TaskState>({
      autoArchitecture: this.options.autoArchitecture,
      task: (id) => this.tasks.get(id),
      annotations: (task) => this.annotations(task),
      log: (message) => this.options.log?.(message),
      artifactRoot: (id) => this.artifactRoot(id),
      beforePublishReviews: (task, items) => this.bypass(task, "保存 Story 处理起点", this.reviewRoundArchive(task).begin(items, items, "整体 Story")),
      published: (task, content, revision) => this.syncPublishedStory(task, content, revision),
      ready: () => {
        if (!this.options.host?.kernelRoot || !this.activeModelChoice()) {
          throw new TaskControlError("模型或内核 Story 模板未配置，暂时无法生成整体 Story");
        }
      },
      run: (task, job) => {
        const modelBundle = this.sessionModels(task, "auto");
        return runOverallStorySession(task, job, {
          taskId: task.summary.id, workspace: task.summary.workspace,
          kernelRoot: this.options.host!.kernelRoot, requirementDocument: task.summary.requirement_document,
          model: modelBundle.choice!, models: modelBundle.json, agentEngine: this.taskAgentEngine(task),
          vision: this.taskVision(task), onTokenUsage: (sample) => this.recordTaskTokenUsage(task, sample),
          log: this.options.log,
        });
      },
    });
    // 只从本次启用之后的完成交付开始自动分析，不批量补跑旧任务。
    try { initializeImprovementPolicy(options.dataDir); } catch (error) { options.log?.(`自动交付分析设置未保存：${String(error)}`); }
    this.knowledgeTaskCapacity.register(() => this.extractionRunning.size, () => this.pumpSkillExtraction());
    this.reviews = new ReviewStore(join(options.dataDir, "reviews.jsonl"),
      (id) => isReviewTaskEnded(this.tasks.get(id)?.summary.status));
    this.refreshKnowledgeIndexSetting();
    // 沉底扫描(§6):起服务后稍等一会儿做一次,之后每天一次。旁路,
    // 失败只记日志;只碰一年以上从未用过、或失锚半年以上的记录。
    this.memorySweepTimer = setTimeout(() => {
      this.sweepMemoryArchive();
      this.memorySweepTimer = setInterval(() => this.sweepMemoryArchive(), 24 * 3_600_000);
      this.memorySweepTimer.unref?.();
    }, 30_000);
    this.memorySweepTimer.unref?.();
    // 被彻底删除的最高编号不能在重启后复用；否则旧通知/浏览器收藏会
    // 悄悄指向一张毫不相关的新任务。水位单独留在 dataDir，不属于任
    // 何任务历史，因此硬删除不会碰它。
    try {
      const value = Number(readFileSync(
        join(options.dataDir, ".task-sequence"), "utf-8").trim());
      if (Number.isSafeInteger(value) && value >= 0) this.counter = value;
    } catch {
      // 旧部署没有水位文件；recover 会从仍在盘上的 task-N 补出起点。
    }
    // 桌面通知只有 serve --desktop-notify 显式要了才开(它会设
    // MAE_FLOW_DESKTOP_NOTIFY);其余一切宿主进程——测试、probe、pilot——
    // 一律静音。少了这道闸,npm test 拉起真内核当裁判时会把用户的 mac
    // 弹一串"需要你确认"(实锤弹过);环境变量随子进程继承,一处设置全链生效。
    if (!process.env.MAE_FLOW_DESKTOP_NOTIFY) {
      process.env.MAE_FLOW_NO_NOTIFY ??= "1";
    }
    // 服务启动即接续研究与平台发布，不等待用户首次打开知识页面。
    this.getDomainKnowledgeExtraction();
    this.getComponentResearch().recoverPublications();
    this.bypass(undefined, "Skill 审核恢复", recoverSkillSubmissions(options.dataDir));
    this.knowledgeRepositoryTimer = setTimeout(() => {
      this.refreshKnowledgeRepositories();
      this.knowledgeRepositoryTimer = setInterval(() => this.refreshKnowledgeRepositories(), 60_000);
      this.knowledgeRepositoryTimer.unref?.();
    }, 5_000);
    this.knowledgeRepositoryTimer.unref?.();
  }

  async refreshDeliveryPlatformCheck(): Promise<DeliveryPlatformCheck | undefined> {
    const platform = this.effectivePlatformUrl();
    if (!platform) {
      this.deliveryPlatformCheck = undefined;
      return undefined;
    }
    this.deliveryPlatformCheck = await probeDeliveryPlatform(platform);
    return this.deliveryPlatformCheck;
  }

  observeLinkBase(base: string | undefined): void {
    if (this.options.linkBase || !base) return;
    // 回环地址永不入账:它只对本机成立,发给别人就是死链(私有网络实锤:
    // 邀请检视的链接是 127.0.0.1)。管理员在服务器本机或经 SSH 隧道
    // (Host 就是 127.0.0.1)登录一次,不该把全体人的通知地址带沟里——
    // 学过的可用地址也不许被回环访问冲掉。
    try {
      const host = new URL(base).hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1"
          || host === "::1" || host === "[::1]") {
        return;
      }
    } catch {
      return;   // 解析不了的地址不入账
    }
    this.observedLinkBase = base.replace(/\/+$/, "");
  }

  private notificationLinkBase(): string | undefined {
    return this.options.linkBase ?? this.observedLinkBase;
  }

  private createTaskContainer(
    input: TaskContainerFactoryInput,
  ): TaskCommandContainer {
    if (this.shuttingDown) {
      throw new Error("服务正在关闭，拒绝创建新的任务容器");
    }
    const instance = taskContainerInstance(this.options.dataDir);
    const ownedInput: TaskContainerFactoryInput = {
      ...input,
      options: {
        ...input.options,
        runner: input.options.runner ?? this.options.isolation?.runner,
        labels: {
          ...(input.options.labels ?? {}),
          // 完整 dataDir 指纹是跨重启 ownership；短名字只供人辨认。
          "com.mae-flow-cloud.instance": instance.fingerprint,
        },
      },
    };
    const created = this.options.isolation?.containerFactory?.(ownedInput)
      ?? new TaskContainer(
        ownedInput.image,
        ownedInput.workspace,
        ownedInput.name,
        ownedInput.log,
        ownedInput.volumes,
        ownedInput.limits,
        ownedInput.options,
      );
    const service = this;
    let startPromise: Promise<void> | undefined;
    let commandsInFlight = 0;
    let lastCommandAt = Date.now();
    const tracked: TaskCommandContainer = {
      get isAlive() { return created.isAlive; },
      get hasActiveProcesses() { return commandsInFlight > 0 || !!created.hasActiveProcesses; },
      get lastCommandAt() { return lastCommandAt; },
      get metadata() { return created.metadata; },
      get diagnostics() { return created.diagnostics; },
      start: async () => {
        if (service.shuttingDown) {
          await created.stop();
          service.activeContainers.delete(tracked);
          service.activeContainerContexts.delete(tracked);
          throw new Error("服务正在关闭，拒绝启动新的任务容器");
        }
        if (!startPromise) {
          const attempt = Promise.resolve().then(async () => {
            // Root 守护进程 + 非 root 容器时，clone、内核 bootstrap 和
            // 宿主文件工具留下的是 root 属主。必须在真正 docker run 前
            // 统一交给容器用户；只在 clone 后做一次会漏掉随后生成的
            // .mae-flow 状态，靠 umask 0000 又会把现场开放给所有用户。
            const prepared = await prepareContainerHostPathsAsync({
              log: message => service.options.log?.(`${message} container=${ownedInput.name}`),
              workspace: ownedInput.workspace,
              volumes: ownedInput.volumes,
              user: ownedInput.limits.user,
              cacheRoot: service.options.isolation?.cacheRoot,
              markerRoot: join(
                service.options.dataDir, ".container-ownership"),
            });
            if (prepared.active
                && (prepared.workspaceEntries || prepared.cacheTrees)) {
              service.options.log?.(
                `[container-ownership] ${ownedInput.name}: `
                + `workspace=${prepared.workspaceEntries},`
                + `cache-trees=${prepared.cacheTrees},`
                + `owner=${prepared.owner!.uid}:${prepared.owner!.gid}`,
              );
            }
            if (service.shuttingDown) throw new Error("服务正在关闭，拒绝启动新的任务容器");
            return created.start();
          });
          startPromise = attempt.then(async () => {
            // docker run/inspect 在 await 期间收到 SIGTERM：容器可能刚刚
            // 出现。必须先确认删除，再让 start 以关闭错误返回。
            if (service.shuttingDown) {
              await created.stop();
              service.activeContainers.delete(tracked);
              service.activeContainerContexts.delete(tracked);
              throw new Error("服务关闭期间任务容器完成启动，已立即回收");
            }
          }).finally(() => { startPromise = undefined; });
        }
        return startPromise;
      },
      exec: async (command, cwd, options) => {
        if (service.shuttingDown) throw new Error("服务正在关闭，拒绝向任务容器下发新的命令");
        commandsInFlight++;
        try { return await created.exec(command, cwd, options); }
        finally { commandsInFlight--; lastCommandAt = Date.now(); }
      },
      stop: async () => {
        // 不与 docker run/inspect 对冲；让启动动作先取得明确结果，再按
        // ownership 执行 TERM→KILL→rm。否则可能“先查不存在、后 run 出来”。
        if (startPromise) await startPromise.catch(() => undefined);
        await created.stop();
        service.activeContainers.delete(tracked);
        service.activeContainerContexts.delete(tracked);
      },
    };
    this.activeContainers.add(tracked);
    const cacheKeys = [...new Set(ownedInput.volumes
      .map((volume) => volume.split(":")[0])
      .map((source) => service.options.isolation?.cacheRoot
        ? cacheKeyFromPath(service.options.isolation.cacheRoot, source)
        : undefined)
      .filter((key): key is string => !!key))];
    this.activeContainerContexts.set(tracked, {
      name: ownedInput.name,
      image: ownedInput.image,
      role: ownedInput.options.labels?.["com.mae-flow-cloud.role"] ?? "unknown",
      taskId: ownedInput.options.labels?.["com.mae-flow-cloud.task"] ?? "system",
      cacheKeys,
    });
    return tracked;
  }

  /**
   * 起一个普通编码任务容器并等它就绪。
   *
   * 抽出来让会话开场与活会话缺失容器时的防御性重建共用同一套挂载、
   * 限额与 label，不能在恢复路径上悄悄换掉隔离参数。
   */
  private async startCodingContainer(
    task: TaskState,
    safety: {
      gitReadOnly?: boolean;
      /** 主任务的流水线修复会话需要通过 Bash 读取 ../pipeline/。默认
       * 开启；开发助手等旁路角色必须显式关闭，不能顺手获得任务材料。 */
      pipelineArtifacts?: boolean;
      /** 主任务需要通过 Bash 读取批注、写逐条回执。只挂任务自己的
       * reviews 子目录，不暴露 task.json/pi-agent 等宿主控制数据。 */
      reviewMaterials?: boolean;
    } = {},
  ): Promise<TaskCommandContainer> {
    const isolation = this.options.isolation;
    if (!isolation) throw new Error("未配置任务容器隔离");
    const cwd = task.containerWorkspace;
    if (!cwd) throw new Error("任务容器工作区未知，拒绝按猜测挂载");
    const {
      image, volumes, memory, cpus, user, pidsLimit, labels,
      readOnlyRoot, tmpfsHome, tmpfsTmp, network,
      forwardEnvironment, stopGraceSeconds, managementTimeoutMs,
    } = isolation;
    // 容器名带数据目录指纹:同 dataDir 重启后同名(孤儿可清扫),
    // 不同实例(测试与试跑并行)绝不同名——只按任务 id 命名时,
    // 另一实例的 rm -f 会把这边活着的容器当孤儿误杀(实测:
    // run7 续跑期间并行跑隔离测试,容器被杀,模型如实报告
    // "执行容器丢失",整单被迫收口)。
    const instance = taskContainerInstance(this.options.dataDir).namePrefix;
    // host 模式的两条硬依赖也要进容器:内核插件根(转发壳硬编码
    // 其绝对路径,只读)与 Git 远端——但只有本地路径仓(演示裸仓)
    // 才需要挂载;URL 仓走网络,拿路径当挂载参数只会喂 docker 垃圾。
    const effectiveRepo =
      task.summary.repo_url ?? this.effectiveDefaultRepo();
    const analysisOnly = this.isRequirementAnalysis(task);
    const hostMounts = this.options.host && !analysisOnly
      ? [
          `${this.options.host.kernelRoot}:${this.options.host.kernelRoot}:ro`,
          ...(effectiveRepo && existsSync(effectiveRepo)
            // 本地裸仓只供演练/离线环境读取。Agent 的 push 已由宿主
            // 统一执行，不能因“这是本地路径”就把远端仓 RW 交给容器。
            ? [`${effectiveRepo}:${effectiveRepo}:ro`] : []),
        ]
      : [];
    const gitPath = join(cwd, ".git");
    const pipelineArtifacts = resolve(task.summary.workspace, "pipeline");
    const mountPipelineArtifacts = safety.pipelineArtifacts ?? true;
    const prepushArtifacts = resolve(task.summary.workspace, "prepush");
    if (mountPipelineArtifacts) {
      // 容器通常早于首轮权威流水线启动。bind 源必须现在就存在，后续
      // mirrorPipelineArtifacts 只原地刷新内容，运行中的容器即可看到。
      mkdirSync(pipelineArtifacts, { recursive: true });
      mkdirSync(prepushArtifacts, { recursive: true });
    }
    const reviewMaterials = resolve(task.summary.workspace, "reviews");
    const mountReviewMaterials = safety.reviewMaterials ?? true;
    if (mountReviewMaterials) {
      mkdirSync(reviewMaterials, { recursive: true });
      // Linux root 守护进程会把代码仓交给非 root 容器用户；reviews 是
      // 独立 bind，不能漏掉同一份属主交接，否则 rw 挂载仍会 EACCES。
      const prepared = await prepareContainerHostPathsAsync({
        workspace: reviewMaterials,
        volumes: [],
        user,
        markerRoot: join(this.options.dataDir, ".container-ownership"),
      });
      if (prepared.active && prepared.workspaceEntries) {
        this.options.log?.(
          `[container-ownership] ${task.summary.id}: reviews=`
          + `${prepared.workspaceEntries},owner=${prepared.owner!.uid}:`
          + `${prepared.owner!.gid}`);
      }
    }
    const reviewReplies = mountReviewMaterials && !this.isTsTaskFlow(task)
      ? prepareReviewReplyFile(task.summary.workspace, user) : undefined;
    const mounts = await this.taskContainerMounts(task, [
      ...hostMounts,
      ...taskReadOnlyContainerMounts(task.summary, cwd, analysisOnly),
      ...(volumes ?? []),
      ...(mountPipelineArtifacts
        ? [`${pipelineArtifacts}:${pipelineArtifacts}:ro`,
          `${prepushArtifacts}:${prepushArtifacts}:ro`] : []),
      // 兼容测试和旧现场直接把任务根当 cwd 的形态：主工作区挂载已经
      // 包含 reviews，不重复覆盖隔离关键目录。正式任务 cwd 是仓库子目录，
      // 因而这里只额外挂入一个任务专属的小目录。
      ...(mountReviewMaterials && resolve(cwd) !== resolve(task.summary.workspace)
        ? [`${reviewMaterials}:${reviewMaterials}:rw`] : []),
      ...(reviewReplies && resolve(cwd) !== resolve(task.summary.workspace)
        ? [`${reviewReplies}:${reviewReplies}:rw`] : []),
      ...(safety.gitReadOnly && existsSync(gitPath)
        ? [`${gitPath}:${gitPath}:ro`] : []),
    ]);
    const container = this.createTaskContainer({
      image,
      workspace: cwd,
      name: `mfc-${instance}-${task.summary.id}`,
      log: this.options.log,
      volumes: mounts.volumes,
      limits: { memory, cpus, user, pidsLimit },
      options: {
        labels: {
          ...(labels ?? {}),
          "com.mae-flow-cloud.task": task.summary.id,
          "com.mae-flow-cloud.role": "coding",
        },
        readOnlyRoot,
        tmpfsHome,
        tmpfsTmp,
        network, allowHostGateway: this.taskAgentEngine(task) === "icode"
          && resolveICodeModelBinding({ ...this.sessionModels(task).choice, agentDir: join(task.summary.workspace, "pi-agent") }).compatible,
        environment: mounts.environment,
        forwardEnvironment,
        stopGraceSeconds,
        managementTimeoutMs,
      },
    });
    await container.start();
    if (!safety.gitReadOnly) this.mainContainerWorkspaces.set(container, cwd);
    return container;
  }

  /**
   * 取得可用的任务容器:正常会话始终复用原实例；句柄异常缺失时才
   * 防御性重建。人工等待本身绝不走这里的重建分支。
   *
   * 开不起来一律抛给调用方 → 变成这条 Bash 的执行失败。这里绝不
   * 能退回宿主执行:那是"要隔离就真隔离"红线的正面。
   */
  private async activeTaskContainer(
    task: TaskState,
  ): Promise<TaskCommandContainer> {
    const epoch = task.controlEpoch;
    if (task.mergeContainerStop) {
      const failure = await task.mergeContainerStop;
      if (failure) throw new TaskControlError(failure);
    }
    task.mergeIdle = undefined;
    if (!this.current(task, epoch) || task.summary.delivery?.final_mr || ["canceled", "paused", "pausing"].includes(task.summary.status))
      throw new TaskControlError("任务已停止，不再启动或使用执行容器");
    if (task.container && task.container.isAlive !== false) return task.container;
    if (task.summary.waiting?.step === ANALYSIS_REPOSITORY_STEP) throw new TaskControlError("补充代码仓确认后再执行分析命令");
    if (!task.containerReopen) {
      // 重开是异步的,期间用户完全可能按下暂停/取消——那条路径刚
      // 停完容器就把 task.container 置空,我们再挂一个上去就是无主
      // 泄漏。拿 epoch 当凭证:换了就地自毁,不往任务上挂。
      const previous = task.container;
      const start = async () => {
        if (previous) {
          // 仅恢复执行器已确认停止的实例。上一条命令可能已经产生副作用，不能重放。
          await previous.stop();
          if (task.container === previous) task.container = undefined;
          if (!this.current(task, epoch)) throw new TaskControlError("任务已停止，不再重建容器");
        }
        return this.startCodingContainer(task);
      };
      task.containerReopen = start()
        .then(async (container) => {
          if (!this.current(task, epoch)) {
            await container.stop().catch(() => undefined);
            throw new Error("任务容器重开期间任务已暂停或取消，已就地回收");
          }
          if (task.container) {
            await container.stop().catch(() => undefined);
            return task.container;
          }
          task.container = container;
          this.options.log?.(
            `任务 ${task.summary.id} 收到新命令,任务容器已重新开起`);
          return container;
        })
        .finally(() => { task.containerReopen = undefined; });
    }
    return task.containerReopen;
  }

  /** recover 前调用：只清扫完整 dataDir ownership 指纹匹配的遗留容器。 */
  async sweepOrphanContainers(): Promise<{ found: number; removed: string[] }> {
    const isolation = this.options.isolation;
    if (!isolation) return { found: 0, removed: [] };
    const instance = taskContainerInstance(this.options.dataDir);
    return sweepManagedTaskContainers({
      instanceFingerprint: instance.fingerprint,
      namePrefix: instance.namePrefix,
      legacyIssueRoot: join(this.options.dataDir, "issues"),
      stopGraceSeconds: isolation.stopGraceSeconds,
      managementTimeoutMs: isolation.managementTimeoutMs,
      runner: isolation.runner,
      log: this.options.log,
    });
  }

  /**
   * 进程级优雅关闭。只换掉内存 epoch、停调度并释放资源，不改写任务
   * 业务状态；下次启动仍由 recover 按原来的 task.json 续跑。
   */
  async shutdown(): Promise<void> {
    clearTimeout(this.knowledgePrepareTimer);
    clearTimeout(this.knowledgeRepositoryTimer);
    this.knowledgeSearch?.stop();
    this.memorySidecar?.stop();
    if (this.memorySweepTimer) clearTimeout(this.memorySweepTimer);
    if (this.shutdownPromise) return this.shutdownPromise;
    this.shuttingDown = true;
    for (const task of this.tasks.values()) {
      clearTimeout(task.deliveryRecoveryDeadlineTimer);
      clearTimeout(task.evidenceRetryActive?.timer);
      clearTimeout(task.repairEvidenceRetryActive?.timer);
    }
    for (const sync of this.knowledgeRepositorySyncs.values()) sync.abort.abort(new Error("服务正在停止，知识同步可在重启后接续"));
    this.shutdownPromise = (async () => {
      this.queue = [];
      const waiters = this.prePushBuildQueue.splice(0);
      for (const waiter of waiters) waiter.resolve(undefined);

      const drivers = new Map<CloudSession, string>();
      const backgroundWork: Array<{
        taskId: string;
        role: string;
        work: Promise<unknown>;
      }> = [{ taskId: "delivery-improvement", role: "交付改进分析", work: this.deliveryImprovements.shutdown() }, { taskId: "delivery-experience", role: "交付经验", work: this.deliveryExperiences.shutdown() }, { taskId: "delivery-summary", role: "交付报告", work: this.deliverySummaries.shutdown() }, { taskId: "overall-story", role: "整体 Story", work: this.overallStories.shutdown() },
        { taskId: "domain-extraction", role: "领域知识萃取", work: this.domainKnowledgeExtraction?.shutdown() ?? Promise.resolve() },
        { taskId: "component-research", role: "组件知识萃取", work: this.componentResearch?.shutdown() ?? Promise.resolve() },
        { taskId: "knowledge-answers", role: "知识问答", work: this.knowledgeAnswers?.shutdown() ?? Promise.resolve() },
        ...[...this.knowledgeRepositorySyncs].map(([id, sync]) => ({ taskId: id, role: "知识仓同步", work: sync.work }))];
      for (const task of this.tasks.values()) {
        discardRetainedSession(task);
        if (task.finalMrAnalysis?.running) backgroundWork.push({ taskId: task.summary.id, role: "最终 MR 代码对比", work: task.finalMrAnalysis.work });
        // 旧回调即使稍后返回，也不能在关机窗口改写业务状态。
        task.controlEpoch += 1;
        task.connectingDriverCancel?.();
        task.assistantEpoch = (task.assistantEpoch ?? 0) + 1;
        task.prepushAbort?.abort();
        backgroundWork.push({ taskId: task.summary.id, role: "auxiliary", work: abortAuxiliarySessions(task) });
        task.prepushAbort = undefined;
        if (task.driver) drivers.set(task.driver, task.summary.id);
        task.driver = undefined;
        task.container = undefined;
        if (task.prepushActive) {
          backgroundWork.push({
            taskId: task.summary.id,
            role: "prepush",
            work: task.prepushActive,
          });
        }
        if (task.reviewOutboxFlush) {
          // 回复请求已经可能到达外部平台，不能在 shutdown 返回后仍让
          // 旧进程追加账本/持久化，与随后启动的新进程恢复链并发。
          backgroundWork.push({
            taskId: task.summary.id,
            role: "review-outbox",
            work: task.reviewOutboxFlush,
          });
        }
        if (task.assistantActive) {
          interruptDeveloperAssistant(
            task.summary.workspace,
            "服务关闭中断了本轮开发助手，可在重启后重新发起",
          );
          backgroundWork.push({
            taskId: task.summary.id,
            role: "developer-assistant",
            work: task.assistantActive,
          });
        }
      }

      const cleanup: Array<{ label: string; work: Promise<unknown> }> = [];
      for (const [driver, taskId] of drivers) {
        cleanup.push({ label: `phase=abort-session task=${taskId}`,
          work: driver.abort() });
      }
      for (const container of this.activeContainers) {
        const metadata = container.metadata;
        const planned = this.activeContainerContexts.get(container);
        const role = metadata?.labels["com.mae-flow-cloud.role"]
          ?? planned?.role ?? "unknown";
        const taskId = metadata?.labels["com.mae-flow-cloud.task"]
          ?? planned?.taskId ?? "system";
        const name = metadata?.name ?? planned?.name ?? "unknown";
        const id = metadata?.containerId.slice(0, 12) ?? "unknown";
        const image = metadata?.immutableImageReference
          ?? planned?.image ?? "unknown";
        const label = `phase=remove-container role=${role} task=${taskId}`
          + ` name=${name} id=${id} image=${image}`;
        this.options.log?.(`服务关闭 ${label}`);
        cleanup.push({ label, work: container.stop() });
      }
      for (const background of backgroundWork) {
        cleanup.push({
          label: `phase=await-${background.role} task=${background.taskId}`,
          work: background.work,
        });
      }
      const contextual = cleanup.map(({ label, work }) => work.catch((cause) => {
        throw new Error(`${label}: ${String(cause)}`, { cause });
      }));
      const settled = await Promise.allSettled(contextual);
      for (const driver of drivers.keys()) driver.dispose();
      this.activePrePushBuilds = 0;
      const failures = settled
        .filter((item): item is PromiseRejectedResult => item.status === "rejected")
        .map((item) => item.reason);
      if (failures.length) {
        throw new AggregateError(failures,
          `服务关闭时有 ${failures.length} 项资源未能确认释放: `
            + failures.map(String).join(" | "));
      }
      this.options.log?.(`服务关闭完成: ${cleanup.length} 项会话/容器资源已释放`);
    })();
    return this.shutdownPromise;
  }

  private async taskContainerMounts(
    task: TaskState,
    volumes: string[],
  ): Promise<{ volumes: string[]; environment: NodeJS.ProcessEnv }> {
    const repository = task.summary.repo_url
      ?? this.effectiveDefaultRepo()
      ?? task.cwd
      ?? task.summary.id;
    return this.containerMountsForRepository(repository, volumes, task.cwd);
  }

  private containerMountsForRepository(
    repository: string,
    volumes: string[],
    workspace?: string,
  ): { volumes: string[]; environment: NodeJS.ProcessEnv } {
    const isolation = this.options.isolation;
    return perRepoBuildCacheMounts({
      cacheRoot: isolation?.cacheRoot,
      toolMounts: this.options.settings?.containerToolMounts(),
      log: this.options.log,
      cacheKeySource: repository,
      volumes,
      seedEnvironment: isolation?.environment,
      cppSdkDestination: workspace
        ? join(dirname(resolve(workspace)), "cpp_sdk_repository")
        : undefined,
      ccacheBaseDirSource: workspace,
      maeFlowHost: process.env.MAE_FLOW_HOST,
    });
  }

  private prePushBuildSlotCount(): number {
    const configured = Number(this.options.prepush?.buildSlots ?? 1);
    return Number.isFinite(configured)
      ? Math.max(1, Math.floor(configured)) : 1;
  }

  private releasePrePushBuildSlot(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.activePrePushBuilds = Math.max(0, this.activePrePushBuilds - 1);
      this.drainPrePushBuildQueue();
    };
  }

  private drainPrePushBuildQueue(): void {
    if (this.shuttingDown) {
      const waiters = this.prePushBuildQueue.splice(0);
      for (const waiter of waiters) waiter.resolve(undefined);
      return;
    }
    const slots = this.prePushBuildSlotCount();
    while (this.activePrePushBuilds < slots
        && this.prePushBuildQueue.length) {
      const waiter = this.prePushBuildQueue.shift()!;
      if (!this.current(waiter.task, waiter.epoch)
          || waiter.task.summary.status === "paused"
          || waiter.task.summary.status === "pausing") {
        waiter.resolve(undefined);
        continue;
      }
      this.activePrePushBuilds += 1;
      waiter.task.summary.detail = `已获得 Build-Fix 构建资源（`
        + `${this.activePrePushBuilds}/${slots} 使用中）`;
      // 出队时把排队文案换掉,否则整轮编译期间气泡都还挂着"排队等待"。
      const granted = waiter.task.summary.delivery?.prepush;
      if (granted?.state === "preparing") {
        this.setPrePushState(waiter.task, {
          ...granted,
          message: "已获得编译槽位，正在启动 Build-Fix",
          updated_at: new Date().toISOString(),
        });
      }
      this.persist(waiter.task);
      waiter.resolve(this.releasePrePushBuildSlot());
    }
  }

  private acquirePrePushBuildSlot(
    task: TaskState,
    epoch: number,
  ): Promise<(() => void) | undefined> {
    if (this.shuttingDown) return Promise.resolve(undefined);
    if (!this.current(task, epoch)) return Promise.resolve(undefined);
    const slots = this.prePushBuildSlotCount();
    if (this.activePrePushBuilds < slots) {
      this.activePrePushBuilds += 1;
      return Promise.resolve(this.releasePrePushBuildSlot());
    }
    task.summary.detail = `等待 Build-Fix 构建资源（${this.activePrePushBuilds}/`
      + `${slots} 使用中，按任务顺序排队）`;
    // 排队真相也要进 prepush 现场:气泡读的是 prepush.message 不是任务
    // detail,不写这里用户看到的就是一动不动的"准备"(实锤被当成卡死)。
    const waiting = task.summary.delivery?.prepush;
    if (waiting?.state === "preparing") {
      this.setPrePushState(task, {
        ...waiting,
        message: `排队等待编译槽位（${this.activePrePushBuilds}/${slots} `
          + "使用中，前面的构建结束后自动开始）",
        updated_at: new Date().toISOString(),
      });
    }
    this.persist(task);
    return new Promise((resolve) => {
      this.prePushBuildQueue.push({ task, epoch, resolve });
    });
  }

  private removePrePushBuildWaiter(task: TaskState): void {
    const kept: PrePushBuildWaiter[] = [];
    for (const waiter of this.prePushBuildQueue) {
      if (waiter.task === task) waiter.resolve(undefined);
      else kept.push(waiter);
    }
    this.prePushBuildQueue = kept;
  }

  businessModuleTaskCount(moduleId: string): number {
    return [...this.tasks.values()].filter(task => !task.summary.parent_task_id && task.summary.origin !== "issue"
      && task.summary.business_module && resolveBusinessModuleId(this.options.dataDir, task.summary.business_module.id) === moduleId).length;
  }

  private moduleOwnership(summary: TaskSummary): TaskSummary {
    return { ...summary,
      ...(summary.business_module ? { business_module: resolveBusinessModuleRef(this.options.dataDir, summary.business_module) } : {}),
      ...(summary.business_modules ? { business_modules: summary.business_modules.map(module => resolveBusinessModuleRef(this.options.dataDir, module)) } : {}),
    };
  }

  list(): TaskSummary[] {
    const positions = runnableQueuePositions(this.dependencyHost(true), this.queue);
    return [...this.tasks.values()]
      .map(task => this.project(task, false, undefined, false, positions))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  listCards(): TaskSummary[] {
    const positions = runnableQueuePositions(this.dependencyHost(true), this.queue);
    return [...this.tasks.values()]
      .map(task => this.project(task, false, undefined, true, positions))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  searchRequirementIds(query: string): string[] {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return [];
    return [...this.tasks.values()]
      .filter(({ summary }) => summary.requirement.toLocaleLowerCase().includes(needle))
      .map(({ summary }) => summary.id);
  }

  private requireBusinessModule(id: string): { id: string; name: string } {
    const module = listBusinessModules(this.options.dataDir).modules.find(m => m.id === resolveBusinessModuleId(this.options.dataDir, id) && m.status === "active");
    if (!module) throw new TaskControlError("请选择配置中心中有效的业务模块");
    return { id: module.id, name: module.name };
  }

  setBusinessModule(id: string, moduleId: string, actor: string): TaskSummary {
    const task = this.tasks.get(id);
    if (!task) throw new TaskControlError("任务不存在");
    if (task.summary.parent_task_id) throw new TaskControlError("请到主任务修改所属业务模块，子任务自动使用主任务归属");
    if (task.summary.origin === "issue") throw new TaskControlError("此入口用于需求业务模块归属");
    const next = moduleId ? this.requireBusinessModule(moduleId) : undefined;
    const previous = task.summary.business_module;
    if (previous?.id !== next?.id) {
      task.summary.business_module_history = [...(task.summary.business_module_history ?? []),
        { at: new Date().toISOString(), by: actor, from: previous, to: next }];
      task.summary.business_module = next;
      this.persist(task);
    }
    return this.get(id)!;
  }

  setOwner(id: string, account: string, actor: string): TaskSummary {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (!/^[A-Za-z0-9._-]{2,48}$/.test(account)) throw new TaskControlError("请选择有效的责任人");
    if (task.summary.luban_account === account) return this.get(id)!;
    const previous = task.summary.luban_account;
    task.summary.luban_account = account; task.notifyRecord = undefined;
    this.persist(task);
    if (previous) this.options.notifier?.cancelTaskRecipient(id, previous);
    this.options.log?.(`任务 ${id} 责任人由 ${previous ?? "未指定"} 变更为 ${account}，操作人 ${actor}`);
    if (task.summary.status === "waiting_for_human" && task.summary.waiting?.status === "waiting") this.notifyWaiting(task);
    return this.get(id)!;
  }
  async generateDeliveryReport(id: string): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new TaskControlError("任务不存在");
    if (task.summary.delivery?.final_mr) throw new TaskControlError("已关联最终 MR，请在交付分析中查看最终代码差异");
    if (!task.cwd || task.summary.workspace_reclaimed_at || !existsSync(task.cwd))
      throw new TaskControlError("代码现场已回收或不可用，无法补全实际改动报告");
    if (task.summary.status === "canceled" || continuationPending(task.summary))
      throw new TaskControlError("任务已取消或正在准备继续修改，暂时不能生成报告");
    if (task.summary.status === "waiting_for_human" && isFinalCodeReview(task.summary.waiting)) {
      await this.preparePendingReviewReport(task, true);
      return this.project(task);
    }
    if (!task.summary.delivery?.git_push?.sha || !task.summary.delivery.mr_url || !task.summary.delivery.target_branch)
      throw new TaskControlError("请在代码已推送且 MR 创建成功后生成报告");
    this.deliverySummaries.start(task, false, true);
    return this.project(task);
  }

  private async preparePendingReviewReport(task: TaskState, force = false): Promise<void> {
    const waiting = task.summary.waiting!;
    const epoch = task.controlEpoch;
    const current = () => this.current(task, epoch) && task.summary.waiting?.waiting_id === waiting.waiting_id;
    await this.deliverySummaries.prepareForReview(task, waiting.waiting_id, current, force);
    if (current() && !task.notifyRecord) this.notifyWaiting(task);
  }

  deliveryAnalysis(retry = false): ReturnType<typeof buildDeliveryAnalysis> {
    for (const task of this.tasks.values()) {
      if (task.summary.delivery?.final_mr) this.finalMrSamples.schedule(task, retry);
      else if (task.summary.delivery?.git_push?.sha) observeDeliveryCode(task.summary, task.cwd, task.summary.delivery.git_push.sha, retry);
    }
    const summaries = [...this.tasks.values()].map(task => ({ ...task.summary, token_usage: tokenUsageSnapshot(task.tokenUsage) }));
    const profiles = resolveRepositoryProfiles(this.options.dataDir, [...new Set(summaries.map(t => t.repo_url).filter((r): r is string => !!r))]).flatMap(r => r.profile ? [r.profile] : []);
    for (const task of this.tasks.values()) this.considerDeliveryImprovement(task);
    const report = buildDeliveryAnalysis(summaries.map(summary => this.moduleOwnership(summary)), listBusinessModules(this.options.dataDir).modules, profiles);
    for (const row of report.rows) {
      const task = this.tasks.get(row.id)!;
      const delivery = (task.summary.delivery_generation ?? "initial") === row.delivery_id ? task.summary.delivery
        : task.summary.delivery_history?.find(item => item.id === row.delivery_id)?.delivery;
      row.improvement = this.deliveryImprovements.view({ ...task.summary,
        delivery_generation: row.delivery_id === "initial" ? undefined : row.delivery_id,
        delivery: { ...delivery, git_push: { ...delivery?.git_push, sha: row.metric?.published_head ?? row.metric?.head ?? "" } } as TaskSummary["delivery"],
      }).state;
    }
    return { ...report, improvement_policy: readImprovementPolicy(this.options.dataDir) };
  }

  improvementPolicy(input?: { enabled?: unknown; threshold_percent?: unknown }) {
    return input ? updateImprovementPolicy(this.options.dataDir, input) : readImprovementPolicy(this.options.dataDir);
  }

  private improvementOwner(id: string, deliveryId?: string): TaskState {
    const task = this.tasks.get(id);
    if (!task || task.summary.origin === "issue") throw new TaskControlError("需求任务不存在");
    if (!deliveryId || deliveryId === (task.summary.delivery_generation ?? "initial")) return task;
    const previous = task.summary.delivery_history?.find(h => h.id === deliveryId);
    if (!previous) throw new TaskControlError("指定交付记录不存在");
    const original = JSON.parse(readFileSync(join(task.summary.workspace, "delivery-history", previous.archive, "summary.json"), "utf8"));
    return { ...task, summary: { ...original, workspace: task.summary.workspace,
      delivery_generation: previous.id === "initial" ? undefined : previous.id,
      delivery_history: task.summary.delivery_history } };
  }

  deliveryImprovement(id: string, deliveryId?: string, start = false) {
    const task = this.improvementOwner(id, deliveryId);
    if (start && (continuationPending(task.summary) || task.summary.status === "canceled"))
      throw new TaskControlError("任务正在准备继续修改或已经取消，暂时不能启动分析");
    return start ? this.deliveryImprovements.start(task) : this.deliveryImprovements.view(task.summary, true);
  }

  deliveryImprovementEvidence(id: string, deliveryId: string | undefined, reference: string) {
    return this.deliveryImprovements.evidence(this.improvementOwner(id, deliveryId).summary, reference);
  }

  /**
   * 决定合入后是否自动拉起高开销后台分析会话（4 路改进分析 + 经验复盘）。
   * - `MFC_POST_MERGE_ANALYSIS=all`：始终自动跑（旧模式默认）
   * - `MFC_POST_MERGE_ANALYSIS=off`：仅手动点击触发
   * - `MFC_POST_MERGE_ANALYSIS=rework`（TS/iCode 模式默认）：仅在出现过 CI 修复、MR 检视返工或续改返工时自动跑，
   *   零返工的一次过任务不再自动多烧 5 个独立会话，仍保留「交付报告」自动生成及前端手动触发能力。
   */
  private shouldAutoRunPostMergeAnalysis(task: TaskState): boolean {
    const mode = String(process.env.MFC_POST_MERGE_ANALYSIS ?? "").trim().toLowerCase()
      || (this.isTsTaskFlow(task) ? "rework" : "all");
    if (mode === "off" || mode === "0" || mode === "false") return false;
    if (mode === "all" || mode === "1" || mode === "true") return true;
    const delivery = task.summary.delivery;
    const hadCiRepair = (delivery?.loop?.round ?? 0) > 0;
    const hadReviewLoop = Boolean(delivery?.loop?.review_source);
    const hadHistory = (task.summary.delivery_history?.length ?? 0) > 0;
    const hadContinuation = Boolean(task.summary.continuation);
    return hadCiRepair || hadReviewLoop || hadHistory || hadContinuation;
  }

  private considerDeliveryImprovement(task: TaskState) {
    if (task.finalMrAnalysis?.running || !readImprovementPolicy(this.options.dataDir).enabled) return;
    if (!this.shouldAutoRunPostMergeAnalysis(task)) return;
    try { this.deliveryImprovements.consider(task); }
    catch (error) { this.options.log?.(`交付改进分析未启动：${String(error)}`); }
  }

  /** 团队知识运营读模型。独立接口按需计算，避免把所有任务足迹塞进
   * 1.5 秒一次的任务列表轮询。任何建议都不参与流程或质量裁决。 */
  knowledgeInsights(): TeamKnowledgeInsights & { host_skills: HostSkillShelf } {
    // 货架(部署态资产)与足迹(消费聚合)同口径一次给全:足迹只看得见
    // 被任务带过的资源,放坏了的 skill 在足迹里隐形,货架把它照出来。
    const positions = runnableQueuePositions(this.dependencyHost(true), this.queue);
    const projected = [...this.tasks.values()]
      .map(task => this.project(task, true, undefined, false, positions));
    return {
      ...buildTeamKnowledgeInsights(projected),
      host_skills: this.decorateHostSkillShelf(projected),
    };
  }

  /** 货架 + 效果账(飞轮第 3 步):每个条目带消费率与 prepush 一次过
   * 对照,低消费/高摩擦亮修订信号。/skills 管理接口与知识效能页共用
   * 这一份,数字口径不许有两套。 */
  hostSkillShelf(): DecoratedHostSkillShelf {
    const positions = runnableQueuePositions(this.dependencyHost(true), this.queue);
    return this.decorateHostSkillShelf([...this.tasks.values()]
      .map(task => this.project(task, true, undefined, false, positions)));
  }

  private decorateHostSkillShelf(
    tasks: KnowledgeInsightTask[],
  ): DecoratedHostSkillShelf {
    const shelf = listHostSkillShelf(this.options.dataDir);
    const effects = buildHostSkillEffects(tasks);
    return {
      ...shelf,
      skills: shelf.skills.map((skill) => {
        return {
          ...skill,
          effect: effects.get(skill.name),
        };
      }),
    };
  }

  // ---- 定向知识提取(知识库侧旁路,不建任务、不碰交付链) ----

  private extractionJobs = new Map<string, ExtractionJobRecord>();
  private knowledgeTaskCapacity = new KnowledgeTaskCapacity();
  private extractionRunning = new Set<string>();

  private extractionRoot(id: string): string {
    return join(this.options.dataDir, "knowledge-extract", id);
  }

  /** 与领域、组件萃取共用执行名额，满额后排队。 */
  startSkillExtraction(input: {
    repo: string;
    intent: string;
    pathHint?: string;
    operator: string;
  }): ExtractionJobRecord {
    const repo = input.repo.trim();
    const intent = input.intent.trim();
    const pathHint = input.pathHint?.trim() || undefined;
    if (!repo || /[\0\r\n\s]/.test(repo) || repo.length > 500) {
      throw new TaskControlError("请填写合法的参考仓地址(不含空白字符)");
    }
    if (!intent || intent.length > 500) {
      throw new TaskControlError("请用一句话写清楚要提取什么(500 字内)");
    }
    if (pathHint && (pathHint.startsWith("/") || pathHint.includes(".."))) {
      throw new TaskControlError("路径提示只接受仓内相对路径");
    }
    if (this.shuttingDown) throw new TaskControlError("服务正在关闭，请稍后再试");
    if (!this.activeModelChoice()) {
      throw new TaskControlError("模型网关未配置,无法提取(管理页 → 模型网关)");
    }
    const id = `ke-${Date.now().toString(36)}-${
      Math.random().toString(36).slice(2, 8)}`;
    const record: ExtractionJobRecord = {
      id,
      status: "queued",
      repo,
      intent,
      ...(pathHint ? { path_hint: pathHint } : {}),
      operator: input.operator,
      created_at: new Date().toISOString(),
    };
    this.extractionJobs.set(id, record);
    persistExtractionJob(this.extractionRoot(id), record, this.options.log);
    this.pumpSkillExtraction();
    return { ...record };
  }

  private pumpSkillExtraction() {
    if (this.shuttingDown) return;
    for (const record of this.extractionJobs.values()) {
      if (!this.knowledgeTaskCapacity.canStart()) return;
      if (record.status !== "queued") continue;
      record.status = "running";
      record.started_at = new Date().toISOString();
      this.extractionRunning.add(record.id);
      persistExtractionJob(this.extractionRoot(record.id), record, this.options.log);
      this.bypass(undefined, "定向知识提取", this.runSkillExtraction(record).finally(() => {
        this.extractionRunning.delete(record.id);
        this.knowledgeTaskCapacity.wake();
      }));
    }
  }

  /** 制作 Skill 的草稿已由人编辑并提交审查：记下提交号，制作任务随之结束。 */
  markSkillExtractionSubmitted(id: string, submissionId: string): ExtractionJobRecord {
    const job = this.skillExtractionJob(id);
    if (!job) throw new NotFoundError("提取任务不存在");
    if (job.status !== "done" || !job.draft) throw new SkillLibraryError("草稿尚未生成，不能记为已提交");
    const [directory, submission, ...rest] = submissionId.split("/");
    if (!directory || !submission || rest.length) throw new SkillLibraryError("提交编号无效");
    readSkillSubmissionPackage(this.options.dataDir, directory, submission);
    const record = { ...job, submission_id: submissionId };
    if (this.extractionJobs.has(id)) this.extractionJobs.set(id, record);
    persistExtractionJob(this.extractionRoot(id), record, this.options.log);
    return { ...record };
  }

  skillExtractionJob(id: string): ExtractionJobRecord | undefined {
    const live = this.extractionJobs.get(id);
    if (live) return { ...live };
    if (!/^[a-z0-9-]{1,64}$/.test(id)) return undefined;
    const stored = readExtractionJob(this.extractionRoot(id), this.options.dataDir, id);
    if (stored && ["queued", "running"].includes(stored.status)) {
      // 服务重启把跑一半的 job 带走了:如实报中断,不装完成不装原因。
      return {
        ...stored,
        status: "failed",
        error: "服务重启中断了这次提取,请重新发起",
      };
    }
    return stored;
  }

  private async runSkillExtraction(record: ExtractionJobRecord): Promise<void> {
    const root = this.extractionRoot(record.id);
    const finish = (patch: Partial<ExtractionJobRecord>) => {
      Object.assign(record, patch,
        { finished_at: new Date().toISOString() });
      this.extractionJobs.set(record.id, { ...record });
      persistExtractionJob(root, record, this.options.log);
    };
    let container: TaskContainer | undefined;
    try {
      mkdirSync(root, { recursive: true });
      // 只读克隆:凭据用发起人自己的(没权限当场报),pushurl 毒化由
      // cloneRepo 的 readonly 分支负责——禁令不能只写在提示词里。
      const identity = this.options.gitCredential?.(record.operator);
      const prepared = identity
        ? this.prepareHostGitSandbox(identity) : undefined;
      let cloneDir: string;
      try {
        cloneDir = await this.cloneRepo(
          root, prepared, identity, record.repo, undefined, "source", true);
      } catch (error) {
        finish({
          status: "failed",
          error: `参考仓克隆失败(地址不可达或无权限):${String(
            error instanceof Error ? error.message : error).slice(0, 300)}`,
        });
        return;
      } finally {
        this.cleanupHostGitCredential(prepared);
      }
      const agentDir = join(root, "pi-agent");
      mkdirSync(agentDir, { recursive: true });
      this.hardenAgentGitBoundary(agentDir, cloneDir);
      writeFileSync(join(agentDir, "models.json"),
        JSON.stringify(this.resolvedModels().json));
      // 隔离模式:提取会话与任务同纪律,Bash 进专属容器(role 已入
      // 清扫白名单,kill -9 后启动清扫认得它)。
      if (this.options.isolation) {
        const isolation = this.options.isolation;
        const instance = taskContainerInstance(this.options.dataDir);
        container = new TaskContainer(
          isolation.image,
          root,
          `mfc-${instance.namePrefix}-${record.id}`,
          (message) => this.options.log?.(
            `[knowledge-extract-container] ${message}`),
          isolation.volumes,
          {
            memory: isolation.memory,
            cpus: isolation.cpus,
            pidsLimit: isolation.pidsLimit,
            user: isolation.user,
          },
          {
            network: isolation.network,
            labels: {
              "com.mae-flow-cloud.instance": instance.fingerprint,
              "com.mae-flow-cloud.role": "knowledge-extract",
              "com.mae-flow-cloud.task": record.id,
            },
          },
        );
        await prepareContainerHostPathsAsync({
          workspace: root,
          volumes: isolation.volumes ?? [],
          user: isolation.user,
          markerRoot: join(this.options.dataDir, ".container-ownership"),
        });
        await container.start();
      }
      const active = this.activeModelChoice()!;
      const driver = await CloudSession.create({
        taskId: `knowledge-extract:${record.id}`,
        workspace: cloneDir,
        agentDir,
        repositoryResourceBlocks: () =>
          readResourceBlocks(this.options.dataDir),
        provider: active.provider,
        model: active.model,
        eventLog: new EventLog(join(root, "events.jsonl")),
        transcript: new TranscriptStore(
          join(root, "transcript.jsonl"), "main"),
        // 边界=提取目录(克隆在其内);产物走最终回复,不落工作区文件,
        // 会话对仓的任何写入都是越界。
        gate: new GateService({
          workspace: cloneDir,
          cwd: cloneDir,
          failClosed: Boolean(this.options.host),
          log: this.options.log,
        }),
        humanGate: new HumanGate(join(root, "waiting.json")),
        allowHumanQuestions: false,
        allowSubagents: false,
        sessionId: "knowledge-extract",
        currentStep: () => "定向知识提取",
        compactAnchor: () => `定向知识提取:${record.intent.slice(0, 60)}`,
        ...(container
          ? {
              bashOperations: {
                exec: (command, dir, execOptions) =>
                  container!.exec(command, dir, execOptions),
              },
            }
          : {}),
        log: this.options.log,
      });
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        void driver.abort().catch(() => undefined);
      }, EXTRACTION_TIMEOUT_MS);
      timer.unref?.();
      try {
        let outcome = await driver.start(buildExtractionMission({
          repoLabel: record.repo,
          intent: record.intent,
          pathHint: record.path_hint,
          timeoutMinutes: Math.round(EXTRACTION_TIMEOUT_MS / 60_000),
        }));
        for (let attempt = 0; attempt < 3; attempt += 1) {
          if (timedOut) {
            finish({
              status: "failed",
              error: `提取超过 ${Math.round(EXTRACTION_TIMEOUT_MS / 60_000)} `
                + "分钟预算,已安全停止;可换更具体的意图或路径提示重试",
            });
            return;
          }
          if (outcome.status === "session_ended") {
            finish({
              status: "failed",
              error: outcome.detail ?? "提取会话异常结束",
            });
            return;
          }
          const parsed = parseExtractionDraft(driver.finalReply());
          if (parsed) {
            try {
              // 草稿也要过密钥扫描:参考仓的配置样例里完全可能躺着
              // 真实令牌,上架闸兜底之前先在源头拒掉。
              scanForSecrets("SKILL.md(提取草稿)",
                Buffer.from(parsed.draft, "utf-8"));
            } catch (error) {
              finish({
                status: "failed",
                error: `草稿含敏感值,已整份作废:${String(
                  error instanceof Error ? error.message : error)
                  .slice(0, 200)}`,
              });
              return;
            }
            finish({ status: "done", draft: parsed.draft,
              notes: parsed.notes });
            return;
          }
          // 格式缺失给补交机会(最多两次),与预热同款,不把整轮判死;
          // 最后一轮不再补交——发出去的提醒必须有人读它的回答。
          if (attempt === 2) break;
          outcome = await driver.continueWith(
            "产出格式不对:请只输出 ===SKILL=== 与 ===NOTES=== 结构,"
            + "重新给出完整草稿,不要输出其他文字。");
        }
        finish({ status: "failed",
          error: "提取会话多次提醒后仍未按格式产出草稿,请重试" });
      } finally {
        clearTimeout(timer);
        driver.dispose();
      }
    } catch (error) {
      finish({
        status: "failed",
        error: String(error instanceof Error ? error.message : error)
          .slice(0, 300),
      });
    } finally {
      if (container) await container.stop().catch(() => undefined);
    }
  }

  get(id: string): TaskSummary | undefined {
    const task = this.tasks.get(id);
    return task ? this.project(task, true) : undefined;
  }

  getWorkspaceTask(id: string): TaskSummary | undefined {
    const task = this.tasks.get(id);
    return task ? this.project(task) : undefined;
  }

  async getAsync(id: string): Promise<TaskSummary | undefined> {
    const task = this.tasks.get(id);
    if (!task) return undefined;
    const started = performance.now();
    const reading = await readCurrentExecutionPlanReadingAsync({
      kernelRoot: this.options.host?.kernelRoot,
      workspace: task.cwd ?? task.summary.workspace, python: this.options.host?.python,
    });
    const planRead = performance.now();
    const summary = this.tasks.get(id) === task ? this.project(task, true, reading) : undefined;
    if (performance.now() - started >= 250) this.options.log?.(`[task-read] ${JSON.stringify({ id,
      plan_ms: Math.round(planRead - started), projection_ms: Math.round(performance.now() - planRead) })}`);
    return summary;
  }

  /** 文件读取和事件流只需要已保存的元数据，不应顺便计算整份任务详情。 */
  storedTaskSummary(id: string): Readonly<TaskSummary> | undefined {
    const summary = this.tasks.get(id)?.summary;
    return summary ? { ...summary } : undefined;
  }

  async uploadConversationAttachment(id: string, request: IncomingMessage, name: string) {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (["completed", "canceled"].includes(task.summary.status)) throw new TaskControlError("任务已结束，不能上传附件");
    return storeTaskAttachment(task.summary.workspace, task.cwd, request, name);
  }

  conversationAttachment(id: string, path: string) {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    return taskAttachment(task.summary.workspace, path);
  }

  withConversationAttachments(id: string, text: string, paths: unknown): string {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    try { return taskAttachmentContext(task.summary.workspace, task.cwd, id, text, paths); }
    catch (error) { throw new TaskControlError(String((error as Error).message)); }
  }

  /** 批注附图落盘:任务目录是真相,同时铺进 Agent 工作区供 inspect_image 读。 */
  storeAnnotationAsset(id: string, bytes: Buffer) {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    return storeReviewAsset(task.summary.workspace, task.cwd, bytes);
  }

  annotationAsset(id: string, path: string): { mime_type: string; content: Buffer } | undefined {
    const task = this.tasks.get(id);
    return task ? readReviewAsset(task.summary.workspace, path) : undefined;
  }

  requirementAsset(
    id: string,
    path: string,
  ): { mime_type: string; content: Buffer } | undefined {
    const task = this.tasks.get(id);
    if (!task) return undefined;
    const asset = readStoredRequirementAsset(
      task.summary.workspace, task.summary.requirement_document, path);
    return asset
      ? { mime_type: asset.meta.mime_type, content: asset.content }
      : undefined;
  }

  requirementSource(id: string, path: string): { name: string; content: Buffer } | undefined {
    const task = this.tasks.get(id);
    if (!task) return undefined;
    const source = readStoredRequirementSource(
      task.summary.workspace, task.summary.requirement_document, path);
    return source ? { name: source.meta.name, content: source.content } : undefined;
  }

  /** 多份来源合成当前需求正文；确认后只修订正文，不从原件重新生成。
   * 需求确认阶段只允许专用 Agent
   * 根据已提交批注更新，避免人与 Agent 双写。 */
  private applyRequirementContent(
    task: TaskState,
    content: string,
  ): boolean {
    if (!content.trim()) throw new TaskControlError("需求原文不能为空");
    if (content === task.summary.requirement) return false;
    const previous = task.summary.requirement_document;
    const maxBytes = Buffer.byteLength(task.summary.requirement, "utf-8")
        > MAX_REQUIREMENT_DOCUMENT_BYTES
      ? MAX_REQUIREMENT_DOCUMENT_BYTES * 2
      : MAX_REQUIREMENT_DOCUMENT_BYTES;
    let next: RequirementDocumentMeta | undefined;
    try {
      next = requirementDocumentMeta(content, previous?.name, maxBytes);
    } catch (error) {
      throw new TaskControlError(String(
        error instanceof Error ? error.message : error));
    }
    if (next && previous) {
      next = {
        ...next,
        ...(previous.sources?.length ? { context_mode: "file" as const } : {}),
        ...(previous.bundle_name ? { bundle_name: previous.bundle_name } : {}),
        ...(previous.assets?.length ? { assets: previous.assets } : {}),
        ...(previous.sources?.length ? { sources: previous.sources } : {}),
        ...(previous.warnings?.length ? { warnings: previous.warnings } : {}),
      };
    }
    task.summary.requirement = content;
    task.summary.requirement_document = next;
    storeRequirementDocument(task.summary.workspace, content, next);
    return true;
  }

  /** 需求确认阶段只有 Agent 写文档，人只通过批注表达修改意见。每轮
   * 在任务目录生成一份隔离副本，轻量 Agent 用 Read/Edit 原位修改并
   * 写结构化回执；宿主校验、留 diff 后才替换正本。模型回复不再搬运
   * 完整正文，因此长文也不受单次输出上限约束。 */
  private async reviseRequirementFromAnnotations(
    task: TaskState,
    annotations: Annotation[],
  ): Promise<void> {
    const sessionEpoch = auxiliarySessionEpoch(task);
    const waiting = task.summary.waiting;
    if (this.shuttingDown || task.summary.status !== "waiting_for_human"
        || waiting?.step !== CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP) {
      throw new TaskControlError("当前已经不在需求确认阶段");
    }
    const { waiting_id: waitingId, state_version: waitingVersion } = waiting;
    const before = task.summary.requirement;
    const modelBundle = this.sessionModels(task, "auto");
    const model = modelBundle.choice;
    if (!model) throw new TaskControlError("模型网关未配置，Agent 暂时无法修改需求文档");
    const revisionId = randomUUID();
    task.summary.requirement_revision = {
      id: revisionId,
      state: "running",
      annotation_ids: annotations.map((item) => item.id),
      started_at: new Date().toISOString(),
    };
    task.summary.detail = `Agent 正在落实 ${annotations.length} 条需求检视意见`;
    this.persist(task);
    const reviewRoot = join(
      task.summary.workspace, "requirement-review", revisionId);
    const documentPath = join(reviewRoot, REQUIREMENT_REVIEW_DOCUMENT);
    let driver: CloudSession | undefined;
    let succeeded = false;
    try {
      prepareRequirementReviewWorkspace(task.summary.workspace, reviewRoot,
        before, task.summary.requirement_document);

      const agentDir = join(
        task.summary.workspace, "requirement-review-agent");
      mkdirSync(agentDir, { recursive: true });
      this.hardenAgentGitBoundary(agentDir);
      writeFileSync(join(agentDir, "models.json"),
        JSON.stringify(modelBundle.json), { mode: 0o600 });
      driver = await CloudSession.create({
        taskId: task.summary.id,
        thinkingLevel: () => this.taskThinkingLevel(task),
        workspace: reviewRoot,
        agentEngine: this.taskAgentEngine(task), sessionRole: "requirement-review", failClosedShell: true,
        agentDir,
        repositoryResourceBlocks: () =>
          readResourceBlocks(this.options.dataDir),
        provider: model.provider,
        model: model.model,
        eventLog: new EventLog(this.eventLogPath(task.summary.id)),
        transcript: new TranscriptStore(
          join(task.summary.workspace, "requirement-history", `${revisionId}.transcript.jsonl`), `requirement-review:${revisionId}`),
        gate: new GateService({
          contract: createRequirementReviewGateContract(reviewRoot,
            task.summary.requirement_document),
          workspace: reviewRoot,
          cwd: reviewRoot,
          failClosed: true,
          log: this.options.log,
        }),
        humanGate: new HumanGate(join(reviewRoot, "waiting.json")),
        ...REQUIREMENT_REVIEW_SESSION_POLICY,
        extraTools: [taskDiagramTool(name => name === REQUIREMENT_REVIEW_DOCUMENT
          ? readStoryOutput(documentPath) : undefined, join(this.options.dataDir, "diagram-cache"))],
        sessionId: `requirement-review:${revisionId}`,
        vision: this.taskVision(task),
        currentStep: () => "落实需求检视意见",
        compactAnchor: () =>
          `只修改 ${REQUIREMENT_REVIEW_DOCUMENT} 中本轮意见指向的内容`,
        onTokenUsage: (sample) => this.recordTaskTokenUsage(task, sample),
        log: this.options.log,
      });
      trackAuxiliarySession(task, driver, sessionEpoch);
      const outcome = await driver.start(requirementReviewMission({
        annotations,
        ticket: this.ticketOf(task),
      }, before));
      const assertCurrent = () => {
        if (this.shuttingDown || auxiliarySessionEpoch(task) !== sessionEpoch
            || task.summary.requirement_revision?.id !== revisionId || task.summary.status !== "waiting_for_human"
            || task.summary.waiting?.waiting_id !== waitingId || task.summary.waiting.state_version !== waitingVersion
            || task.summary.requirement !== before) {
          throw new StateConflictError("修改期间确认事项已变化，本轮结果未写入");
        }
      };
      const { after, receipts } = await finishDocumentReview(driver, outcome, assertCurrent,
        () => readDocumentReviewDraft({ directory: reviewRoot, document: REQUIREMENT_REVIEW_DOCUMENT,
          annotations, original: before, receiptLimit: MAX_REQUIREMENT_RECEIPTS_BYTES }), REQUIREMENT_REVIEW_DOCUMENT);
      // 批注是修改意图，不是段落白名单。连带修改由完整 diff 和人工复检确认。
      // 改前全文和 diff 先落盘再覆盖正文:页面靠它给人看"这一轮改了什么",
      // 没有它,人只能把整篇重读一遍。
      const diff = requirementDiff(before, after);
      storeRequirementRevision(task.summary.workspace, revisionId, before, diff.text);
      this.bypass(task, "保存需求文档处理起点", this.reviewRoundArchive(task).begin(annotations, annotations, "需求原文"));
      this.applyRequirementContent(task, after);
      task.summary.requirement_revisions = [
        ...(task.summary.requirement_revisions ?? []),
        {
          id: revisionId,
          at: new Date().toISOString(),
          annotation_ids: annotations.map((item) => item.id),
          additions: diff.additions,
          deletions: diff.deletions,
        },
      ];
      // 先把新正文落袋，再把意见标成已送达。即使进程在两者之间中断，
      // 恢复后也只会要求重提，不会拿半份文档冒充已经闭环。
      this.persist(task);
      const store = this.annotations(task);
      const applied = new Set(store.markSentFor(annotations, "interrupt"));
      for (const receipt of receipts) {
        if (!applied.has(receipt.annotation_id)) continue;
        store.respond(receipt.annotation_id, {
          revision: receipt.revision,
          outcome: receipt.outcome,
          summary: receipt.summary,
          evidence: receipt.evidence ?? [],
        });
      }
      task.summary.requirement_revision = undefined;
      task.summary.detail = "Agent 已修改需求文档，等待检视意见闭环后确认进入分析";
      this.persist(task);
      succeeded = true;
    } catch (error) {
      const current = task.summary.requirement_revision;
      if (!this.shuttingDown && auxiliarySessionEpoch(task) === sessionEpoch && current?.id === revisionId
          && task.summary.status === "waiting_for_human") {
        const message = String(error instanceof Error ? error.message : error)
          .slice(0, 500);
        task.summary.requirement_revision = {
          ...current,
          state: "failed",
          finished_at: new Date().toISOString(),
          error: message,
        };
        task.summary.detail = `Agent 修改需求文档失败：${message}`;
        this.persist(task);
      }
      throw error;
    } finally {
      untrackAuxiliarySession(task, driver);
      try {
        driver?.dispose();
      } catch (error) {
        this.options.log?.(
          `任务 ${task.summary.id} 需求文档修改会话释放失败：${String(error)}`);
      }
      // 执行事件已进任务日志，会话和改动历史已进 requirement-history，副本不再
      // 有权威价值；失败现场保留，便于定位模型/门禁/文件错误。
      if (succeeded && existsSync(reviewRoot)) {
        try {
          removeTaskTree(reviewRoot);
        } catch (error) {
          // 临时副本清扫是旁路，不能把已经可靠入账的成功轮反报成失败。
          this.options.log?.(
            `任务 ${task.summary.id} 需求文档修改临时目录清理失败：${String(error)}`);
        }
      }
    }
  }

  /** 页面按 id 取某一轮修改的对比:改前全文 + 统一 diff。 */
  requirementRevision(
    id: string,
    revisionId: string,
  ): { before: string; diff: string; entry?: NonNullable<TaskSummary["requirement_revisions"]>[number] } | undefined {
    const task = this.tasks.get(id);
    if (!task) return undefined;
    const stored = readRequirementRevision(task.summary.workspace, revisionId);
    if (!stored) return undefined;
    return {
      ...stored,
      entry: task.summary.requirement_revisions?.find((item) => item.id === revisionId),
    };
  }

  historyMutationInProgress(id: string): boolean {
    return this.historyMutationActive.has(id);
  }

  /** 责任人主动发出的 Committer 检视邀请。邀请先落盘，再发送；通知
   * 失败也不会把“有人应当检视”这个事实弄丢。 */
  async requestReview(
    id: string,
    requester: string,
    committer: string,
  ): Promise<ReviewRequest> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (isReviewTaskEnded(task.summary.status)) throw new TaskControlError(
      `任务已${task.summary.status === "canceled" ? "取消" : "结束"}，不能再邀请检视`);
    const notifier = this.options.notifier;
    if (!notifier) throw new Error("本部署未接通知器");
    const review = this.reviews.create({
      taskId: id,
      taskTitle: task.summary.title ?? taskTitle(task.summary.requirement),
      requester,
      committer,
    });
    const result = await notifier.notifyReview({
      taskId: id,
      senderAccount: requester,
      account: committer,
      summary: review.task_title,
      link: reviewTaskLink(this.notificationLinkBase(), id, review.id),
    });
    return this.reviews.delivery(review.id, result);
  }

  listReviewsFor(committer: string): ReviewRequest[] {
    return this.reviews.forCommitter(committer);
  }

  listTaskReviews(taskId: string): ReviewRequest[] {
    if (!this.tasks.has(taskId)) throw new NotFoundError(`任务 ${taskId} 不存在`);
    return this.reviews.forTask(taskId);
  }

  completeReview(id: string, committer: string): ReviewRequest {
    const current = this.reviews.list().find((item) => item.id === id);
    if (!current) throw new Error(`检视邀请 ${id} 不存在`);
    if (current.committer !== committer) {
      throw new Error("只能完成邀请给自己的检视");
    }
    if (current.status !== "pending") return current;
    const task = this.tasks.get(current.task_id);
    if (!task) throw new Error(`任务 ${current.task_id} 不存在`);
    assertReviewCanComplete(this.annotations(task).visible().filter((item) =>
      item.author === committer));
    const record = this.reviews.complete(id, committer);
    // 收口回执:发起人在等这个信号——不发,他只能反复刷页面或线下问
    // (2026-08-30 审计:检视完成静默,两边互等)。纯旁路,失败只留日志。
    if (this.options.notifier && record.requester
        && record.requester !== committer) {
      this.bypass(undefined, "检视完成回执", this.options.notifier.notifyOutcome({
        taskId: record.task_id,
        account: record.requester,
        status: `review-completed:${record.id}`,
        summary: `${committer} 已完成对「${record.task_title}」的检视,`
          + "可以继续推进任务",
        link: personalTaskLink(
          this.notificationLinkBase(), record.requester, record.task_id),
      }));
    }
    return record;
  }

  /** 启动一次与真实任务同约束的短命容器，验证的不是宿主 PATH，而是
   * 真正会承载 Agent 命令的镜像、挂载、身份和工具链。 */
  private async probeTaskContainerToolchain(trace?: SystemCheckTrace): Promise<{
    ready: boolean;
    detail: string;
    suggestion?: string;
  }> {
    const isolation = this.options.isolation;
    if (!isolation) {
      return {
        ready: false,
        detail: "未配置统一任务容器",
        suggestion: "启动时加 --isolate-image <统一构建镜像>",
      };
    }
    // 自检也使用真实的“父目录/仓名”包络，避免工具链全绿、内部 C++
    // 项目却因 build/../../ 被拍扁到根目录而失败。
    const workspaceRoot = join(this.options.dataDir, "system-check-container");
    const workspace = join(workspaceRoot, "MfcProbeRepository");
    mkdirSync(workspace, { recursive: true });
    const kernelRoot = this.options.host?.kernelRoot;
    const mounted = this.containerMountsForRepository(
      "mae-flow-cloud/system-check",
      [
        ...(isolation.volumes ?? []),
        ...(kernelRoot ? [`${kernelRoot}:${kernelRoot}:ro`] : []),
      ],
      workspace,
    );
    const expectsMavenSettings = hasContainerVolumeDestination(
      mounted.volumes,
      "/etc/mae-flow/maven/settings.xml",
    );
    const instance = taskContainerInstance(this.options.dataDir).namePrefix;
    const containerName = `mfc-${instance}-system-check-${randomUUID().slice(0, 8)}`;
    const container = this.createTaskContainer({
      image: isolation.image,
      workspace,
      name: containerName,
      log: this.options.log,
      volumes: mounted.volumes,
      limits: {
        memory: isolation.memory,
        cpus: isolation.cpus,
        user: isolation.user,
        pidsLimit: isolation.pidsLimit,
      },
      options: {
        labels: {
          ...(isolation.labels ?? {}),
          "com.mae-flow-cloud.role": "system-check",
        },
        readOnlyRoot: isolation.readOnlyRoot,
        tmpfsHome: isolation.tmpfsHome,
        tmpfsTmp: isolation.tmpfsTmp,
        network: isolation.network,
        environment: {
          ...mounted.environment,
          ...(kernelRoot ? { MFC_KERNEL_ROOT: kernelRoot } : {}),
          ...(expectsMavenSettings ? { MFC_EXPECT_MAVEN_SETTINGS: "1" } : {}),
        },
        forwardEnvironment: isolation.forwardEnvironment,
        stopGraceSeconds: isolation.stopGraceSeconds,
        managementTimeoutMs: isolation.managementTimeoutMs,
      },
    });
    let output = "";
    let failure: unknown;
    let failurePhase = "start";
    let detail = "";
    try {
      await (trace ? trace.phase("container.start", () => container.start()) : container.start());
      failurePhase = "toolchain-exec";
      const command = [
        "set -eu",
        // 写入真正的 bind-mounted workspace，避免“只在 /tmp 能编译”
        // 的坏镜像通过自检。EXIT trap 保证失败路径也不留探针文件。
        'scratch="$PWD/.mfc-self-check-$$"',
        'trap \'rm -rf "$scratch"\' EXIT',
        'mkdir -p "$scratch"',
        'test -w "$PWD"',
        // Maven 会从 passwd 数据库而非 $HOME 发现用户目录；两者漂移时
        // settings 明明挂好了也会被 Maven 静默忽略。
        'passwd_home="$(awk -F: -v uid="$(id -u)" \'$3 == uid { print $6; exit }\' /etc/passwd)"',
        'test -n "$passwd_home"',
        'test "$passwd_home" = "$HOME"',
        // 五类缓存都必须是实际可写挂载；逐个写读删，不只看目录权限位。
        'sdk_cache="$(dirname "$PWD")/cpp_sdk_repository"',
        'for cache in /cache/maven /cache/npm /cache/ccache /cache/xdg "$sdk_cache"; do test -d "$cache"; probe="$cache/.mfc-self-check-$$"; printf cache-ok > "$probe"; test "$(cat "$probe")" = cache-ok; rm -f "$probe"; done',
        // 复现内部 C++ 仓 svc_profile.sh 的路径算法：仓库 build/../../
        // 必须回到聚合根，聚合根/<仓名> 必须就是当前仓库。
        'mkdir -p "$PWD/build"',
        'envelope_root="$(cd "$PWD/build/../.." && pwd)"',
        'test "$envelope_root/$(basename "$PWD")" = "$PWD"',
        // 内部基础镜像曾把 profile、平台 CLI 和 CA 路径做成 0750
        // root:root；root 阶段 docker build 全绿，10001 真跑却全拒绝。
        'for script in /etc/profile.d/*.sh; do test ! -e "$script" || test -r "$script"; done',
        'for directory in /etc/pki /etc/pki/tls /etc/pki/tls/certs; do test ! -e "$directory" || test -x "$directory"; done',
        'for ca in /etc/pki/tls/certs/ca-bundle.crt /etc/ssl/certs/ca-certificates.crt; do test ! -e "$ca" || test -r "$ca"; done',
        'for optional in codehub-cli spes; do path="$(command -v "$optional" 2>/dev/null || true)"; test -z "$path" || test -x "$path"; done',
        // 真任务会把内核根只读挂入；父目录 0750 时工具链自检会绿，
        // mae-flow 第一条命令却 Permission denied。这里必须同形验证。
        'if test -n "${MFC_KERNEL_ROOT:-}"; then test -x "$MFC_KERNEL_ROOT"; test -r "$MFC_KERNEL_ROOT/scripts/mae-flow.py"; fi',
        "java -version 2>&1",
        "java -version 2>&1 | grep -Eq 'version \\\"21([.]|\\\"| )'",
        'mvn_info="$(mvn --version 2>&1)"',
        'printf \'%s\\n\' "$mvn_info"',
        'printf \'%s\\n\' "$mvn_info" | grep -Eq \'Java version: 21([., ]|$)\'',
        'mvn_java_home="$(printf \'%s\\n\' "$mvn_info" | sed -n \'s/^.*runtime: \\([^,]*\\).*$/\\1/p\' | head -n 1)"',
        'test -n "$mvn_java_home"',
        'test -r "$mvn_java_home/lib/security/cacerts"',
        'if test "${MFC_EXPECT_MAVEN_SETTINGS:-}" = 1; then test -r /etc/mae-flow/maven/settings.xml; test -r "$HOME/.m2/settings.xml"; fi',
        "node --version",
        'test "$(node -p \'Number(process.versions.node.split(\".\")[0])\')" -ge 18',
        "npm --version",
        'test "$(npm --version | cut -d. -f1)" -ge 9',
        "c++ --version",
        "ar --version",
        "bison --version",
        "flex --version",
        "if command -v ccache >/dev/null 2>&1; then ccache --version; else echo __MFC_CCACHE_OPTIONAL_MISSING__; fi",
        "git --version",
        "python3 --version",
        // Cloud 的真正第一步不是“Python 能启动”，而是托管任务能在同一
        // 容器挂载/用户下完成 init，并在 config_confirm 拒绝源码写入。
        // 过去自检全绿但 init 失败后 INACTIVE 继续放行，正是因为只测了
        // 文件可读，从未打过这条真实入口。
        'if test -n "${MFC_KERNEL_ROOT:-}"; then flow_probe="$scratch/managed-flow"; mkdir -p "$flow_probe"; cd "$flow_probe"; git init -q; git config user.name mfc-probe; git config user.email mfc-probe@localhost; printf \'export const probe = 1;\\n\' > main.ts; git add main.ts; git commit -qm initial; printf \'%s\\n\' \'{"execution_contract":{"schema":"mae-flow-execution/1","host":"cloud","compile":"pipeline","ut_write":"agent","ut_run":"pipeline","codecheck":"pipeline","git_push":"host"},"UT生成方式":"仓内写法"}\' > .mae-flow-order.json; MAE_FLOW_HOST=cloud python3 "$MFC_KERNEL_ROOT/scripts/mae-flow.py" init > init.log; test -s .mae-flow.json; MAE_FLOW_HOST=cloud python3 "$MFC_KERNEL_ROOT/scripts/mae-flow.py" current > current.log; grep -q \'config_confirm\\|配置确认\' current.log; if MAE_FLOW_HOST=cloud python3 "$MFC_KERNEL_ROOT/scripts/mae-flow.py" gate edit main.ts > gate.log 2>&1; then echo \'managed flow edit gate unexpectedly allowed source write\' >&2; exit 41; fi; grep -q \'交付方式尚未选定\' gate.log; cd "$OLDPWD"; fi',
        'printf \'class MfcSelfCheck { public static void main(String[] a) { System.out.print("java-ok"); } }\\n\' > "$scratch/MfcSelfCheck.java"',
        'javac -d "$scratch" "$scratch/MfcSelfCheck.java"',
        'java -cp "$scratch" MfcSelfCheck',
        'printf \'#include <iostream>\\nint main(){std::cout<<" cpp-ok";}\\n\' > "$scratch/check.cpp"',
        'c++ "$scratch/check.cpp" -o "$scratch/check"',
        '"$scratch/check"',
        "node -e 'process.stdout.write(\" node-ok\")'",
        'printf \' __MFC_CONTAINER_TOOLCHAIN_OK__\\n\'',
      ].join("; ");
      const execute = () => container.exec(command, workspace, {
        timeout: 60,
        onData: (chunk) => { output += chunk.toString(); },
      });
      const result = await (trace ? trace.phase("container.exec", execute) : execute());
      if (result.exitCode !== 0
          || !output.includes("__MFC_CONTAINER_TOOLCHAIN_OK__")) {
        throw new Error(`容器工具链自检退出码 ${result.exitCode}`);
      }
      failurePhase = "verify-metadata";
      const immutable = container.metadata?.immutableImageReference
        ?? isolation.image;
      detail = `镜像 ${immutable} 已真实启动；passwd HOME 与容器 HOME 一致，`
        + `Maven 实际运行于 JDK 21 且 JVM cacerts 可读${expectsMavenSettings
          ? "、部署 Maven settings 已接入" : ""}；bind 工作区可写并以 JDK 21/Maven、`
        + "C/C++ 完成编译执行，Maven/npm/ccache/XDG 缓存均可写；"
        + "Node 18+/npm 9+、Git、Python 工具及 profile/CA/可选平台 CLI"
        + `${kernelRoot ? "、Mae-Flow 内核挂载" : ""}权限通过`;
      if (container.diagnostics?.crossRepoSearch) detail += `；${container.diagnostics.crossRepoSearch}`;
      if (output.includes("__MFC_CCACHE_OPTIONAL_MISSING__")) detail += "；ccache 未安装，使用原生编译器（不影响编译）";
      if (kernelRoot) {
        detail += "；容器内托管任务 init/current 与配置阶段源码写入拦截通过";
      }
    } catch (error) {
      failure = error;
    } finally {
      try {
        await (trace ? trace.phase("container.stop", () => container.stop()) : container.stop());
      } catch (error) {
        failurePhase = failure ? `${failurePhase}+cleanup` : "cleanup";
        failure = failure
          ? new AggregateError([failure, error], "自检容器执行及清理均失败")
          : error;
      }
    }
    if (!failure) return { ready: true, detail };
    const tail = output.trim().split("\n").slice(-8).join(" | ");
    const metadata = container.metadata;
    const context = `phase=${failurePhase === "start" ? container.diagnostics?.phase ?? failurePhase : failurePhase} role=system-check name=${containerName}`
      + ` id=${(metadata?.containerId ?? container.diagnostics?.containerId)?.slice(0, 12) ?? "unknown"}`
      + ` image=${metadata?.immutableImageReference ?? isolation.image}`;
    return {
      ready: false,
      detail: "统一任务容器或其工具链不可用",
      suggestion: `${context}: ${String(failure)}`
        + `${tail ? `；末段输出: ${tail}` : ""}`,
    };
  }

  /** 管理员部署自检：不发送测试消息、不创建业务任务，也不改变运行配置；
   * 会启动并销毁一个短命构建容器，以免把宿主工具链误报成任务可用。 */
  systemCheckStatus() { return this.systemCheckTrace?.snapshot(); }

  systemCheck(): Promise<SystemCheckResult> {
    // 部署脚本与管理页同时自检时共用正在执行的检查，避免重复启动容器。
    if (this.activeSystemCheck) return this.activeSystemCheck;
    const trace = this.systemCheckTrace = new SystemCheckTrace(this.options.log);
    this.activeSystemCheck = Promise.resolve().then(() => this.runSystemCheck(trace)).then(check => {
      const result = withKnowledgeIndexHealth(check, this.getKnowledgeSearch().indexHealth(), this.memorySidecar);
      trace.finish({ overall: result.overall, checks: result.items.map(item => ({ key: item.key, status: item.status })) });
      return result;
    }, error => { trace.finish({ error: true }); throw error; }).finally(() => {
      this.activeSystemCheck = undefined; this.systemCheckTrace = undefined;
    });
    return this.activeSystemCheck;
  }

  private runSystemCheck(trace: SystemCheckTrace): Promise<SystemCheckResult> {
    return runDeploymentCheck({ options: this.options, model: this.activeModelChoice(),
      vision: this.activeVisionChoice(), linkBase: this.notificationLinkBase(),
      platform: this.effectivePlatformUrl(), buildSlots: this.prePushBuildSlotCount(), trace,
      refreshPlatform: () => this.refreshDeliveryPlatformCheck(),
      probeContainer: () => this.probeTaskContainerToolchain(trace) });
  }

  private project(task: TaskState, includeKnowledgeUsage = false, preparedPlan?: ExecutionPlanReading,
    cardsOnly = false, queuePositions?: ReadonlyMap<string, number>): TaskSummary {
    const record = task.notifyRecord;
    const summary = this.moduleOwnership(task.summary);
    let feedback: FeedbackRecord[] = [];
    let feedbackError: string | undefined;
    if (!cardsOnly) {
      try {
        feedback = new FeedbackStore(
          join(task.summary.workspace, "feedback", "index.jsonl"),
        ).list();
      } catch (error) {
        feedbackError = `这张任务的持续检视索引损坏，已隔离该任务并等待从内核恢复：${
          String(error).slice(0, 500)}`;
      }
    }
    const rawProgress = this.taskProgress(task);
    const progress: TaskProgress | undefined = rawProgress?.phases.length
      ? rawProgress
      : this.placeholderProgress(task, rawProgress) ?? rawProgress;
    const requirementGraph = summary.requirement_graph
      ? {
          ...summary.requirement_graph,
          dependencies: scheduledGraphDependencies(this.dependencyHost(), summary.requirement_graph),
          repositories: summary.requirement_graph.repositories.map((repository) => {
            const child = repository.task_id
              ? this.tasks.get(repository.task_id) : undefined;
            return child ? {
              ...repository,
              ticket: child.summary.ticket,
              task_status: child.summary.status,
              current_phase: this.taskProgress(child)?.current_phase,
            } : { ...repository };
          }),
        }
      : undefined;
    const parent = summary.parent_task_id
      ? this.tasks.get(summary.parent_task_id) : undefined;
    const planReading = includeKnowledgeUsage
      ? preparedPlan ?? readCurrentExecutionPlanReading({
          kernelRoot: this.options.host?.kernelRoot,
          workspace: task.cwd ?? summary.workspace,
          python: this.options.host?.python,
        })
      : undefined;
    const executionPlan = planReading?.plan;
    // 活方案对拍(审计 P0-1):定制链路上任何一环退化都必须走到人眼前。
    const planAlerts: string[] = [];
    if (planReading) {
      planAlerts.push(...planReading.kernel_warnings);
      for (const diag of executionPlan?.customization.diagnostics ?? []) {
        if (diag.code === "profile_invalid") {
          planAlerts.push(`⚠ ${diag.message}`);
        }
      }
      if (!planAlerts.length && executionPlan
          && hasStructuralWorkflowProjectionMismatch(
            summary.workflow_profile, executionPlan)) {
        // 这里只处理真正带 final_snapshot 的结构化定格。补充型 profile
        // 正常来源就是 platform_default+overrides，已由上面的谓词排除；
        // 结构化方案退化时按事实说投影缺失，不把责任推给 Agent。
        planAlerts.push(
          "⚠ 本任务下单时定格的工作流方案投影缺失或未被内核读到"
          + `(内核实际执行来源: ${executionPlan.customization.effective_source})`
          + "——通常为投影缺失而非执行偏离;若需确认,请核对任务详情中的方案指纹。");
      }
    }
    // cloud_push_confirm 是 Cloud 自己生成的卡，不在内核 flow.json 里。
    // 云端原生卡隔离内核脉冲，不继承当前内核步骤的检视与选项语义。
    // 在同一处把关闭/返工语义投影出去，历史待办读取时也能立即恢复。
    const choiceEffects: StepChoiceEffect[] = summary.waiting?.step === HOST_PUSH_CONFIRM_STEP
      ? HOST_PUSH_CHOICE_EFFECTS : summary.waiting?.step === CLOUD_SPLIT_PROPOSAL_STEP
        ? [{
            key: "split",
            answers: [SPLIT_PROPOSAL_ACCEPT],
            allowsSourceEdit: false,
            handlesFeedback: false,
            closesFeedback: false,
          }, {
            key: "decline",
            answers: [SPLIT_PROPOSAL_DECLINE],
            allowsSourceEdit: false,
            handlesFeedback: false,
            closesFeedback: false,
          }]
      : summary.waiting?.step === CLOUD_PUSH_CONFIRM_STEP
        ? [{
            key: "confirm",
            answers: [PUSH_CONFIRM_ACCEPT, "确认按清单推送", "确认推送并进入检视"],
            allowsSourceEdit: false,
            handlesFeedback: false,
            closesFeedback: false,
          }, {
            key: "rework",
            answers: [PUSH_CONFIRM_REWORK, "需要调整代码（按清单返工）"],
            allowsSourceEdit: true,
            handlesFeedback: true,
            closesFeedback: false,
          }]
        : cardsOnly ? [] : this.reviewChoiceEffects(task, summary.waiting?.question, summary.waiting);
    const reviewContract = summary.waiting && !cardsOnly
      ? this.taskReviewContract(task, summary.waiting.question, choiceEffects)
      : undefined;
    const recommendedView: "source" | "doc" | "chain" | "diff" | undefined =
      summary.waiting?.step === HOST_PUSH_CONFIRM_STEP ? "diff"
      : summary.waiting?.step === CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP
        || summary.waiting?.step === CLOUD_SPLIT_PROPOSAL_STEP
        || summary.waiting?.step === MR_DESCRIPTION_STEP
        ? "source"
      : this.isRequirementAnalysis(task)
      ? "chain"
      // 云端原生步骤的检视面由云端自己钉死,不搭内核映射的兜底便车。
      : summary.waiting?.step === CLOUD_PUSH_CONFIRM_STEP
        ? "diff"
        : this.isTsTaskFlow(task) ? (summary.waiting && tsStageConfirmationContext(summary.waiting.question) ? "doc" : undefined)
          : stepReviewSurface(this.options.host?.kernelRoot, cardsOnly ? undefined : this.reviewContractStep(task, summary.waiting));
    // 排队位次投影:status=queued 时人第一想知道的是"排到哪了"。
    const queueIndex = summary.status === "queued"
      ? (queuePositions ?? runnableQueuePositions(this.dependencyHost(true), this.queue)).get(summary.id) ?? -1
      : -1;
    const projectedDelivery = summary.delivery
      ? {
          ...summary.delivery,
          ...(summary.delivery.prepush ? {
            prepush_runtime: this.prePushRuntime(task),
          } : {}),
        }
      : undefined;
    const recoveryRetry = task.recoveryGateRetry?.epoch === task.controlEpoch ? task.recoveryGateRetry : undefined;
    const deadline = Date.parse(summary.delivery?.verify_deadline ?? "");
    const retryNotice = !summary.delivery?.stalled && ["verifying", "await_merge"].includes(summary.status)
      ? deliveryQueryRetryNotice("门禁查询", recoveryRetry, deadline)
        ?? deliveryQueryRetryNotice("门禁查询", task.mergeGateRetry)
        ?? (task.pipelinePoll && samePublication(task.pipelinePoll.scope, publicationScope(summary))
          ? deliveryQueryRetryNotice("流水线查询", task.pipelineQueryRetry, deadline) : undefined)
      : undefined;
    const projected = {
      ...summary,
      ...(retryNotice ? { detail: retryNotice } : {}),
      requirement_graph: requirementGraph,
      parent_task: parent ? {
        id: parent.summary.id,
        title: parent.summary.title,
        ticket: parent.summary.ticket,
        status: parent.summary.status,
      } : undefined,
      delivery: retryNotice && projectedDelivery ? {
        ...projectedDelivery,
        waiting_on: [retryNotice, projectedDelivery.waiting_on].filter(Boolean).join("；"),
      } : projectedDelivery,
      delivery_report: cardsOnly ? undefined : deliveryReportView(summary.workspace),
      // 开发助手占场时,"从当前现场恢复"是条死路(resume 会 409 让人
      // 去交还)——focus 必须知道占场事实才能指对路(MFC-029)。
      ...(task.assistantActive ? { assistant_engaged: true } : {}),
      ...(queueIndex >= 0 ? { queue_position: queueIndex + 1 } : {}),
      title: summary.title ?? taskTitle(summary.requirement),
      updated_at: summary.updated_at ?? summary.created_at,
      last_progress_at: taskProgressTimestamp(summary),
      notify: record
        ? {
            delivered: record.delivered,
            settled: record.settled,
            attempts: record.attempts,
            last_error: record.last_error,
          }
        : undefined,
      progress,
      execution_plan: executionPlan,
      ...(planAlerts.length ? { execution_plan_alerts: planAlerts } : {}),
      token_usage: tokenUsageSnapshot(task.tokenUsage),
      model_lane: summary.model_lane,
      waiting: summary.waiting && reviewContract
        ? {
            ...summary.waiting,
            question: requirementQuestionForDisplay(reviewContract.question),
            ...(recommendedView ? { recommended_view: recommendedView } : {}),
            ...(reviewContract.effects.length ? {
              choice_effects: reviewContract.effects.map((effect) => ({
                key: effect.key,
                answers: effect.answers,
                allows_source_edit: effect.allowsSourceEdit,
                handles_feedback: effect.handlesFeedback,
                closes_feedback: effect.closesFeedback,
              })),
            } : {}),
          }
        : summary.waiting && { ...summary.waiting, question: requirementQuestionForDisplay(summary.waiting.question) },
      knowledge_usage: includeKnowledgeUsage
        ? knowledgeUsageSnapshot({
            workspace: task.summary.workspace,
            selectedSkills: summary.repository_skills,
            businessModules: summary.business_modules,
          })
        : undefined,
      ...(feedback.length ? { feedback } : {}),
      ...(feedbackError ? { feedback_error: feedbackError } : {}),
    };
    const focus = projectTaskFocus(projected);
    const status_label = projectStatusLabel(projected);
    const repair_stopped = projectRepairStopped(projected);
    if (cardsOnly) {
      const { id, workspace, title, detail, status, created_at, updated_at, last_progress_at,
        completed_at, luban_account, collaborators, parent_task_id, parent_task, ticket, repo_url,
        repositories, waiting, requirement_revision, token_usage, progress, delivery } = projected;
      return {
        id, workspace, title, requirement: title, detail, status, created_at, updated_at,
        last_progress_at, completed_at, luban_account, collaborators, parent_task_id, parent_task,
        ticket, repo_url, repositories, waiting, requirement_revision, token_usage, progress,
        requirement_graph: requirementGraph,
        focus, status_label, repair_stopped,
        delivery: delivery && {
          mr_url: delivery.mr_url, final_mr: delivery.final_mr, mr_state: delivery.mr_state,
          pipeline: delivery.pipeline,
          loop: delivery.loop && { round: delivery.loop.round, state: delivery.loop.state },
        },
      };
    }
    return { ...projected, focus, status_label, repair_stopped };
  }

  /** 知识足迹是 Cloud 观测旁路：阶段只读内核投影，写失败不影响任务。 */
  private knowledgeTrace(task: TaskState, cwd: string): KnowledgeTrace {
    return new KnowledgeTrace(
      join(task.summary.workspace, "knowledge-events.jsonl"),
      task.summary.id,
      cwd,
      () => this.taskProgress(task)?.step ?? "",
      this.options.log,
    );
  }

  private isRequirementAnalysis(task: TaskState): boolean {
    // 正式下单先分析，历史多仓任务也沿用同一链路。
    return (analysisRepositories(task.summary).length > 1
        || task.summary.requirement_analysis_requested === true)
      && !task.summary.parent_task_id;
  }

  /** 只有最终拆分方案确认卡才是“送审”边界。分析过程中的普通澄清卡、
   * 页面轮询和文件保存都不能把半成品封版。 */
  private isRequirementGraphReviewWaiting(
    task: TaskState,
    waiting: Pick<WaitingRecord, "question"> | undefined = task.summary.waiting,
  ): boolean {
    return this.isRequirementAnalysis(task) && isRequirementGraphConfirmation(waiting?.question);
  }

  /** 新下单先停在工作台的需求原文检视：人只提批注，专用 Agent
   * 修改当前正本；只有主责任人明确确认才启动正式需求分析。 */
  private openRequirementAnalysisConfirmation(task: TaskState): WaitingRecord {
    const waiting = task.humanGate.createWaiting({
      taskId: task.summary.id,
      step: CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP,
      callId: `requirement-analysis-${randomUUID()}`,
      questionInput: { questions: [{
        question: "需求原文是否已经确认？",
        options: [REQUIREMENT_ANALYSIS_ACCEPT],
      }] },
      context: "请在左侧需求原文上圈选内容并填写检视意见，提交后由 Agent 修改。所有意见闭环后，确认当前文档并启动需求分析。",
    });
    task.summary.waiting = waiting;
    task.summary.status = "waiting_for_human";
    task.summary.detail = "正在工作台检视需求文档，确认后进入需求分析";
    return waiting;
  }

  private requirementAnalysisEntryAccepted(waiting: WaitingRecord): boolean {
    return [...Object.values(waiting.answers ?? {}), waiting.decision]
      .some((answer) => answer === REQUIREMENT_ANALYSIS_ACCEPT);
  }

  private finishRequirementAnalysisEntryDecision(
    task: TaskState,
    waiting: WaitingRecord,
  ): void {
    if (this.requirementAnalysisEntryAccepted(waiting)) {
      task.summary.requirement_analysis_confirmed_at = waiting.resolved_at
        || new Date().toISOString();
      task.summary.requirement_revision = undefined;
      task.summary.waiting = undefined;
      task.summary.status = "queued";
      task.summary.detail = "已确认进入需求分析，需求文档已锁定，等待启动";
      this.persist(task);
      if (!this.queue.includes(task.summary.id)) this.queue.push(task.summary.id);
      this.bypass(undefined, "任务泵", this.pump());
      return;
    }
    this.openRequirementAnalysisConfirmation(task);
    this.persist(task);
    this.notifyWaiting(task);
  }

  private taskProgress(task: TaskState): TaskProgress | undefined {
    return this.readProgress(task);
  }

  private currentStepLabel(task: TaskState, expectedStep?: string): string {
    const progress = this.taskProgress(task);
    if (expectedStep && progress?.step_id !== expectedStep) return "";
    return progress?.step ?? "";
  }

  /** WaitingRecord.step 是通知与页面共用的人话标题；流程契约必须读 pulse
   * 里的稳定步骤 ID。旧任务或纯会话模式没有 pulse 时才兼容原字段。 */
  private reviewContractStep(
    task: TaskState,
    waiting: Pick<WaitingRecord, "step"> | undefined,
  ): string | undefined {
    return waiting?.step === HOST_PUSH_CONFIRM_STEP ? waiting.step : this.taskProgress(task)?.step_id ?? waiting?.step;
  }

  /** 内核没给脉冲时按任务状态占一段。占哪一段由 flow/phases.json 的
   * placeholders 按角色指定(受理未开工 / 大需求分析中 / 拆分后子任务
   * 开发中 / 终态),名字一律来自那份文件,这里不写任何阶段字面量。 */
  private placeholderProgress(
    task: TaskState,
    raw?: TaskProgress,
  ): TaskProgress | undefined {
    const ts = this.isTsTaskFlow(task);
    const vocabulary = ts ? { names: [...TS_REQUIREMENT_PHASE_NAMES], placeholders: {
      queued: TS_REQUIREMENT_PHASE_NAMES[1], analysis: TS_REQUIREMENT_PHASE_NAMES[0],
      delivering: TS_REQUIREMENT_PHASE_NAMES[4], terminal: TS_REQUIREMENT_PHASE_NAMES[6],
    } } : this.phaseVocabulary();
    if (!vocabulary) return undefined;
    const { names: phases, placeholders } = vocabulary;
    const summary = task.summary;
    const analysis = this.isRequirementAnalysis(task);
    const activeChildPhase = (() => {
      if (!analysis || summary.requirement_graph?.stage === "analysis" || summary.status === "completed") {
        return undefined;
      }
      const childIds = (summary.requirement_graph?.repositories ?? [])
        .map((repo) => repo.task_id)
        .filter((id): id is string => Boolean(id));
      let earliestIndex = Number.POSITIVE_INFINITY;
      let earliestPhase: string | undefined;
      for (const childId of childIds) {
        const child = this.tasks.get(childId);
        if (!child || child.summary.parent_task_id !== summary.id
          || ["completed", "canceled"].includes(child.summary.status)) continue;
        // 优先展示正在运行、等待人工确认或验证中的子任务真实阶段；排队等待前置的子任务兜底。
        const cp = this.taskProgress(child)?.current_phase ?? placeholders.queued;
        const idx = phases.indexOf(cp);
        if (idx < 0) continue;
        const weight = child.summary.status === "queued" ? idx + phases.length : idx;
        if (weight < earliestIndex) {
          earliestIndex = weight;
          earliestPhase = cp;
        }
      }
      return earliestPhase;
    })();
    const phase = summary.status === "completed" ? (ts && analysis ? (activeChildPhase ?? placeholders.analysis) : placeholders.terminal)
      : analysis
        ? (summary.requirement_graph?.stage === "analysis"
          ? placeholders.analysis : (activeChildPhase ?? placeholders.delivering))
        : placeholders.queued;
    const index = phases.indexOf(phase);
    return {
      phases,
      current_index: index,
      current_phase: phase,
      // 脉冲里的步骤事实(step_id/标题/里程碑)是契约,轨道占位不吞掉它们。
      ...(raw?.step_id ? { step_id: raw.step_id } : {}),
      ...(raw?.revision !== undefined ? { revision: raw.revision } : {}),
      ...(raw?.milestone ? { milestone: raw.milestone } : {}),
      step: summary.status === "completed"
        ? (summary.delivery?.mr_url ? "MR 已合入，任务完成" : "任务完成")
        : raw?.step ?? summary.detail,
    };
  }

  /** Agent 写结构化投影，Markdown 仍是给人检视的正文。下单时那份一仓
   * 一节点的数据只用于展示候选仓，绝不能在这里“读取失败就沿用”——那会
   * 把候选仓直接建成子任务。分析期任何缺失/坏产物都显式标成未就绪。 */
  private refreshRequirementGraph(task: TaskState): void {
    if (!this.isRequirementAnalysis(task) || !task.cwd) return;
    const previous = task.summary.requirement_graph;
    // 已确认的图已经成为任务编排事实，不再让工作区文件反向改写它。
    if (previous?.stage === "confirmed"
        || task.summary.status === "coordinating") {
      return;
    }
    const ticket = task.summary.ticket ?? task.summary.id;
    const path = join(task.cwd, ".mae-flow-work", ticket,
      "requirement-graph.json");
    const plan = readRequirementPlan(task.cwd, ticket);
    const markUnavailable = (
      state: "pending" | "invalid",
      message?: string,
    ): void => {
      if (!task.summary.requirement_graph) return;
      task.summary.requirement_graph.projection_state = state;
      task.summary.requirement_graph.projection_error = message;
    };
    if (!existsSync(path)) {
      markUnavailable("pending", "尚未生成 requirement-graph.json，请从当前分析补齐仓库结论和交付单元。");
      return;
    }
    try {
      if (!plan?.content.trim() || plan.truncated) {
        throw new Error("缺少完整全局 Story（旧任务可用 CHAIN），无法核对机读图来自哪一版设计");
      }
      const graphSource = readFileSync(path, "utf-8");
      const source = parseRequirementProjectionSources(
        graphSource, plan.content, plan.source_document);
      const { planRevision, actualChainSha, projectionSha, declaresSyncContract } = source;
      assertRequirementReviewVersion(previous, task.summary.status === "waiting_for_human"
        && this.isRequirementGraphReviewWaiting(task) ? task.summary.waiting : undefined, source);
      const { assessments, repositories, dependencies } = validateRequirementProjection(
        source, task.summary.repositories ?? [], previous);
      task.summary.requirement_graph = {
        stage: task.summary.requirement_graph?.stage ?? "analysis",
        projection_state: "ready",
        sync_required: declaresSyncContract,
        ...(planRevision ? { plan_revision: planRevision } : {}),
        chain_sha256: actualChainSha,
        source_document: plan.source_document,
        projection_sha256: projectionSha,
        ...(previous?.review_snapshot ? {
          review_snapshot: { ...previous.review_snapshot },
        } : {}),
        ...(previous?.reviewed_plan_revisions?.length ? {
          reviewed_plan_revisions: [...previous.reviewed_plan_revisions],
        } : {}),
        repository_assessments: assessments,
        repositories,
        dependencies,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const changed = previous?.projection_state !== "invalid" || previous.projection_error !== message;
      markUnavailable("invalid", message);
      if (changed) this.options.log?.(`任务 ${task.summary.id} 模块依赖图不可用: ${message}`);
    }
  }

  /** 把“人此刻看到的方案”封成不可变快照。封版只发生在最终确认卡
   * 出现时；同一轮 Agent 在举卡前可以反复完善同一个 revision。 */
  private sealRequirementGraphReview(
    task: TaskState,
    waiting: WaitingRecord | undefined = task.summary.waiting,
  ): boolean {
    if (!this.isRequirementGraphReviewWaiting(task, waiting)) return false;
    this.refreshRequirementGraph(task);
    const graph = task.summary.requirement_graph;
    if (!graph || graph.projection_state !== "ready"
        || !graph.plan_revision || !graph.chain_sha256
        || !graph.projection_sha256 || !waiting) {
      return false;
    }
    const previous = graph.review_snapshot;
    if (previous?.waiting_id === waiting.waiting_id
        && previous.plan_revision === graph.plan_revision
        && previous.chain_sha256 === graph.chain_sha256
        && previous.projection_sha256 === graph.projection_sha256) {
      return false;
    }
    const reviewed = new Set(graph.reviewed_plan_revisions ?? []);
    if (reviewed.has(graph.plan_revision)
        && (previous?.plan_revision !== graph.plan_revision
          || previous.chain_sha256 !== graph.chain_sha256
          || previous.projection_sha256 !== graph.projection_sha256)) {
      graph.projection_state = "invalid";
      graph.projection_error = `版本号 ${graph.plan_revision} 已经送审过，不能重复使用；请换用新的 plan_revision`;
      return false;
    }
    reviewed.add(graph.plan_revision);
    graph.review_snapshot = {
      waiting_id: waiting.waiting_id,
      plan_revision: graph.plan_revision,
      chain_sha256: graph.chain_sha256,
      projection_sha256: graph.projection_sha256,
      sealed_at: new Date().toISOString(),
    };
    graph.reviewed_plan_revisions = [...reviewed];
    if (graph.source_document === "story.md") this.overallStories.prepareAnalysisArchitecture(task.summary.id,
      readAnalysisArchitectureInput(task.cwd, task.summary.ticket ?? task.summary.id));
    return true;
  }

  /** 进度条的阶段词表:内核 flow/phases.json,随 kernel/ 快照发布;
   * 没配 host 时用本仓随发布的快照(serve 的内核发现规则同源)。 */
  private phaseVocabulary(): KernelPhaseVocabulary | undefined {
    return kernelPhases(this.options.host?.kernelRoot
      ?? discoverKernelRoot(resolve(process.cwd())));
  }

  /** 需求流程读取当前阶段，旧流程继续读取内核面板脉冲。 */
  private readProgress(task: TaskState): TaskProgress | undefined {
    if (!task.cwd) return undefined;
    const tsState = this.isTsTaskFlow(task) ? readTsFlowState(task.cwd) : undefined;
    const milestonePath = join(task.cwd, ".mae-flow.json.build-milestones");
    if (tsState) {
      let milestone: TaskProgress["milestone"];
      try { if (tsState.current === "build") milestone = latestBuildMilestone(readFileSync(milestonePath, "utf8")); }
      catch { /* 里程碑是可选的进度说明。 */ }
      return projectTsRequirementProgress(tsState, milestone);
    }
    const pulsePath = join(task.cwd, ".mae-flow-work", "panel-pulse.js");
    if (!existsSync(pulsePath)) return undefined;
    // 词表缺失或脉冲里的阶段名不在词表里(老任务、旧内核、测试夹具的
    // 假内核):阶段轨道留空,但 step_id / 步骤标题 / 里程碑照常给——
    // 检视面、流程契约都靠脉冲里的 step_id,不能因为画不了轨道就丢掉。
    const phases = this.phaseVocabulary()?.names ?? [];
    try {
      const pulseText = readFileSync(pulsePath, "utf-8");
      const milestoneText = existsSync(milestonePath)
        ? readFileSync(milestonePath, "utf-8") : "";
      const progressSource = `${phases.join("\0")}\0${pulseText}\0${milestoneText}`;
      if (progressSource === task.progressPulse) return task.progressCache;
      const first = pulseText.indexOf("{");
      const last = pulseText.lastIndexOf("}");
      if (first < 0 || last <= first) return undefined;
      const pulse = JSON.parse(pulseText.slice(first, last + 1));
      const currentPhase = String(pulse.phase ?? "").trim();
      const currentIndex = phases.indexOf(currentPhase);
      // 脉冲带着旧词表的阶段名(阶段词表升级前的老任务):让内核按当前
      // 词表重写一次,写完缓存自然失效、下次投影就对了。只试一次,旁路。
      if (currentIndex < 0 && currentPhase && phases.length
          && this.options.host && !task.pulseRefreshAttempted) {
        task.pulseRefreshAttempted = true;
        const cwd = task.cwd;
        this.bypass(task, "按当前阶段词表重写内核脉冲",
          refreshKernelPanel({ host: { ...this.options.host, flowEngine: task.summary.flow_engine }, cwd })
            .then(() => { task.progressPulse = undefined; }));
      }
      const milestone = String(pulse.step ?? "") === "build"
        ? latestBuildMilestone(milestoneText) : undefined;
      const progress: TaskProgress = {
        phases: currentIndex >= 0 ? phases : [],
        current_index: currentIndex,
        current_phase: currentIndex >= 0 ? currentPhase : "",
        step_id: pulse.step ? String(pulse.step) : undefined,
        step: pulse.step_title ? String(pulse.step_title) : undefined,
        revision: Number.isFinite(Number(pulse.revision))
          ? Number(pulse.revision) : undefined,
        ...(milestone ? { milestone } : {}),
      };
      if (progressAdvanced(task.progressCache, progress)) {
        const at = Math.max(lstatSync(pulsePath).mtimeMs, milestone ? lstatSync(milestonePath).mtimeMs : 0);
        if (at > Date.parse(task.summary.last_progress_at ?? task.summary.created_at)) {
          task.summary.last_progress_at = new Date(at).toISOString();
          this.writeTaskState(task);
        }
      }
      task.progressPulse = progressSource;
      task.progressCache = progress;
      return progress;
    } catch (error) {
      this.options.log?.(
        `任务 ${task.summary.id} 进度摘要读取失败: ${String(error)}`);
      return undefined;
    }
  }

  eventLogPath(id: string): string {
    return join(this.tasks.get(id)!.summary.workspace, "events.jsonl");
  }

  /** 最新一轮推送前验证的事件日志路径(轮号最大者)。还没有任何轮目录
   * 时返回 undefined——SSE 端每拍重解析,等它出现;换轮(修复后新
   * HEAD 再验)时路径变化,SSE 端据此重置偏移从头放新一轮。
   * 用户点名的可观测性缺口:prepush 会话的事件一直落在轮目录里,
   * 但没有任何接口流出去,页面只有粗粒度 state。 */
  prePushEventLogPath(id: string): string | undefined {
    const task = this.tasks.get(id);
    if (!task) return undefined;
    const root = join(task.summary.workspace, "prepush");
    let best: { round: number; dir: string } | undefined;
    try {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const match = /^round-(\d+)-/.exec(entry.name);
        if (!match) continue;
        const round = Number(match[1]);
        if (!best || round > best.round) {
          best = { round, dir: join(root, entry.name) };
        }
      }
    } catch {
      return undefined; // prepush/ 还没建:本任务尚未走到推送前验证
    }
    return best ? join(best.dir, "events.jsonl") : undefined;
  }

  warmupEventLogPath(id: string): string | undefined {
    const task = this.tasks.get(id);
    if (!task) return undefined;
    const path = join(task.summary.workspace, "warmup", "events.jsonl");
    return existsSync(path) ? path : undefined;
  }

  /** 基线现场就绪即后台预编译；恢复需核对基线，不以会话次数判断。
   * 编译失败只记事实，不阻断主任务。 */
  private startBaselineWarmup(task: TaskState, epoch: number): void {
    try {
      const configured = this.options.warmup;
      if (!configured || configured.enabled === false) return;
      // 原生路径要真容器;测试注入 runner 时放行。
      if (!configured.runner && !this.options.isolation) return;
      if (this.isRequirementAnalysis(task)) return; // 分析单没有可编译的仓
      if (!task.cwd || task.warmupActive) return;
      // 中断/基础设施失败不等于编译完成；恢复时按真实基线核对后补跑。
      if (task.summary.baseline_build?.finished_at
          && task.summary.baseline_build.status !== "infrastructure_failure") return;
      task.warmupActive = true;
      void this.performBaselineWarmup(task, task.resume === true)
        .catch((error) => this.options.log?.(
          `任务 ${task.summary.id} 环境预热异常(fail-open): ${String(error)}`))
        .finally(() => { task.warmupActive = false; });
    } catch (error) {
      this.options.log?.(
        `任务 ${task.summary.id} 环境预热启动失败(fail-open): ${String(error)}`);
    }
  }

  private async performBaselineWarmup(task: TaskState, resuming: boolean): Promise<void> {
    const sessionEpoch = auxiliarySessionEpoch(task);
    const head = await runSafeWorktreeGitAsync(
      task.cwd!, ["rev-parse", "--verify", "HEAD"], { timeoutMs: 30_000 });
    if (this.shuttingDown || auxiliarySessionEpoch(task) !== sessionEpoch) return;
    const sha = String(head.stdout ?? "").trim();
    const startedAt = new Date().toISOString();
    if (head.status !== 0 || !sha) {
      task.summary.baseline_build = {
        status: "infrastructure_failure", sha: "",
        detail: `读取基线 HEAD 失败: ${String(head.stderr ?? "").slice(0, 200)}`,
        started_at: startedAt, finished_at: new Date().toISOString(),
      };
      this.persist(task);
      return;
    }
    if (resuming && !await resumedWarmupBaselineMatches(task.cwd!, sha,
        task.summary.baseline_build?.sha, task.summary.baseline)) {
      this.options.log?.(`任务 ${task.summary.id} 未补跑基线预编译：当前 HEAD 已变化或基线无法确认`);
      return;
    }
    // 工作区已有业务改动 = 这不再是基线,预热收据会把半成品的编译错
    // 扣到"环境/上游"头上——宁可不预热,不出冤案。不落收据:没跑
    // 就是没跑,不伪装成基础设施故障。
    const dirty = await this.prePushDirtyPaths(task);
    if (this.shuttingDown || auxiliarySessionEpoch(task) !== sessionEpoch) return;
    if (dirty.length) {
      this.options.log?.(
        `任务 ${task.summary.id} 工作区已有改动(${dirty.length} 处),`
        + "跳过基线预热——预热只评判基线代码");
      return;
    }
    task.summary.baseline_build = {
      status: "running", sha, started_at: startedAt,
    };
    this.persist(task);
    this.options.log?.(
      `任务 ${task.summary.id} 环境预热开跑(基线 ${sha.slice(0, 12)})`);
    const request: WarmupRunRequest = {
      taskId: task.summary.id, workspace: task.cwd!, sha,
    };
    let result: WarmupRunResult;
    try {
      result = await (this.options.warmup?.runner
        ? this.options.warmup.runner(request)
        : this.runCloudWarmupAgent(task, request, sessionEpoch));
    } catch (error) {
      result = {
        status: "infrastructure_failure",
        message: String(
          error instanceof Error ? error.message : error).slice(0, 300),
      };
    }
    if (this.shuttingDown || auxiliarySessionEpoch(task) !== sessionEpoch || !this.tasks.has(task.summary.id)) return;
    task.summary.baseline_build = {
      status: result.status,
      sha,
      ...(result.message ? { detail: result.message.slice(0, 600) } : {}),
      ...(result.build_command
        ? { build_command: result.build_command } : {}),
      started_at: startedAt,
      finished_at: new Date().toISOString(),
    };
    this.persist(task);
    this.options.log?.(
      `任务 ${task.summary.id} 环境预热收口: ${result.status}`
      + (result.message ? ` — ${result.message.slice(0, 120)}` : ""));
  }

  /** 基线预热独立会话：复用编码容器，不修改源码、不产交付证据。 */
  private async runCloudWarmupAgent(
    task: TaskState,
    request: WarmupRunRequest,
    sessionEpoch: number,
  ): Promise<WarmupRunResult> {
    if (this.shuttingDown || auxiliarySessionEpoch(task) !== sessionEpoch) throw new TaskControlError("预热已停止");
    if (!task.cwd) throw new Error("环境预热缺少代码工作区");
    const agentDir = join(task.summary.workspace, "warmup-agent");
    mkdirSync(agentDir, { recursive: true });
    this.hardenAgentGitBoundary(agentDir, task.cwd, task);
    // 同 prepush:build-notes 目录宿主预建,Agent 只写放行的那个文件。
    mkdirSync(join(task.cwd, ".mae-flow-work"), { recursive: true });
    const modelBundle = this.sessionModels(task);
    writeFileSync(join(agentDir, "models.json"),
      JSON.stringify(modelBundle.json));
    const runRoot = join(task.summary.workspace, "warmup");
    mkdirSync(runRoot, { recursive: true });
    const eventLog = new EventLog(join(runRoot, "events.jsonl"));
    const transcript = new TranscriptStore(
      join(runRoot, "transcript.jsonl"), "main");
    const attemptTimeoutMs =
      this.options.warmup?.attemptTimeoutMs ?? 25 * 60_000;
    let timedOut = false;
    const driver = await CloudSession.create({
      taskId: `${task.summary.id}:warmup`,
      agentEngine: this.taskAgentEngine(task),
      thinkingLevel: () => this.taskThinkingLevel(task),
      workspace: task.cwd,
      agentDir,
      repositoryResourceBlocks: () =>
        readResourceBlocks(this.options.dataDir),
      hostSkillsDir: taskHostSkillsDir(this.options.dataDir, task.summary),
      knowledgeModuleDataDir: this.options.dataDir,
      knowledgeContext: task.summary.host_skills_pinned ? undefined : {
        repositories: task.summary.repositories ?? [],
        technologies: [...new Set((task.summary.repository_profiles ?? [])
          .flatMap((profile) => profile.technologies))],
        businessModuleIds: (task.summary.business_modules ?? [])
          .map((module) => module.id),
      },
      repositorySkillPaths: [],
      repositorySkillResources: [],
      knowledgeTrace: this.knowledgeTrace(task, task.cwd),
      provider: modelBundle.choice?.provider ?? this.options.provider,
      model: modelBundle.choice?.model ?? this.options.model,
      eventLog,
      transcript,
      gate: new GateService({
        contract: createPrePushGateContract(this.options.contract),
        workspace: task.cwd,
        cwd: task.cwd,
        log: this.options.log,
        failClosed: Boolean(this.options.host),
      }),
      humanGate: task.humanGate,
      allowHumanQuestions: false,
      streamBashOutput: true,
      sessionId: "warmup", failClosedShell: true,
      currentStep: () => "环境预热编译",
      compactAnchor: () =>
        `环境预热编译任务(基线 ${request.sha.slice(0, 12)})`,
      onTokenUsage: (sample) => this.recordTaskTokenUsage(task, sample),
      bashOperations: this.options.isolation
        ? {
            exec: async (command, dir, execOptions) => {
              if (auxiliarySessionEpoch(task) !== sessionEpoch) throw new TaskControlError("预热已停止");
              const container = await this.activeTaskContainer(task);
              if (auxiliarySessionEpoch(task) !== sessionEpoch) throw new TaskControlError("预热已停止");
              return container.exec(command, dir, { ...execOptions, timeout: prePushCommandTimeoutSeconds(command, execOptions.timeout,
                  resolvePrePushExecutionBudget(detectPrePushBuildProfile(task.cwd!), { attemptTimeoutMs })) });
            },
          }
        : undefined,
      afterFileMutation: this.options.isolation
        ? (path) => {
          repairContainerMutationOwnership({
            workspace: task.cwd!,
            path,
            user: this.options.isolation?.user,
          });
        }
        : undefined,
      log: this.options.log,
    });
    trackAuxiliarySession(task, driver, sessionEpoch);
    const timer = setTimeout(() => {
      timedOut = true;
      void driver.abort().catch(() => undefined);
    }, attemptTimeoutMs);
    timer.unref?.();
    try {
      let outcome = await driver.start(warmupMission(
        request, Math.round(attemptTimeoutMs / 60_000)));
      for (let correction = 0; correction < 2; correction += 1) {
        if (this.shuttingDown || auxiliarySessionEpoch(task) !== sessionEpoch) return { status: "infrastructure_failure", message: "预热已停止" };
        if (timedOut) {
          return {
            status: "infrastructure_failure",
            message: `环境预热超过 ${Math.ceil(attemptTimeoutMs / 60_000)} `
              + "分钟预算,已安全停止;不代表基线编译失败",
          };
        }
        if (outcome.status === "session_ended") {
          return {
            status: "infrastructure_failure",
            message: outcome.detail ?? outcome.reason ?? "预热会话异常结束",
          };
        }
        const report = parseWarmupReport(driver.finalReply());
        if (report) return report;
        // 报告缺失只是格式问题,给一次补交机会,别把整轮预热判死。
        outcome = await driver.continueWith(
          "预热尚未收口:请按任务说明输出单行 JSON 的 <warmup-result> 结构。");
      }
      return {
        status: "infrastructure_failure",
        message: "预热会话未产出合法的 <warmup-result> 报告",
      };
    } finally {
      clearTimeout(timer);
      untrackAuxiliarySession(task, driver);
      driver.dispose();
    }
  }

  /** 行为摘要只呈现事实；HTTP 传入共享的异步增量读取结果。 */
  activity(id: string, events = readActivityEvents(this.eventLogPath(id))): ActivityView {
    const task = this.tasks.get(id)!;
    return buildActivity(events, {
      running: task.summary.status === "running",
    });
  }

  /** 会话流(只读投影):事件账、决定账、批注账、反馈索引、开发助手
   * 往来拼成"谁对谁说了什么、现在轮到谁"。每本账各自降级,读不动的写进
   * problems——旁路绝不因一本账坏了把整栏拖没。 */
  conversation(id: string, events = readActivityEvents(this.eventLogPath(id))): ConversationView {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const workspace = task.summary.workspace;
    const problems: string[] = [];
    let waiting: WaitingRecord[] = [];
    try {
      waiting = task.humanGate.all();
    } catch (error) {
      problems.push(`决定账读取失败:${String(error).slice(0, 200)}`);
    }
    let annotations: Annotation[] = [];
    let annotationHistory: AnnotationOperation[] = [];
    try {
      const store = this.annotations(task);
      annotations = store.list();
      annotationHistory = store.history();
    } catch (error) {
      problems.push(`批注账读取失败:${String(error).slice(0, 200)}`);
    }
    let feedback: FeedbackRecord[] = [];
    try {
      feedback = new FeedbackStore(join(workspace, "feedback", "index.jsonl")).list();
    } catch (error) {
      problems.push(`持续检视索引读取失败:${String(error).slice(0, 200)}`);
    }
    let interrupts: ReturnType<TaskService["listInterrupts"]> = [];
    try {
      interrupts = this.listInterrupts(id, events as SemanticEvent[]);
    } catch {
      // listInterrupts 自己已 fail-open;这里只是双保险
    }
    let assistant: Array<{
      id: string; role: "user" | "assistant"; text: string; at: string;
    }> = [];
    try {
      // 只读快照,不走 developerAssistant():那条读法会顺手中断失活会话,
      // 投影不该有副作用。
      assistant = developerAssistantConversation(
        readDeveloperAssistant(workspace), events as SemanticEvent[]);
    } catch (error) {
      problems.push(`开发助手往来读取失败:${String(error).slice(0, 200)}`);
    }
    return buildConversation({
      events, waiting, annotations, annotationHistory, feedback, interrupts,
      assistant, running: task.summary.status === "running", problems,
      taskId: task.summary.id,
      crossRepositoryUpdates: task.summary.cross_repository_updates ?? [],
    });
  }

  /** 内核现场面板文件(panel.html / panel-pulse.js / panel-stamp.js)。
   * 名字白名单由路由把守,这里只按任务工作区定位;不存在返回 undefined。 */
  panelFile(id: string, name: string): string | undefined {
    const task = this.tasks.get(id);
    if (!task?.cwd) return undefined;
    const file = join(task.cwd, ".mae-flow-work", name);
    return existsSync(file) ? file : undefined;
  }

  /** 与产物路由、批注重锚定共用同一份任务现场。 */
  artifactRoot(id: string): string | undefined {
    const task = this.tasks.get(id);
    return task && resolveTaskArtifactRoot(task.summary, task.cwd, () => this.isRequirementAnalysis(task));
  }

  /** 代码浏览独立于审批：只读计算比较基点，不创建待办或写入授权。 */
  async diffReview(id: string): Promise<PushReviewPresentation | undefined> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (!task.cwd) return undefined;
    const snapshot = await deliveryChangeSnapshot(task.cwd);
    if (!snapshot?.baseline) return undefined;
    return this.buildPushReviewPresentation(task, snapshot,
      Boolean(task.summary.delivery?.loop?.workspace_review_recheck_required));
  }

  /** Git ref 由服务端从任务历史选取；没有审批卡也能只读比较。 */
  async pushReviewDiff(
    id: string,
    scope: "changes" | "full",
  ): Promise<{ content: string; branch?: string; truncated?: boolean } | undefined> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (!task.cwd) return undefined;
    if (scope === "changes") {
      const review = await this.diffReview(id);
      if (review?.has_focused_changes) {
        return compareDeliveryRevisions(task.cwd, review.base_sha, review.head_sha);
      }
    }
    const root = this.artifactRoot(id);
    return root ? readArtifactAsync(root, DIFF_NAME) : undefined;
  }

  private memoryStore?: MemoryStore;
  private memorySidecar?: MemorySidecar;
  private memorySweepTimer?: NodeJS.Timeout;

  private memories(): MemoryStore {
    return this.memoryStore ??= new MemoryStore(this.options.dataDir);
  }

  private refreshOwnerInputs(task: TaskState): void {
    try { refreshOwnerInputProjection(this.taskHostRuntime(task)); }
    catch (error) { this.options.log?.(`用户输入已落账，阅读副本更新失败：${String(error)}`); }
  }

  private readonly changeArchives = new WeakMap<TaskState, ReviewRoundChanges>();

  private reviewRoundArchive(task: TaskState) {
    const existing = this.changeArchives.get(task);
    if (existing) return existing;
    const currentWork = kernelReviewWork(this.options.host?.kernelRoot);
    const archive = new ReviewRoundChanges(reviewArchiveDirectory(this.options.dataDir, task.summary.id), () => {
      const root = this.artifactRoot(task.summary.id);
      return { root, workspace: task.summary.workspace,
        documents: onIncomplete => reviewDocumentFiles(root, this.annotationDocumentSources(task), onIncomplete),
        texts: () => {
          const texts = [{ name: TASK_REQUIREMENT_ARTIFACT, label: "需求原文", content: task.summary.requirement }];
          const graph = this.requirementGraphAnnotationContent(task);
          if (graph) texts.push({ name: REQUIREMENT_GRAPH_ARTIFACT, label: "需求设计", content: graph });
          return texts;
        },
      };
    }, startsSession => currentWork(task.cwd, Boolean(startsSession && task.mission && task.summary.delivery?.loop?.state === "repairing")), async evidence => {
      const { choice, json } = this.sessionModels(task);
      if (this.shuttingDown || !choice || !json) return;
      try {
        return await summarizeReviewRound({ ...choice, modelsJson: json }, evidence,
          await this.readDisplayEvents(task.summary.id), this.annotations(task).history());
      } catch (error) {
        this.options.log?.(`任务 ${task.summary.id} 轮次标题生成失败：${String(error)}`);
      }
    });
    this.changeArchives.set(task, archive);
    return archive;
  }

  private icodeMutationsInput(task: TaskState): ICodeMutationsInput {
    return createICodeMutationsInput(task.summary.workspace, this.artifactRoot(task.summary.id));
  }

  private taskChangeHistory(task: TaskState) {
    return new TaskChangeHistory(this.icodeMutationsInput(task), this.reviewRoundArchive(task));
  }

  async listChangePeriods(id: string) {
    const task = this.requireTask(id, "任务不存在");
    return this.taskChangeHistory(task).periods(this.annotations(task).list());
  }

  async readRoundTitle(id: string, turn: string) {
    return this.taskChangeHistory(this.requireTask(id, "任务不存在")).title(turn);
  }

  async readAgentRound(id: string, turn: string, selection?: { path: string; kind: string }) {
    return this.taskChangeHistory(this.requireTask(id, "任务不存在")).read(turn, selection);
  }

  readReviewRound(id: string, annotationId: string, at: string, selection?: { path: string; kind: string }) {
    const task = this.requireTask(id, "任务不存在");
    return this.taskChangeHistory(task).review(this.annotations(task).list(), annotationId, at, selection);
  }

  private annotations(task: TaskState): AnnotationStore {
    if (!this.options.isolation && (task.summary.main_agent_engine ?? this.taskAgentEngine(task)) === "icode") {
      return new AnnotationStore(
        join(task.summary.workspace, "annotations.jsonl"),
        true,
        () => this.refreshOwnerInputs(task),
        (item, previous) => {
          this.bypass(task, "检视结果提醒", this.notifyReviewResult(task, item, previous));
        },
      );
    }
    const archive = this.reviewRoundArchive(task);
    return new AnnotationStore(
      join(task.summary.workspace, "annotations.jsonl"), true, () => this.refreshOwnerInputs(task),
      (item, previous) => {
        this.bypass(task, "保存检视轮次改动", archive.finish(item));
        this.bypass(task, "检视结果提醒", this.notifyReviewResult(task, item, previous));
      }, items => {
        this.bypass(task, "保存交办起点", archive.submitted(items));
      }, items => {
        try { return archive.prepare(items); }
        catch (error) { this.options.log?.(`交办起点未能保存：${String(error)}`); }
      });
  }

  /* ---------------------------------------------------------------- *
   * 检视意见的"处理完成"闸(用户 2026-09-05 拍板):
   * Agent 对已交办的意见提供修复依据、未修改理由或具体问题。
   * 内核的内容确认与看板逐条处置各有自己的判据；推送单独按用户设置执行。
   * ---------------------------------------------------------------- */

  /** 旧会话已写入的逐条回执仍可导入。 */
  private reviewReceiptsPath(task: TaskState): string {
    return resolve(task.summary.workspace, "reviews", "local-receipts.json");
  }

  /** 预留检视材料目录，兼容仍沿用文件回执的旧会话。 */
  private ensureReviewsDir(task: TaskState): void {
    try {
      mkdirSync(join(task.summary.workspace, "reviews"), { recursive: true });
    } catch (error) {
      this.options.log?.(
        `任务 ${task.summary.id} reviews 目录创建失败(意见照送): ${String(error)}`);
    }
  }

  /** 回执地址由消费者确定，文件工具或 Bash 切换目录都不能改变它。 */
  private reviewReceiptInstructionsFor(task: TaskState, items: Annotation[]): string {
    if (items.length) this.ensureReviewsDir(task);
    return workspaceReviewReceiptInstructions(items);
  }

  /** 读盘上的逐条回执并登记进批注账。与 MR 修复轮的
   * consumeWorkspaceReviewReceipts 不同:这里不是"这轮必须齐",而是"此刻
   * 盘上有什么就记什么"——举卡前和回合结束时会读,允许 Agent
   * 分批落盘。畸形/重复/未知 id 是错误(要 Agent 修文件,返回原因);旧版本
   * 回执、人已答过的追问、已闭环意见的残留是历史,直接忽略。 */
  private async consumeReviewProcessingReceipts(
    task: TaskState,
  ): Promise<string | undefined> {
    const epoch = task.controlEpoch;
    const store = this.annotations(task);
    const listed = store.list();
    const loop = task.summary.delivery?.loop;
    if (loop?.review_source === "workspace" && loop.workspace_review_annotation_ids) {
      // 首版未送出的草稿不是本轮回检任务；改字/系统重置/人工返工都会
      // 增加 rework，必须继续保留这些已进入过处理流程的意见。
      const unsent = new Set(listed.filter((item) => item.status === "draft"
        && !item.sent_at && !(item.rework ?? 0)).map((item) => item.id));
      const ids = loop.workspace_review_annotation_ids.filter((id) => !unsent.has(id));
      if (ids.length !== loop.workspace_review_annotation_ids.length) {
        loop.workspace_review_annotation_ids = ids;
        this.options.log?.(`任务 ${task.summary.id} 回检清单排除未发送初稿，草稿原样保留`);
        this.persist(task);
      }
    }
    const submitted = agentReviewAnnotations(listed);
    if (!submitted.length) return undefined;
    const path = this.reviewReceiptsPath(task);
    if (!existsSync(path)) return undefined;
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(path, "utf-8"));
    } catch (error) {
      return `逐条检视回执不是可读取的 JSON(${String(error)}),请修正后继续。`;
    }
    const rows = Array.isArray(raw) ? raw
      : raw && typeof raw === "object"
        ? (raw as { receipts?: unknown }).receipts : undefined;
    if (!Array.isArray(rows)) return "逐条检视回执缺少 receipts 数组。";
    const byId = new Map(submitted.map((item) => [item.id, item]));
    const known = new Set(listed.map((item) => item.id));
    const live = rows.filter((row) => {
      const record = (row ?? {}) as Record<string, unknown>;
      const id = String(record.annotation_id ?? "");
      const target = byId.get(id);
      // 已闭环/撤回/退回草稿的意见留下的条目是历史;真正没见过的 id 留给
      // 校验报"未知意见"。
      if (!target) return !known.has(id);
      const revision = Number(record.revision ?? 0);
      // 改字/返工之后的旧版本回执也是历史,不背书新文字,也不算错。
      return !(Number.isInteger(revision) && revision < (target.rework ?? 0));
    });
    const parsed = parseWorkspaceReviewReceipts(live, submitted);
    let error = parsed.errors.length || parsed.unexpected_ids.length
      ? `逐条检视回执未通过核对:${[
        ...parsed.errors,
        ...parsed.unexpected_ids.map((id) => `未知意见 ${id}`),
      ].join(";")}` : undefined;
    let sha: string | undefined;
    for (const receipt of parsed.receipts) {
      const target = byId.get(receipt.annotation_id)!;
      // 人在澄清卡上已经答过的追问,Agent 原样再抄一遍不能把它"复活"。
      if (answeredClarificationReceipt(target, receipt)) continue;
      const before = target.response?.revision === receipt.revision
        ? target.response : undefined;
      if (before && before.outcome === receipt.outcome
          && before.summary === receipt.summary
          && JSON.stringify(before.evidence)
            === JSON.stringify(receipt.evidence ?? [])) continue;
      if (sha === undefined) {
        // 没有 git 现场(演练/测试)就不绑提交;读不到不是回执的错。
        try { sha = task.cwd ? (await this.prePushRevision(task)).sha : ""; }
        catch { sha = ""; }
      }
      if (fixedDocumentReceipt(target, receipt)) {
        try { await this.verifyReviewDiagrams(task, [target], [receipt]); }
        catch (failure) { error = String(failure); continue; }
      }
      if (!this.current(task, epoch)) return undefined;
      const current = store.list().find((item) => item.id === receipt.annotation_id);
      if (!current || !agentReviewAnnotations([current]).length
          || (current.rework ?? 0) !== receipt.revision
          || answeredClarificationReceipt(current, receipt)) continue;
      store.respond(receipt.annotation_id, {
        revision: receipt.revision,
        outcome: receipt.outcome,
        summary: receipt.summary,
        evidence: receipt.evidence ?? [],
        ...(sha ? { fixed_sha: sha } : {}),
      });
    }
    return error;
  }

  /** 此刻还没处理完成的意见,外加回执文件本身的问题(读不动/格式坏)。
   * 文件坏了但没有待处理意见时不算事——没有东西被它挡着,只记日志。 */
  private async reviewProcessingGap(task: TaskState): Promise<{
    pending: Annotation[];
    error?: string;
  }> {
    const error = await this.consumeReviewProcessingReceipts(task);
    const deferred = deferredAnnotationIds(this.taskHostRuntime(task));
    const pending = pendingReviewProcessing(this.annotations(task).list()).filter(item => !deferred.has(`${item.id}:r${item.rework ?? 0}`));
    if (error && !pending.length) {
      this.options.log?.(`任务 ${task.summary.id} 回执文件有问题但无待处理意见: ${error}`);
    }
    return { pending, ...(error && pending.length ? { error } : {}) };
  }

  /** 给 Agent 的纠偏话:哪些意见还没处理完、各卡在哪、怎么写回执、缺
   * 信息怎么问。三道检查用同一段话,模型看到的要求不会前后不一。 */
  private reviewProcessingPrompt(
    task: TaskState,
    pending: Annotation[],
    error?: string,
  ): string {
    return [
      `还有 ${pending.length} 条已提交的检视意见没有处理完成:不能举起整体确认卡、`
        + "请先处理相关意见，缺信息时提出具体问题。",
      error ? `旧回执文件有问题：${error}` : "",
      "逐条现状:\n" + pending.map((item) =>
        `- ${describeReviewProcessingGap(item)}`).join("\n"),
      this.renderWorkspaceAnnotations(task, pending),
      this.reviewReceiptInstructionsFor(task, pending),
    ].filter(Boolean).join("\n\n");
  }

  /** 举卡前的核对(接 CloudSession.beforeHumanQuestion):还有意见没处理完
   * 就不许举确认卡;只放行形状合规的澄清卡。返回文字 = 拦下,原会话拿着
   * 这段话继续干活,不创建待办、不通知人、不伪造人的同意。 */
  private async beforeReviewQuestion(
    task: TaskState,
    input: Record<string, unknown>,
    callId: string,
  ): Promise<string | undefined> {
    if (this.isTsTaskFlow(task)) {
      if (!this.isRequirementGraphReviewWaiting(task, { question: input })) return undefined;
      try {
        this.requirementPlanForReview(task);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        return `方案确认卡未发送：${detail}\n请只修正上述问题，修好后再发起方案确认。`;
      }
      return undefined;
    }
    const { pending, error } = await this.reviewProcessingGap(task);
    if (input.purpose === "clarification") {
      const rejected = this.clarificationCardRejection(task, pending, input);
      if (!rejected || !pending.length) return rejected;
      return [rejected, this.reviewProcessingPrompt(task, pending, error)].join("\n\n");
    }
    if (pending.length) {
      this.options.log?.(`任务 ${task.summary.id} 举卡被拦:${pending.length} 条检视意见`
        + `未处理完成(${reviewProcessingKey(pending)})`);
      return this.reviewProcessingPrompt(task, pending, error);
    }
    if (isFinalCodeReview({ step: this.reviewContractStep(task, undefined), question: input })) {
      const epoch = task.controlEpoch;
      try {
        await this.deliverySummaries.prepareForReview(task, `${task.summary.id}:${callId}`, () => this.current(task, epoch));
      } catch (error) {
        return `交付报告未就绪，本次检视未发送。请处理后再发起检视：${String(error)}`;
      }
      const latest = await this.reviewProcessingGap(task);
      if (latest.pending.length) return this.reviewProcessingPrompt(task, latest.pending, latest.error);
      if (!this.current(task, epoch)) return "任务状态已变化，本次检视未发送。";
    }
    if (!this.isRequirementGraphReviewWaiting(task, { question: input })) return undefined;
    try {
      this.requirementPlanForReview(task);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return `方案确认卡未发送：${detail}\n请只修正上述问题，修好后再发起方案确认。`;
    }
  }

  private clarificationCardRejection(
    task: TaskState,
    pending: Annotation[],
    input: Record<string, unknown>,
  ): string | undefined {
    const ids = Array.isArray(input.annotation_ids)
      ? input.annotation_ids.map(String) : [];
    const byId = new Map(pending.map((item) => [item.id, item]));
    const revisions = input.annotation_revisions as Record<string, number> | undefined;
    const summary = this.clarificationText(input);
    for (const id of ids) {
      const item = byId.get(id);
      if (!item) return `意见 ${id} 不在待处理清单里,不能为它追问。`;
      if ((revisions?.[id] ?? 0) !== (item.rework ?? 0)) return `意见 ${id} 已更新，请核对最新正文；仍需追问时用 annotation_revisions 指明所读版本。`;
      if (answeredClarificationReceipt(item, { outcome: "needs_clarification", revision: item.rework ?? 0, summary })) {
        return `意见 ${id} 的同一问题已经答复，请使用已有答复继续处理。`;
      }
      if (clarificationRoundsLeft(item) <= 0) {
        return `意见 ${id} 的追问已达 ${MAX_CLARIFICATION_ROUNDS} 次上限,不能再问;`
          + "按最合理理解处理,并在回执 summary 写明假设。";
      }
    }
    const questions = Array.isArray(input.questions)
      ? input.questions as Array<{ options?: unknown }> : [];
    const options = questions.flatMap((question) =>
      Array.isArray(question?.options) ? question.options.map(String) : []);
    const closing = stepChoiceEffects(this.options.host?.kernelRoot,
      this.reviewContractStep(task, undefined)).filter((effect) => effect.closesFeedback);
    const approval = options.find((option) =>
      closing.some((effect) => matchesStepChoice(effect, option))
      || /^(?:确认(?:按清单)?推送(?:并进入检视)?|确认(?:通过|验收|合入)|全部通过|按清单推送|approve)$/i.test(option.trim()));
    if (approval) {
      return `补充信息卡只能问缺少的信息,不能带「${approval}」这类通过/推送/验收选项。`;
    }
    return undefined;
  }

  private clarificationText(question: Record<string, unknown>): string {
    return (Array.isArray(question.questions) ? question.questions : [])
      .map(item => String(item?.question ?? "").trim()).filter(Boolean).join("\n");
  }

  /** 问题和答复取自同一张持久化卡。旧卡没有版本，只沿用发卡时已有的追问。 */
  private projectReviewClarification(task: TaskState, waiting: WaitingRecord): void {
    const question = waiting.question;
    if (question.purpose !== "clarification" || !Array.isArray(question.annotation_ids)) return;
    const versions = question.annotation_revisions as Record<string, number> | undefined;
    const recorded = waiting.continuation?.clarification_answer;
    const answer = waiting.status === "resolved"
      ? (typeof recorded === "string" ? recorded : renderDecision(waiting).trim()) : undefined;
    if (!versions && !answer) return;
    const ids = new Set(question.annotation_ids);
    const summary = this.clarificationText(question);
    const store = this.annotations(task);
    const answered: Annotation[] = [];
    for (const item of pendingReviewProcessing(store.list())) {
      const revision = item.rework ?? 0;
      if (!ids.has(item.id) || (versions && versions[item.id] !== revision)
          || (item.response && item.response.responded_at > waiting.created_at)
          || item.clarifications?.some(row => row.revision === revision
            && (row.answered_at > waiting.created_at || (row.question === summary && row.answer !== undefined)))) continue;
      try {
        if (versions && (item.response?.revision !== revision || item.response.summary !== summary)) {
          store.respond(item.id, { revision, outcome: "needs_clarification", summary, evidence: [], responded_at: waiting.created_at });
        }
        if (answer && (versions || (item.response?.revision === revision && item.response.outcome === "needs_clarification"))) {
          answered.push(store.answerClarification(item.id, answer, waiting.decided_by, waiting.resolved_at));
        }
      } catch (error) {
        this.options.log?.(`任务 ${task.summary.id} 追问暂未更新到意见 ${item.id}：${String(error)}`);
      }
    }
    if (answered.length) {
      this.bypass(task, "保存检视追问的答复起点", this.reviewRoundArchive(task).submitted(answered));
      this.pruneReviewReceipts(task, answered.map(item => item.id));
    }
  }

  /** 移除已被工具答复或人工澄清替换的旧文件条目。 */
  private pruneReviewReceipts(task: TaskState, ids: string[]): void {
    const path = this.reviewReceiptsPath(task);
    if (!existsSync(path)) return;
    try {
      const raw = JSON.parse(readFileSync(path, "utf-8"));
      const rows: unknown = Array.isArray(raw) ? raw : raw?.receipts;
      if (!Array.isArray(rows)) return;
      const drop = new Set(ids);
      const remaining = rows.filter((row) => !drop.has(
        String((row as Record<string, unknown> | null)?.annotation_id ?? "")));
      if (remaining.length === rows.length) return;
      const next = Array.isArray(raw) ? remaining : { ...raw, receipts: remaining };
      writeFileSync(path, JSON.stringify(next, null, 2));
    } catch (error) {
      this.options.log?.(
        `任务 ${task.summary.id} 移除已答复意见的旧文件回执失败：${String(error)}`);
    }
  }

  private hasPublishedOverallStory(task: TaskState): boolean {
    return !task.summary.parent_task_id && !!currentStoryFile(task.summary.workspace);
  }

  /** 批注靶子既可能是真实产物，也可能是任务快照里的需求原文。 */
  private annotationArtifactContent(
    task: TaskState,
    artifact: string,
  ): string | undefined {
    if (artifact === TASK_REQUIREMENT_ARTIFACT) {
      return task.summary.requirement;
    }
    if (artifact === REQUIREMENT_GRAPH_ARTIFACT) {
      return this.requirementGraphAnnotationContent(task);
    }
    const root = this.artifactRoot(task.summary.id);
    return readArtifact(root, artifact, this.annotationDocumentSources(task))?.content;
  }

  private renderWorkspaceAnnotations(task: TaskState, items: Annotation[]): string {
    let batch = items;
    if (items.some(item => item.kind === "doc")) {
      const root = this.artifactRoot(task.summary.id);
      const workRoot = root && join(root, ".mae-flow-work") + sep;
      const documents = reviewDocumentFiles(root, this.annotationDocumentSources(task));
      const byArtifact = new Map(documents.map(doc => [doc.annotationName ?? doc.name, doc]));
      batch = items.map(item => {
        if (item.kind !== "doc") return item;
        const doc = byArtifact.get(item.artifact);
        if (doc?.workingFile) return { ...item, file: doc.workingFile };
        if (workRoot && doc?.path.startsWith(workRoot)) {
          const file = relative(task.cwd ?? task.summary.workspace, doc.path).split(sep).join("/");
          return { ...item, file };
        }
        if (root && !doc && item.artifact.includes("/") && item.artifact.endsWith(".md")) {
          return { ...item, file: `历史文档 ${item.artifact}（请核对当前位置和原文）` };
        }
        return item;
      });
    }
    if (this.isTsTaskFlow(task)) return draftTextFromAnnotations(batch);
    return renderAnnotations(batch, this.ticketOf(task), { batch: true });
  }

  private annotationDocumentSources(task: TaskState) {
    return {
      pipelineRoot: join(task.summary.workspace, "pipeline"),
      taskMaterialRoot: task.summary.workspace,
      analysisStory: task.summary.requirement_graph && !task.summary.parent_task_id && !isMainTaskDelivery(task.summary)
        ? `${task.summary.ticket ?? task.summary.id}/story.md` : undefined,
      publishedStory: this.hasPublishedOverallStory(task),
      singleUnitDelivery: isMainTaskDelivery(task.summary),
    };
  }

  private async readAgentDocument(task: TaskState, artifact: string): Promise<string | undefined> {
    const virtual = artifact === TASK_REQUIREMENT_ARTIFACT || artifact === REQUIREMENT_GRAPH_ARTIFACT || artifact === DIFF_NAME;
    return readTaskHostDocument({ workspace: task.summary.workspace, root: this.artifactRoot(task.summary.id),
      name: artifact, sources: this.annotationDocumentSources(task),
      readVirtual: virtual ? () => this.annotationArtifactContentAsync(task, artifact) : undefined });
  }

  private verifyReviewDiagrams(task: TaskState, items: Annotation[], receipts: WorkspaceReviewReceipt[]) {
    return verifyDiagramReceipts(items, receipts, artifact => this.readAgentDocument(task, artifact),
      undefined, join(this.options.dataDir, "diagram-cache"));
  }

  private async annotationArtifactContentAsync(
    task: TaskState,
    artifact: string,
  ): Promise<string | undefined> {
    if (artifact === TASK_REQUIREMENT_ARTIFACT) {
      return task.summary.requirement;
    }
    if (artifact === REQUIREMENT_GRAPH_ARTIFACT) {
      return this.requirementGraphAnnotationContent(task);
    }
    const root = this.artifactRoot(task.summary.id);
    return (await readArtifactAsync(root, artifact, this.annotationDocumentSources(task)))?.content;
  }

  private annotationDiffReads = new WeakMap<TaskState, Map<string, Promise<string | undefined>>>();

  private readAnnotationFileDiff(task: TaskState, file: string): Promise<string | undefined> {
    const root = this.artifactRoot(task.summary.id);
    if (!root) return Promise.resolve(undefined);
    const reads = this.annotationDiffReads.get(task) ?? new Map<string, Promise<string | undefined>>();
    this.annotationDiffReads.set(task, reads);
    const key = JSON.stringify([root, file]);
    const pending = reads.get(key);
    if (pending) return pending;
    const read = readArtifactFileDiffAsync(root, file)
      .then(diff => diff?.content)
      .finally(() => { reads.delete(key); });
    reads.set(key, read);
    return read;
  }

  private async annotationChecksAsync(task: TaskState, items: Annotation[]): Promise<AnchorCheck[]> {
    const groups = new Map<string, { artifact: string; file?: string; items: Annotation[] }>();
    for (const item of items) {
      const file = item.artifact === DIFF_NAME && item.file ? item.file : undefined;
      const key = JSON.stringify([item.artifact, file]);
      let group = groups.get(key);
      if (!group) {
        group = { artifact: item.artifact, file, items: [] };
        groups.set(key, group);
      }
      group.items.push(item);
    }
    const batches = [...groups.values()];
    const checks = new Map<string, AnchorCheck>();
    for (let offset = 0; offset < batches.length; offset += 4) {
      await Promise.all(batches.slice(offset, offset + 4).map(async group => {
        const content = group.file
          ? await this.readAnnotationFileDiff(task, group.file)
          : await this.annotationArtifactContentAsync(task, group.artifact);
        for (const check of reanchor(group.items, () => content)) checks.set(check.id, check);
      }));
    }
    return items.map(item => checks.get(item.id)!);
  }

  /** 图上批注的可重锚定文本。行号只是现有批注合同的辅助字段，真正稳定
   * 的定位是整体标识、模块 id 和依赖两端 id；模块改名不让意见失联，
   * 节点/边被删则如实显示靶子已经变化。 */
  private requirementGraphAnnotationContent(task: TaskState): string | undefined {
    const graph = task.summary.requirement_graph;
    if (!graph) return undefined;
    return [
      "模块拆分与依赖：整体方案",
      ...graph.repositories.map((item) =>
        `模块 ${item.id}：${item.scope?.name ?? item.name}`),
      ...graph.dependencies.map((edge) =>
        `依赖 ${edge.from} -> ${edge.to}`),
    ].join("\n");
  }

  /** 单号来自内核状态文件;拿不到就退回任务号——不为抬头编内容。 */
  private ticketOf(task: TaskState): string {
    try {
      const statePath = join(task.cwd ?? "", ".mae-flow.json");
      if (task.cwd && existsSync(statePath)) {
        const state = JSON.parse(readFileSync(statePath, "utf-8"));
        const ticket = assertSafeTicketSegment(String(state?.config?.["单号"] ?? task.summary.ticket ?? task.summary.id));
        if (ticket) return ticket;
      }
    } catch {
      // 读不到就用任务号,批注照样送得出去。
    }
    return task.summary.id;
  }

  /** 批注清单(草稿 + 已送出)+ 每条的锚点现状。
   *
   * 已送出的不下架:人得看得见"这条提过没有、它动了没有"。而"动了没有"
   * 我们只报事实不下结论——锚点原文还在原处,就是它还没碰这里;原文不见
   * 了,就是这处已经被改动。是不是**照你说的**改的,由你看了再说,系统
   * 不替你判断"已采纳"(那是推断,不是事实)。
   *
   * 锚点检查是旁路:读不到材料按"还在"放行,绝不因为它挡住人送意见。
   * 同步操作只取批注与锚点；页面需要的 AI 回复由异步读侧提供。
   */
  listAnnotations(id: string): {
    items: Annotation[];
    checks: AnchorCheck[];
  } {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    this.reconcileResolvedDecisionAnnotations(task);
    if (task.summary.delivery?.mr_url) importStoredExternalReviews(this.annotations(task), task.summary.workspace, task.summary.delivery.mr_url, task.summary.luban_account ?? "本地用户");
    const items = distinctReviewNotes(this.annotations(task).list()).filter(note => note.status !== "dropped");
    const checks = reanchor(items, (artifact) =>
      this.annotationArtifactContent(task, artifact));
    return { items, checks };
  }

  /** 面板要的全部事实。**闭环判定只在 feedbackPolicy 里做一次**:页面
   * 拿到的是结论(状态词、提示、按钮开关),不再自己按 sent_via 推一遍。
   * viewer 缺席=无认证部署的单用户语义,权限全开。 */
  async listAnnotationsAsync(id: string, viewer?: {
    username: string;
    can_override: boolean;
    can_route_others: boolean;
    person_name?: (username: string) => string;
  }): Promise<{
    items: Annotation[];
    mr_feedback: FeedbackRecord[];
    checks: AnchorCheck[];
    closures: AnnotationClosure[];
    submission: AnnotationSubmissionView;
    reply?: { texts: string[]; truncated: boolean };
  }> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    this.reconcileResolvedDecisionAnnotations(task);
    const scope = task.summary.delivery?.mr_url;
    const store = this.annotations(task);
    let feedback: FeedbackRecord[] = [];
    try {
      feedback = new FeedbackStore(join(task.summary.workspace, "feedback", "index.jsonl")).list();
    } catch (error) {
      // 任务详情会展示索引损坏；仍可查看和处理原批注。
      if (!(error instanceof FeedbackStoreCorruptionError)) throw error;
    }
    if (scope) importStoredExternalReviews(store, task.summary.workspace, scope, task.summary.luban_account ?? "本地用户", { feedback });
    const notes = distinctReviewNotes(store.list());
    const items = notes.filter(note => note.status !== "dropped");
    const mr_feedback = unmatchedMrFeedback(feedback, notes, scope);
    const reply = items.some(item => item.sent_at)
      ? this.readDisplayEvents(id).then(events => annotationReply(events, items.map(item => item.sent_at)))
        .catch(() => undefined) : Promise.resolve(undefined);
    const checks = await this.annotationChecksAsync(task, items);
    const closures = annotationClosures(
      items,
      this.annotationClosureFacts(task),
      {
        username: viewer?.username ?? "本地用户",
        can_override: viewer?.can_override ?? true,
        can_route_others: viewer?.can_route_others ?? true,
      },
      {
        // "被改动"只认一个判据:锚定的原文消失了。行号漂移不算——
        // 原文还在就说明这处还没动,只是别处改动把行挤走了。
        anchor_gone_ids: checks.filter((check) => check.state === "gone")
          .map((check) => check.id),
        ...(viewer?.person_name ? { person_name: viewer.person_name } : {}),
      },
    );
    const icodePeriods = listICodeChangePeriods(this.icodeMutationsInput(task));
    const enrichedItems = icodePeriods.length
      ? items.map((item) => {
          const fixing = matchAnnotationFixingTurn(item, icodePeriods);
          return fixing ? { ...item, fixing_turn: { ...fixing, id: nativeRoundId(fixing.id) } } : item;
        })
      : items;
    return { items: enrichedItems.map(annotationForDisplay), mr_feedback, checks, closures, submission: this.annotationSubmissionView(task), reply: await reply };
  }

  private taskReviewContract(task: TaskState, question: Record<string, unknown>, effects: StepChoiceEffect[]) {
    const loop = task.summary.delivery?.loop;
    const repairing = loop?.state === "repairing" && loop.review_source === "workspace";
    return reviewDecisionContract(question, effects, this.isRequirementAnalysis(task), repairing);
  }

  private reviewChoiceEffects(task: TaskState, question?: Record<string, unknown>, waiting?: WaitingRecord): StepChoiceEffect[] {
    return this.isTsTaskFlow(task) ? tsStageChoiceEffects(question ?? {})
      : stepChoiceEffects(this.options.host?.kernelRoot, this.reviewContractStep(task, waiting));
  }

  private waitingReviewContract(task: TaskState, waiting: WaitingRecord) {
    const effects = waiting.step.startsWith("cloud_") || waiting.step === HOST_PUSH_CONFIRM_STEP ? []
      : this.reviewChoiceEffects(task, waiting.question, waiting);
    return this.taskReviewContract(task, waiting.question, effects);
  }

  private annotationSubmissionView(task: TaskState): AnnotationSubmissionView {
    const waiting = task.summary.waiting;
    const push = waiting && [CLOUD_PUSH_CONFIRM_STEP, "host_push_confirm"].includes(waiting.step);
    const contract = waiting && this.waitingReviewContract(task, waiting);
    const reviewDecision = !!contract && !!annotationReviewAnswer(contract.question,
      push ? [] : contract.effects, !!push);
    return annotationSubmissionView({ status: task.summary.status,
      openMr: this.hasOpenMergeRequest(task),
      evidenceAwaiting: !!task.summary.delivery?.evidence_gap?.missing_dimensions.length,
      publishedStory: this.hasPublishedOverallStory(task), reviewDecision,
      requirementReview: waiting?.step === CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP });
  }

  /** 判定要用的任务侧事实。取现成字段,不猜。 */
  private annotationClosureFacts(task: TaskState): AnnotationClosureFacts {
    const loop = task.summary.delivery?.loop;
    const ready = workspaceReviewReady({
      task_status: task.summary.status,
      waiting_step: task.summary.waiting?.step,
      review_source: loop?.review_source,
      recheck_required: loop?.workspace_review_recheck_required,
    });
    return {
      task_status: task.summary.status,
      task_owner: task.summary.luban_account ?? "本地用户",
      owner_controlled: true,
      review_ready: ready,
      review_annotation_ids: ready
        ? loop?.workspace_review_annotation_ids ?? [] : [],
      archival: task.summary.status === "completed",
    };
  }

  /** 发过的插话 + 送达与否。
   *
   * "我发了然后就没了,咋知道它消费了没"——发出去没有回执,等于让人对着
   * 空气说话。送达是可观测的:pi 把消息移出 steering 队列的那一刻,就是
   * 它进入模型上下文的那一刻。这里只报这个事实,不替人判断"它照做了没"
   * ——那要看它后面干了什么,判断权是人的。
   *
   * said:捎话之后模型说的话。用户 2026-08-22 原话:"有时我是问了个问题,
   * 有时我是下达了个指令,我看不到 agent 的回复"——只报"已读取"而不给
   * 下文,提问就永远没有答案,那这个框一半是废的。
   *
   * 口径仍是事实而非推断:**这些是你说完之后它说的话,不是"对你的回复"**。
   * 我们没法证明哪句是答你的(steer 在回合间隙送达,模型可能先把手头
   * 那段话说完),所以只按时间切片给到下一条插话为止,标签也这么写。 */
  listInterrupts(id: string, preparedEvents?: SemanticEvent[]): Array<{
    /** 人写的附言原文;引用的知识正文不在这里,只给名字。 */
    text: string; at: string; delivered: boolean;
    /** 不走 steer 的两条路:随下一次决定送达 / 任务启动时并入使命。 */
    deferred?: "decision" | "mission";
    /** @ 引用的知识名(发送时固定的版本号一起给)。 */
    references?: string[];
    said: Array<{ text: string; at: string }>;
  }> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const pending = new Set([
      ...(task.driver?.pendingSteers() ?? []),
      ...(task.pendingMainSteers ?? []),
    ]);
    // 延后送达的判据同样是事实:随决定送达的,决定提交时清 pendingDecision
    // Knowledge 就是送达;排队期的,任务离开排队(且没被取消)、并且不再
    // 压在 pendingMainSteers 里,才是随首条 prompt 进了模型。
    const awaitingDecision = new Set(task.pendingDecisionKnowledge ?? []);
    const missionDelivered = !["queued", "canceled"]
      .includes(task.summary.status);
    try {
      const rows: Array<{
        text: string; at: string; delivered: boolean;
        deferred?: "decision" | "mission";
        references?: string[];
        said: Array<{ text: string; at: string }>;
      }> = [];
      const deliveredIds = new Set<string>();
      for (const event of preparedEvents ?? readActivityEvents(this.eventLogPath(id))) {
        if (event.kind === "user_message"
            && event.payload?.via === "interrupt") {
          // 送达判定必须拿送达用的整段正文去比队列;展示另给。
          const text = String(event.payload?.text ?? "");
          const entry = event.payload?.intervention_id;
          if (typeof entry === "string" && deliveredIds.has(entry)) continue;
          if (typeof entry === "string") deliveredIds.add(entry);
          const display = typeof event.payload?.display === "string"
            ? event.payload.display : text;
          const references = Array.isArray(event.payload?.references)
            ? (event.payload.references as unknown[]).map(String) : undefined;
          const deferred = event.payload?.deferred === "decision"
            || event.payload?.deferred === "mission"
            ? event.payload.deferred as "decision" | "mission" : undefined;
          rows.push({
            text: display, at: String(event.ts ?? ""),
            delivered: deferred === "decision" ? !awaitingDecision.has(text)
              : deferred === "mission"
                ? missionDelivered && !pending.has(text)
              : typeof entry === "string" || !pending.has(text),
            ...(deferred ? { deferred } : {}),
            ...(references?.length ? { references } : {}),
            said: [],
          });
          continue;
        }
        if (event.kind !== "assistant_message" || !rows.length) continue;
        const said = String(event.payload?.text ?? "").trim();
        if (said && rows[rows.length - 1].said.length < 4) {
          rows[rows.length - 1].said.push({
            text: said, at: String(event.ts ?? ""),
          });
        }
      }
      return [...rows, ...pendingInterruptRowsFromQueue(task, deliveredIds)];
    } catch {
      return pendingInterruptRowsFromQueue(task);      // 读不动就当没有:旁路绝不挡住页面
    }
  }

  addAnnotation(id: string, input: AnnotationInput): Annotation {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (task.summary.status === "canceled") {
      throw new TaskControlError("任务已由用户停止，不能再新增批注");
    }
    const route = input.route ?? "agent";
    const needsOwner = route !== "agent" && route !== "memory";
    const assignee = needsOwner ? task.summary.luban_account ?? "本地用户" : undefined;

    const pipelineSource = input.artifact === PIPELINE_EVIDENCE_GAP_ARTIFACT ? input.pipeline_source : undefined;
    const record = this.annotations(task).add({ ...input, route, assignee, pipeline_source: pipelineSource });
    // 记录经验关联文件的后续意见，供复盘核对；不能据此判定经验有害。
    if (route === "agent" && record.kind === "code" && record.file) {
      this.noteMemoryRework(task, record.file);
    }
    if (route === "memory") {
      // 圈选即闭环:人主动说"记下来",不经 Agent、不进决定卡。写不进语料
      // 就不留半截批注——人以为记了其实没记,比当场报错糟得多。
      try {
        this.recordMemory(task, this.memoryFromAnnotation(task, record, "user_note"));
      } catch (error) {
        this.annotations(task).drop(record.id, record.author);
        throw error instanceof MemoryError
          ? new TaskControlError(error.message) : error;
      }
    }
    return record;
  }

  /** 记忆来源之一:批注。人圈的(user_note)结论就是那句话;闭环的
   * (annotation)意见是问题、Agent 回执是结论。位置从锚点来:代码是
   * 文件+行,过程文档是文档名,需求原文是任务级。 */
  private memoryFromAnnotation(
    task: TaskState,
    item: Annotation,
    source: "annotation" | "user_note",
  ): MemoryInput {
    const code = item.kind === "code";
    const where = item.artifact === TASK_REQUIREMENT_ARTIFACT ? "需求原文"
      : item.file || item.artifact;
    const trigger = code
      ? `改 ${item.file}${item.line ? ` 第 ${item.line} 行附近` : ""}时`
      : `${where}里「${(item.quote ?? item.anchor).replace(/\s+/g, " ").slice(0, 40)}」这一段`;
    const phase = task.summary.progress?.current_phase;
    return {
      source,
      judged_by: "human",
      scope: source === "user_note" ? "general" : "local",
      repo: repoSlug(task.summary.repo_url ?? task.summary.repositories?.[0]),
      paths: code && item.file ? [item.file] : [],
      ...(code && item.line ? { line: item.line } : {}),
      ...(phase ? { phase } : {}),
      task: task.summary.id,
      evidence: `annotation:${item.id}`,
      author: item.author,
      trigger,
      // 划选了一块就记整块:记忆的价值一半在语境里。
      quote: item.quote ?? item.anchor,
      ...(source === "annotation"
        ? { problem: item.note, conclusion: item.response?.summary || item.note }
        // 没写一句话就把原文本身当结论:记的是"这段话",不是对它的评价。
        : { conclusion: item.note || item.quote || item.anchor }),
    };
  }

  private taskMemoryContext(task: TaskState, mode: MemoryContextMode = "per-request"): (messages: any[]) => Promise<any[]> {
    const onChange = mode === "on-change";
    return createMemoryContext({
      mode,
      budgetMs: (this.memorySidecar?.searchBudgetMs ?? DEFAULT_MEMORY_BUDGETS.searchMs) + 500,
      canSearch: () => Boolean(this.memorySidecar?.available) && !this.shuttingDown,
      context: () => {
        if (!onChange) return memoryContextQuery(task);
        const context = memoryContextQuery({ summary: task.summary, mission: task.mission });
        const step = this.memorySidecar ? this.taskProgress(task)?.step_id : undefined;
        return step ? `当前步骤 ${step}\n${context}` : context;
      },
      search: async query => {
        // 侧车在服务启动时预热；模型前台不等待最长 60 秒的冷启动。
        const sidecar = this.memorySidecar;
        if (!sidecar?.available || this.shuttingDown) return undefined;
        const candidates = this.memoryCandidates(task);
        const eligible = new Set(candidates.map(row => row.id));
        if (onChange) {
          if (!candidates.length) return [];
          const root = this.memories().root;
          const sources = candidates.map(row => ({ id: row.id, path: join(root, row.file) }));
          const hits = await this.searchMemorySources(sidecar, { query, limit: 8, repo: this.memoryRepo(task), sources });
          return hits?.filter(hit => eligible.has(hit.id)).map(hit => hit.id);
        }
        return (await this.memorySearch(task, { query, limit: 8 }))?.filter(hit => eligible.has(hit.id)).map(hit => hit.id);
      },
      resolve: ids => {
        const rows = new Map(this.memories().list().map(row => [row.id, row]));
        const repo = this.memoryRepo(task), modules = this.memoryModules(task), version = task.summary.product_version;
        return ids.flatMap(id => {
          const row = rows.get(id);
          if (!row || !memoryAccessible(row, repo, modules, version)) return [];
          if (onChange && (row.scope === "one_off" || (row.task === task.summary.id && row.scope !== "platform")
              || (row.scope === "local" && task.cwd && row.paths[0] && !existsSync(join(task.cwd, row.paths[0]))))) return [];
          const who = row.judged_by === "human" ? "人确认" : row.judged_by === "agent" ? "Agent 记录" : "流水线";
          return [{ id, revision: String(row.revision ?? 1),
            text: `[${row.scope === "platform" ? "平台通用" : "本仓"} · ${who} · ${row.at.slice(0, 10)}] ${row.trigger}: ${row.conclusion}${row.product_versions?.length ? `（适用版本：${row.product_versions.join("、")}）` : ""}`,
          }];
        });
      },
      onUse: event => this.logMemoryUsage(task, { moment: "context", ...event }),
    });
  }

  private memoryRepo(task: TaskState): string {
    return repoSlug(task.summary.repo_url ?? task.summary.repositories?.[0]);
  }

  private taskKnowledgeContext(task: TaskState): KnowledgeContext {
    const module = task.summary.business_module
      ?? this.tasks.get(task.summary.parent_task_id ?? "")?.summary.business_module;
    return { repo: this.memoryRepo(task),
      repositories: [...new Set([...(task.summary.repositories ?? []), ...(task.summary.repo_url ? [task.summary.repo_url] : [])])],
      moduleIds: module ? [module.id] : (task.summary.business_modules ?? []).map(item => item.id),
      productVersion: task.summary.product_version };
  }

  private memoryModules(task: TaskState): string[] {
    return resolveKnowledgeModules(this.options.dataDir, this.taskKnowledgeContext(task)).modules.map(module => module.id);
  }

  async sampleComponentKnowledge(id: string) {
    const task = this.tasks.get(id);
    if (!task?.cwd) throw new Error("请选择已准备好代码工作区的需求任务");
    const consumer = this.componentKnowledge(task);
    if (!consumer) throw new Error("该任务没有组件知识消费上下文");
    return consumer.check({ trigger: "sample" });
  }

  private componentKnowledge(task: TaskState) {
    if (!task.cwd || this.isRequirementAnalysis(task)) return undefined;
    return new ComponentKnowledgeConsumption({ dataDir: this.options.dataDir, cwd: task.cwd,
      plan: () => this.componentPlan(task),
      context: () => {
        const module = task.summary.business_module ?? this.tasks.get(task.summary.parent_task_id ?? "")?.summary.business_module;
        return { repo: this.memoryRepo(task), repositories: [...new Set([...(task.summary.repositories ?? []), ...(task.summary.repo_url ? [task.summary.repo_url] : [])])],
          moduleIds: module ? [module.id] : (task.summary.business_modules ?? []).map(m => m.id), productVersion: task.summary.product_version };
      },
      languages: () => [...new Set((task.summary.repository_profiles ?? []).flatMap(p => p.technologies)
        .map(l => ({ "c++": "cpp", cxx: "cpp" }[l.toLowerCase()] ?? l.toLowerCase())))],
      baseline: () => {
        if (task.summary.delivery?.target_branch || task.summary.baseline) return task.summary.delivery?.target_branch ?? task.summary.baseline!;
        try { return String(JSON.parse(readFileSync(join(task.cwd!, ".mae-flow.json"), "utf8"))?.config?.["基线分支"] ?? ""); } catch { return ""; }
      },
      onReport: report => {
        if (report.trigger === "sample") return;
        task.summary.delivery = { ...task.summary.delivery, component_knowledge: report }; this.persist(task);
        this.logMemoryUsage(task, { moment: "component_check", status: report.status === "incomplete" ? "unavailable" : "ready",
          ids: [...new Set(report.findings.map(f => f.document_id))],
          assets: [...new Map(report.findings.map(f => [JSON.stringify([f.document_id, f.document_revision, f.document_line]), { id: f.document_id, revision: f.document_revision, start_line: f.document_line }])).values()],
          check: { trigger: report.trigger, head: report.head, findings: report.findings.length,
            hints: report.findings.filter(f => f.level === "warning" && !f.exempt_reason).length, rules_digest: report.rules_digest } }); },
    });
  }

  private componentAnalysisContext(task: TaskState) {
    const directory = this.getKnowledgeSearch().componentContext(this.taskKnowledgeContext(task));
    this.logMemoryUsage(task, { moment: "context", phase: "component_analysis",
      ids: directory.hits.map(hit => hit.id), assets: directory.hits,
      status: directory.warnings.length ? "unavailable" : directory.hits.length ? "ready" : "empty" });
    return directory;
  }

  /** 平台与本仓有效记忆；仅仓库记忆检查路径是否仍存在。 */
  private memoryCandidates(task: TaskState): MemoryRecord[] {
    const repo = this.memoryRepo(task);
    const modules = this.memoryModules(task);
    const store = this.memories();
    const stats = store.ledger.stats();
    // 失锚只在真现场(有 .git)里记台账:假 cwd 会把好记忆记成失锚,半年后误沉底。
    const realCheckout = !!task.cwd && existsSync(join(task.cwd, ".git"));
    const rows = store.list().filter((row) => {
      if (!memoryAccessible(row, repo, modules, task.summary.product_version)
          || row.scope === "one_off" || (row.task === task.summary.id && row.scope !== "platform")) return false;
      if (row.scope === "local" && task.cwd && row.paths[0] && !existsSync(join(task.cwd, row.paths[0]))) {
        if (realCheckout && !stats.get(row.id)?.unanchored_since) {
          store.ledger.append({ kind: "unanchored", id: row.id,
            task: task.summary.id, note: row.paths[0] });
        }
        return false;
      }
      return true;
    });
    return this.rankMemories(rows, stats);
  }

  /** §5 排序:权重高的在前,同权重新的在前。 */
  private rankMemories(rows: MemoryRecord[], stats: Map<string, MemoryStats>): MemoryRecord[] {
    const now = Date.now();
    return [...rows].sort((a, b) =>
      memoryWeight(b, stats.get(b.id) ?? EMPTY_STATS, now)
        - memoryWeight(a, stats.get(a.id) ?? EMPTY_STATS, now)
      || b.at.localeCompare(a.at));
  }

  private async memorySearch(
    task: TaskState,
    input: { query: string; pathPrefix?: string; limit?: number },
  ): Promise<MemorySearchHit[] | undefined> {
    if (!this.memorySidecar) return undefined;
    const store = this.memories(), repo = this.memoryRepo(task);
    const sources = store.list().filter(row => memoryAccessible(row, repo, this.memoryModules(task), task.summary.product_version)
      && (!input.pathPrefix || row.scope === "platform" || row.paths.some(path => path.startsWith(input.pathPrefix!))))
      .map(row => ({ id: row.id, path: join(store.root, row.file) }));
    const hits = await this.searchMemorySources(this.memorySidecar, { ...input, repo, sources });
    if (!hits) return undefined;
    return resolveMemoryHits(hits, id => this.memories().find(id), this.memoryRepo(task), this.memoryModules(task), task.summary.product_version);
  }

  private searchMemorySources(sidecar: MemorySidecar, input: Parameters<MemorySidecar["search"]>[0]) {
    if (input.sources?.some(source => sidecar.indexedKey?.(source.path) === "")) {
      this.prepareKnowledgeIndex();
    }
    return sidecar.search(input);
  }

  /** 拆分提议工具:只有单仓直接开发的主任务才挂;分析单、子任务不挂。 */
  private splitTools(task: TaskState): unknown[] {
    const summary = task.summary;
    if (summary.parent_task_id || this.isRequirementAnalysis(task) || isMainTaskDelivery(summary)
        || (summary.repositories?.length ?? 0) !== 1) return [];
    return [createSplitProposalTool((input, callId) => this.proposeSplit(task, input, callId))];
  }

  /** Agent 在开发中提议拆分(docs/delivery-unit-split-design.md 2026-09-03
   * 勘误):拆不拆是分析的产物,不是下单时的开关;但人有最后一票——受理
   * 即举决定卡,会话停在这里等责任人拍板(同 AskUserQuestion 的挂起点)。
   * 选拆:decide 里转身成分析单,本会话被掐掉;选不拆:原地继续,以后
   * 不再受理。拒绝用一句人话回给模型,不抛错。 */
  private async proposeSplit(
    task: TaskState,
    input: SplitProposalInput,
    callId: string,
  ): Promise<string> {
    const summary = task.summary;
    if (isMainTaskDelivery(summary)) return "方案已确认由本任务完整交付，按已确认范围继续开发，不再提议拆分。";
    if (summary.parent_task_id) {
      return "本单是拆分后的交付单元子任务,不能再拆;按任务书范围继续。";
    }
    if (this.isRequirementAnalysis(task)) {
      return "本单已经是分析拆分单,按分析流程走到确认即可。";
    }
    if ((summary.repositories?.length ?? 0) !== 1) {
      return "只有单仓直接开发任务可以转为拆分分析。";
    }
    if (summary.delivery?.sha || summary.delivery?.mr_url) {
      return "本单已有推送或 MR,不能再转为拆分;按现状继续交付。";
    }
    if (summary.split_escalation?.decision === "declined") {
      return "责任人已否决拆分:按一个任务干完,不要再提议。";
    }
    if (summary.split_escalation) {
      return "拆分提议已在卡上等责任人拍板;请停止调用工具,结束本轮发言。";
    }
    if (summary.status !== "running") {
      return `本单当前状态是 ${summary.status},不能转为拆分。`;
    }
    const reason = input.reason.trim();
    if (!reason) return "reason 不能为空:写清拆分依据、功能边界及交付关系。";
    const driver = task.driver;
    if (!driver) return "当前没有可挂起的会话,稍后再试。";
    const units = (input.suggested_units ?? [])
      .map((unit) => unit.trim()).filter(Boolean).slice(0, 20);
    summary.split_escalation = {
      at: new Date().toISOString(),
      reason: reason.slice(0, 2000),
      ...(units.length ? { suggested_units: units } : {}),
      ...(summary.progress?.current_phase
        ? { phase: summary.progress.current_phase } : {}),
      decision: "pending",
    };
    this.persist(task);
    const record = task.humanGate.createWaiting({
      taskId: summary.id,
      step: CLOUD_SPLIT_PROPOSAL_STEP,
      callId,
      questionInput: { questions: [{
        question: "Agent 建议把本单拆成多个交付单元。先分析再拆分,还是不拆、一个任务干完?",
        options: [SPLIT_PROPOSAL_ACCEPT, SPLIT_PROPOSAL_DECLINE],
        recommended: SPLIT_PROPOSAL_ACCEPT,
      }] },
      context: [
        `**Agent 读完仓后，结合需求和模块边界提议拆分。**`,
        `理由:${reason}`,
        ...(units.length ? ["建议的切法:", ...units.map((unit, index) => `${index + 1}. ${unit}`)] : []),
        "",
        `选「${SPLIT_PROPOSAL_ACCEPT}」:当前编码会话终止,以只读分析现场重新启动,`
        + "Agent 核实交付边界和实际依赖后提交方案。主责任人确认时可分配单元、填写单号；同仓并行单元需使用不同 AR。",
        `选「${SPLIT_PROPOSAL_DECLINE}」:Agent 原地继续,按一个任务做完,不再提议。`,
      ].join("\n"),
    });
    // 会话挂起点:决定到达前 pi 停在这里。选拆时 decide 会掐掉本会话,
    // 这个 Promise 由 abort 解开;选不拆时拿到决定原文,给模型一句明确的话。
    const text = await driver.awaitHostDecision(record);
    if (task.summary.split_escalation?.decision === "declined") {
      return `责任人决定:${SPLIT_PROPOSAL_DECLINE}。继续当前流程,把本单当一个任务做完,不要再提议拆分。`;
    }
    return text;
  }

  /** 拆分卡拍板后的宿主动作:拆→转身;不拆→记下否决,会话原地继续。
   * decide 与重启后回放已决待办都走这里。 */
  private async applySplitProposalDecision(
    task: TaskState,
    resolved: WaitingRecord,
  ): Promise<void> {
    const escalation = task.summary.split_escalation;
    const submitted = [...Object.values(resolved.answers ?? {}), resolved.decision];
    const accepted = submitted.includes(SPLIT_PROPOSAL_ACCEPT);
    if (!escalation) return;
    escalation.decision = accepted ? "split" : "declined";
    escalation.decided_by = resolved.decided_by;
    escalation.decided_at = new Date().toISOString();
    task.summary.waiting = undefined;
    if (accepted) {
      task.summary.requirement_analysis_requested = true;
      // 单仓下单时是一个节点的退化图(stage confirmed),退回分析态;节点
      // 保留:责任人默认沿用,单号在确认卡上逐单元定。
      task.summary.requirement_graph = {
        stage: "analysis",
        sync_required: true,
        repositories: (task.summary.requirement_graph?.repositories ?? []).map((node) => ({
          ...node, task_id: undefined, task_status: undefined,
        })),
        dependencies: [],
      };
      this.persist(task);
      await this.restartAsSplitAnalysis(task);
      return;
    }
    if (task.driver) {
      task.summary.status = "running";
      task.summary.detail = "责任人决定不拆,按一个任务继续";
      this.persist(task);
      this.bypass(task, "拆分否决续跑",
        this.settle(task, task.driver.resumeWithDecision(resolved)));
      return;
    }
    // 重启后回放:旧会话已死,决定只剩"不拆"这个事实;重建会话时那次
    // propose_split 调用按 interrupted 登记,模型再提会被"已否决"挡住。
    task.summary.status = "queued";
    task.summary.detail = "责任人决定不拆,等待重建会话续跑";
    task.resume = true;
    this.persist(task);
    if (!this.queue.includes(task.summary.id)) this.queue.push(task.summary.id);
    this.bypass(undefined, "任务泵", this.pump());
  }

  /** 拆分转身:掐掉编码会话与容器,清空现场指针,按分析单重新排队。
   * 清理的纪律同 finishPause:资源没确认释放就如实 failed,不静默续跑。 */
  private async restartAsSplitAnalysis(task: TaskState): Promise<void> {
    if (task.summary.split_escalation?.decision !== "split") return;
    if (!["running", "waiting_for_human"].includes(task.summary.status)) return;
    task.controlEpoch += 1;
    const epoch = task.controlEpoch;
    const driver = task.driver;
    const container = task.container;
    task.summary.detail = "已确认模块拆分，正在转为全局分析";
    this.persist(task);
    const cleanup = await Promise.allSettled([
      driver?.abort() ?? Promise.resolve(),
      container?.stop() ?? Promise.resolve(),
    ]);
    if (cleanup[0].status === "fulfilled" && task.driver === driver) {
      task.driver = undefined;
      driver?.dispose();
    }
    if (cleanup[1].status === "fulfilled" && task.container === container) {
      task.container = undefined;
    }
    // await 之后状态可能已被 cancel 换走;TS 把开头的 running 判断记到了
    // 这里,得显式放宽。
    const statusNow = task.summary.status as TaskStatus;
    if (task.controlEpoch !== epoch || statusNow === "canceled") return;
    const failures = cleanup.flatMap((result, index) =>
      result.status === "rejected"
        ? [`${index === 0 ? "会话中止" : "容器回收"}: ${String(result.reason)}`]
        : []);
    if (failures.length) {
      task.summary.status = "failed";
      task.summary.detail = "转为拆分分析失败,执行资源未能确认释放:"
        + failures.join(";") + "。可取消后重新下单";
      this.persist(task);
      this.notifyOutcome(task);
      return;
    }
    // 旧编码现场作废:分析单会在 workspace/repositories 下重新只读克隆。
    task.cwd = undefined;
    task.mission = undefined;
    task.progressCache = undefined;
    task.resume = false;
    task.summary.progress = undefined;
    task.summary.status = "queued";
    task.summary.detail = `已确认模块拆分，已转为全局分析:${
      task.summary.split_escalation.reason.replace(/\s+/g, " ").slice(0, 80)}`;
    this.persist(task);
    this.queue.push(task.summary.id);
    this.bypass(undefined, "任务泵", this.pump());
  }

  private domainKnowledgeExtraction?: DomainKnowledgeExtraction;
  knowledgeRecordWarnings(): string[] { return dataIntegrityNotices(this.options.dataDir, "skill-submissions", "knowledge-extract"); }
  getDomainKnowledgeExtraction(): DomainKnowledgeExtraction {
    return this.domainKnowledgeExtraction ??= createDomainKnowledgeExtraction({
      capacity: this.knowledgeTaskCapacity,
      dataDir: this.options.dataDir, platformUrl: () => this.effectivePlatformUrl(),
      credential: operator => this.options.gitCredential?.(operator), onIndexed: () => this.prepareKnowledgeIndex(),
      model: () => { const active = this.activeModelChoice(); return active ? { ...active, json: this.resolvedModels().json } : undefined; },
      source: (repository, operator, signal, baselineRevisions) => this.componentResearchSource({ ...repository, languages: ["agnostic"], description: "业务知识研究", enabled: true }, operator, signal, baselineRevisions),
    });
  }
  private componentResearch?: ComponentResearch;
  getComponentResearch(): ComponentResearch {
    return this.componentResearch ??= createComponentKnowledgeExtraction({
      capacity: this.knowledgeTaskCapacity,
      dataDir: this.options.dataDir, onIndexed: () => this.prepareKnowledgeIndex(),
      model: () => { const active = this.activeModelChoice(); return active ? { ...active, json: this.resolvedModels().json } : undefined; },
      source: (component, operator, signal, baselineRevisions) => this.componentResearchSource(component, operator, signal, baselineRevisions),
      archiveFor: (id, summaryOnly) => this.getDomainKnowledgeExtraction().componentArchive(id, summaryOnly),
    });
  }
  private componentSourceLocks = new Map<string, Promise<unknown>>();
  private async componentResearchSource(component: ComponentRepository, operator: string, signal?: AbortSignal, baselineRevisions: string[] = []) {
    const identity = this.options.gitCredential?.(operator) ?? this.options.platformGitCredential?.();
    const key = createHash("sha256").update(JSON.stringify([operator, identity, component.repository, component.branch])).digest("hex");
    const root = join(this.options.dataDir, "component-source-cache", key);
    const previous = this.componentSourceLocks.get(key) ?? Promise.resolve();
    const work = previous.catch(() => undefined).then(async () => {
      const sandbox = this.prepareHostGitSandbox(identity);
      try {
        return await syncKnowledgeSource(root, component.repository, component.branch, sandbox, signal, baselineRevisions);
      } finally { this.cleanupHostGitCredential(sandbox); }
    });
    this.componentSourceLocks.set(key, work);
    try { return await work; } finally { if (this.componentSourceLocks.get(key) === work) this.componentSourceLocks.delete(key); }
  }

  private knowledgeSearch?: KnowledgeSearch;

  refreshKnowledgeIndexSetting(): void {
    const enabled = this.options.settings?.runtime().knowledge_index_enabled !== 0;
    if (!enabled) {
      clearTimeout(this.knowledgePrepareTimer);
      this.knowledgeSearch?.stop();
      this.knowledgeSearch = undefined;
      this.memorySidecar?.stop();
      this.memorySidecar = undefined;
      return;
    }
    const memory = this.options.memory;
    if (this.shuttingDown || !memory || this.memorySidecar) return;
    const sidecar = new MemorySidecar({
      ...memory, corpusDir: join(this.options.dataDir, "corpus"), log: this.options.log,
    });
    this.knowledgeSearch?.stop();
    this.knowledgeSearch = undefined;
    this.memorySidecar = sidecar;
    void sidecar.start().then(() => {
      if (this.memorySidecar === sidecar) this.prepareKnowledgeIndex();
    });
  }

  getKnowledgeSearch(): KnowledgeSearch {
    return this.knowledgeSearch ??= new KnowledgeSearch(this.options.dataDir, this.memorySidecar,
      knowledgeIndexHasForegroundRequests);
  }

  private knowledgeAnswers?: KnowledgeAnswers;
  getKnowledgeAnswers(): KnowledgeAnswers {
    if (this.shuttingDown) throw new KnowledgeAnswerError(503, "问答服务正在停止，请稍后重试");
    return this.knowledgeAnswers ??= new KnowledgeAnswers(this.options.dataDir, createKnowledgeAnswerRunner({
      dataDir: this.options.dataDir,
      // 知识问答在 ADR-0068 覆盖清单内,choice 三件套必须同源:pi 严格按
      // provider/model 键查现场 json,平台键配个人现场 json 会当场
      // 「找不到所选模型」(Beta 期旧伤,双轴评审修);未命中沿用平台
      // 口径 activeModelChoice。
      model: owner => {
        const resolved = this.resolvedModels(owner);
        const active = personalLaneChoice(resolved)
          ?? this.activeModelChoice();
        return active ? { ...active, json: resolved.json } : undefined;
      },
      search: () => this.getKnowledgeSearch(),
    }));
  }

  private knowledgePrepareTimer?: ReturnType<typeof setTimeout>;
  private knowledgeRepositoryTimer?: ReturnType<typeof setTimeout>;
  private knowledgePublicationCheckedAt = 0;
  private knowledgeRepositorySyncs = new Map<string, { abort: AbortController; work: Promise<unknown> }>();
  private knowledgeRepositoryCompletedAt = new Map<string, number>();

  /** 同步在后台进行；目录阅读与长程萃取不等待 Git 网络请求。 */
  startModuleKnowledgeSync(moduleId: string, operator: string): void {
    if (this.shuttingDown) throw new TaskControlError("服务正在停止，请稍后重试知识同步");
    const module = readBusinessModule(this.options.dataDir, moduleId);
    if (!resolveModuleKnowledgeLocation(this.options.dataDir, module.id)) throw new TaskControlError("请先由管理员配置平台领域知识仓库，并设置本模块的领域知识目录");
    if (this.knowledgeRepositorySyncs.has(module.id)) return;
    const previousContent = readModuleKnowledgeContentRevision(this.options.dataDir, module.id);
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(new Error("本次知识同步超时，保留上次成功版本，可重试")), 200_000);
    timeout.unref?.();
    const work = syncModuleKnowledge(this.options.dataDir, module.id, operator, {
      signal: abort.signal,
      credential: this.options.platformGitCredential?.() ?? this.options.gitCredential?.(operator),
    }).then(() => {
      if (readModuleKnowledgeContentRevision(this.options.dataDir, module.id) !== previousContent) this.prepareKnowledgeIndex();
    }).catch(error => {
      this.options.log?.(`模块 ${module.name} 知识同步失败：${String(error)}`);
    }).finally(() => {
      clearTimeout(timeout);
      this.knowledgeRepositoryCompletedAt.set(module.id, Date.now());
      this.knowledgeRepositorySyncs.delete(module.id);
      this.refreshKnowledgeRepositories();
    });
    this.knowledgeRepositorySyncs.set(module.id, { abort, work });
  }

  private refreshKnowledgeRepositories(): void {
    if (this.shuttingDown) return;
    if (Date.now() - this.knowledgePublicationCheckedAt >= 60_000) {
      this.knowledgePublicationCheckedAt = Date.now();
      void this.domainKnowledgeExtraction?.refreshPublicationStatus().catch(error => this.options.log?.(`知识 MR 状态刷新失败：${String(error)}`));
      void this.knowledgeSearch?.recoverIndex().catch(error => this.options.log?.(`知识补索引未完成：${String(error)}`));
    }
    if (this.knowledgeRepositorySyncs.size >= 2) return;
    try {
      const now = Date.now();
      const candidates = listBusinessModules(this.options.dataDir).modules.flatMap(module => {
        if (module.status !== "active" || this.knowledgeRepositorySyncs.has(module.id)
          || now - (this.knowledgeRepositoryCompletedAt.get(module.id) ?? 0) < 60_000) return [];
        try {
          if (!resolveModuleKnowledgeLocation(this.options.dataDir, module.id)) return [];
          const attemptedAt = Date.parse(readModuleKnowledgeSync(this.options.dataDir, module.id)?.attempted_at ?? "") || 0;
          return now - attemptedAt < 60_000 ? [] : [{ module, attemptedAt }];
        } catch (error) {
          this.options.log?.(`模块 ${module.name} 知识同步调度失败：${String(error)}`);
          return [];
        }
      }).sort((a, b) => a.attemptedAt - b.attemptedAt || a.module.id.localeCompare(b.module.id));
      // 先处理等待最久的模块；慢同步完成后也须冷却，不能反复占满两个后台名额。
      for (const { module } of candidates) {
        if (this.knowledgeRepositorySyncs.size >= 2) break;
        try {
          this.startModuleKnowledgeSync(module.id, module.updated_by);
        } catch (error) { this.options.log?.(`模块 ${module.name} 知识同步调度失败：${String(error)}`); }
      }
    } catch (error) { this.options.log?.(`知识仓同步调度失败：${String(error)}`); }
  }

  prepareKnowledgeIndex(): void {
    if (!this.memorySidecar || this.shuttingDown) return;
    clearTimeout(this.knowledgePrepareTimer);
    this.knowledgePrepareTimer = setTimeout(() => {
      const search = this.getKnowledgeSearch();
      void search.prepare().catch(error => this.options.log?.(`知识预索引失败：${String(error)}`));
    }, 250);
    this.knowledgePrepareTimer.unref?.();
  }

  private memoryTools(task: TaskState): unknown[] | undefined {
    const memoryTools = createMemoryTools({
      repo: this.memoryRepo(task),
      search: (input) => this.memorySearch(task, input),
      expand: async (id) => {
        const row = this.memories().find(id);
        return row && memoryAccessible(row, this.memoryRepo(task), this.memoryModules(task), task.summary.product_version) ? this.memories().read(id) : undefined;
      },
      write: (input, callId) => this.recordMemory(task, { ...input,
        source: "agent_note", judged_by: "agent", repo: this.memoryRepo(task),
        task: task.summary.id, evidence: `agent:${callId}`, author: "Agent" }),
      onUse: (event) => this.logMemoryUsage(task, event),
    });
    // Persisted sessions may still contain calls to the old tool names. Keep
    // aliases there, without advertising them as a second search workflow.
    const legacy = task.resume ? memoryTools.filter(tool => tool.name !== "corpus_write")
      .map(tool => ({ ...tool, promptSnippet: undefined, promptGuidelines: [],
        description: `历史会话兼容入口；新的检索和展开请使用 knowledge。${tool.description}` })) : [];
    return [...legacy, ...memoryTools.filter(tool => tool.name === "corpus_write"), createKnowledgeTool({
      service: () => this.getKnowledgeSearch(),
      context: () => this.taskKnowledgeContext(task),
      onUse: event => this.logMemoryUsage(task, event),
      plan: () => this.componentPlan(task),
      research: () => this.getComponentResearch(),
      researchOperator: () => task.summary.luban_account ?? "本地部署",
    })];
  }

  private logMemoryUsage(task: TaskState, event: MemoryUsageEvent): void {
    recordMemoryUsage({ workspace: task.summary.workspace, taskId: task.summary.id,
      store: () => this.memories(), log: this.options.log }, event);
  }

  private componentPlan(task: TaskState) {
    return new ComponentPlan({ workspace: task.summary.workspace, cwd: () => task.cwd,
      baseline: () => task.summary.delivery?.target_branch ?? task.summary.baseline ?? "",
      search: () => this.getKnowledgeSearch(), context: () => ({ repo: this.memoryRepo(task),
        repositories: [...new Set([...(task.summary.repositories ?? []), ...(task.summary.repo_url ? [task.summary.repo_url] : [])])],
        moduleIds: (() => { const module = task.summary.business_module ?? this.tasks.get(task.summary.parent_task_id ?? "")?.summary.business_module;
          return module ? [module.id] : (task.summary.business_modules ?? []).map(item => item.id); })(), productVersion: task.summary.product_version }),
      usage: () => readMemoryUsage(task.summary.workspace) });
  }

  listTaskMemoryUsage(id: string): Array<Record<string, unknown>> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    return readMemoryUsage(task.summary.workspace);
  }

  private recordMemory(task: TaskState, input: MemoryInput): MemoryRecord {
    const record = this.memories().record(input);
    // 索引是旁路:失败只记日志,正本已在 md 里,删索引重建也不丢。
    // 候选留档，采纳后才写入语义索引。
    // 主动记录直接保存；自动提炼仅由交付完成旁路触发。
    task.summary.memories_recorded = (task.summary.memories_recorded ?? 0) + 1;
    this.persist(task);
    this.options.log?.(
      `任务 ${task.summary.id} 记忆入库 ${record.id}(${record.source})`);
    return record;
  }

  listTaskMemories(id: string): MemoryRecord[] {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    return this.memories().list({ task: id }).map((row) => ({ ...row, drafting: false }));
  }

  readTaskMemory(
    id: string,
    memoryId: string,
  ): { record: MemoryRecord; content: string } | undefined {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const record = this.memories().find(memoryId);
    if (!record || record.task !== id) return undefined;
    const content = this.memories().read(memoryId);
    return content === undefined ? undefined : { record, content };
  }

  reviewTaskMemory(id: string, memoryId: string, by: string, input: import("./taskMemory.ts").MemoryReviewInput, privileged = false): MemoryRecord {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (this.memories().find(memoryId)?.task !== id) throw new NotFoundError("记忆不属于本任务");
    try {
      const record = this.memories().review(memoryId, by, input);
      if (record.review?.status === "accepted" && this.memorySidecar) {
        void this.getKnowledgeSearch().queueMemory(join(this.memories().root, record.file), record.id)
          .catch(error => this.options.log?.(`经验索引更新失败，采纳记录已保存：${String(error)}`));
      }
      return record;
    } catch (error) { throw error instanceof MemoryError ? new TaskControlError(error.message) : error; }
  }

  withdrawTaskMemory(id: string, memoryId: string, by: string): MemoryRecord {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const found = this.memories().find(memoryId);
    if (!found || found.task !== id) throw new NotFoundError(`记忆 ${memoryId} 不存在`);
    try {
      return this.memories().withdraw(memoryId, by);
    } catch (error) {
      throw error instanceof MemoryError
        ? new TaskControlError(error.message) : error;
    }
  }

  /** 等在途起草全部落地(测试与优雅关闭用)。 */
  async flushMemoryDrafts(): Promise<void> {
    await this.deliveryExperiences.flush();
  }

  /** 记录已提供经验与同文件意见的关联，同一任务每条只记一次。
   * 不推断因果、不影响排序；记录失败只记日志。 */
  private noteMemoryRework(task: TaskState, file: string): void {
    try {
      const pushed = new Set<string>();
      for (const row of this.listTaskMemoryUsage(task.summary.id)) {
        if (!["launch", "phase", "edit", "context"].includes(String(row.moment))) continue;
        for (const id of (Array.isArray(row.ids) ? row.ids : []) as unknown[]) {
          pushed.add(String(id));
        }
      }
      if (!pushed.size) return;
      const ledger = this.memories().ledger;
      const already = new Set(ledger.rows()
        .filter((row) => row.kind === "rework" && row.task === task.summary.id)
        .map((row) => row.id));
      for (const record of this.memories().list()) {
        if (!pushed.has(record.id) || already.has(record.id)) continue;
        if (!record.paths.includes(file)) continue;
        ledger.append({ kind: "rework", id: record.id, task: task.summary.id, note: file });
        this.options.log?.(
          `经验 ${record.id} 提供后，关联文件 ${file} 出现新意见，已记录供复盘核对`);
      }
    } catch (error) {
      this.options.log?.(`记忆效果账写入失败: ${String(error)}`);
    }
  }

  /** 目录摘要:按成员 id 集合缓存在 corpus/_digests/ 下;成员没变就复用,
   * 变了就重做(模型 10 s 预算,失败用确定性兜底)。 */
  /** 归档保留原文，检索按目前仍有效的来源筛选。后台随后核对索引。 */
  sweepMemoryArchive(options: {
    now?: number; idleDays?: number; unanchoredDays?: number;
  } = {}): Array<{ id: string; reason: string }> {
    try {
      const archived = this.memories().sweepArchive(options);
      if (archived.length) {
        this.options.log?.(`任务记忆沉底 ${archived.length} 条:`
          + archived.map((row) => `${row.id}(${row.reason})`).join("; "));
        if (this.memorySidecar) void this.getKnowledgeSearch().prepare()
          .then(() => this.options.log?.("沉底后索引已核对"))
          .catch(error => this.options.log?.(`沉底后索引暂未核对：${String(error)}`));
      }
      return archived;
    } catch (error) {
      this.options.log?.(`任务记忆沉底扫描失败: ${String(error)}`);
      return [];
    }
  }

  /** 效能页只读页签(§9 可见不可管):全仓记忆 + 台账统计,按权重排。 */
  memoryInsights(): MemoryInsights {
    const store = this.memories();
    const stats = store.ledger.stats();
    const now = Date.now();
    const repos = new Map<string, MemoryRepoInsight>();
    const memories = store.list().map((row) => {
      const own = stats.get(row.id) ?? EMPTY_STATS;
      const bucket = repos.get(row.repo) ?? {
        repo: row.repo, total: 0, active: 0, archived: 0, withdrawn: 0, one_off: 0,
        pushes: 0, hits: 0, reworks: 0,
      };
      bucket.total += 1;
      if (row.withdrawn) bucket.withdrawn += 1;
      else if (row.archived) bucket.archived += 1;
      else if (!row.superseded_by && row.review?.status === "accepted") {
        bucket.active += 1;
        if (row.scope === "one_off") bucket.one_off += 1;
      }
      bucket.pushes += own.pushes;
      bucket.hits += own.hits;
      bucket.reworks += own.reworks;
      repos.set(row.repo, bucket);
      return {
        id: row.id, repo: row.repo, trigger: row.trigger, review: row.review,
        module: row.module, product_versions: row.product_versions, edited_by: row.edited_by, edited_at: row.edited_at, merged_into: row.merged_into, maintenance_note: row.maintenance_note,
        conclusion: row.conclusion.replace(/\s+/g, " ").slice(0, 240),
        source: row.source, judged_by: row.judged_by, scope: row.scope,
        draft: row.draft ?? "template", drafting: false, at: row.at, task: row.task,
        paths: row.paths, ...(row.line ? { line: row.line } : {}),
        weight: Number(memoryWeight(row, own, now).toFixed(3)),
        pushes: own.pushes, hits: own.hits, reworks: own.reworks,
        ...(own.last_used ? { last_used: own.last_used } : {}),
        ...(row.archived ? { archived: true, archive_reason: row.archive_reason } : {}),
        ...(row.withdrawn ? { withdrawn: true } : {}),
        ...(row.superseded_by ? { superseded_by: row.superseded_by } : {}),
      };
    }).sort((a, b) => b.weight - a.weight || b.at.localeCompare(a.at));
    return {
      generated_at: new Date(now).toISOString(),
      drafting: this.deliveryExperiences.activeCount,
      sidecar: this.memorySidecar
        ? (this.memorySidecar.available ? "ready" : "unavailable") : "absent",
      repos: [...repos.values()].sort((a, b) => b.total - a.total),
      memories,
    };
  }

  readMemoryInsight(memoryId: string): { record: MemoryRecord; content: string } | undefined {
    const record = this.memories().find(memoryId);
    if (!record) return undefined;
    const content = this.memories().read(memoryId);
    return content === undefined ? undefined : { record, content };
  }

  /** 责任人回答检视意见。普通问答由责任人逐条确认；“决策后处理”把
   * 责任人的原话继续交给 Agent，遇到现有人工决定卡则排进该卡，不
   * 越过任务本身的审批边界。 */
  async replyToAnnotation(
    id: string,
    annotationId: string,
    by: string,
    text: string,
    override = false,
  ): Promise<Annotation> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const store = this.annotations(task);
    const before = store.list().find((item) => item.id === annotationId);
    if (!before) throw new NotFoundError(`批注 ${annotationId} 不存在`);
    if (before.status === "draft" && (task.summary.status === "canceled"
        || (task.summary.status === "completed" && !(this.hasPublishedOverallStory(task) && before.artifact === OVERALL_STORY_ARTIFACT)))) {
      throw new TaskControlError(task.summary.status === "completed"
        ? "任务已经交付，这条意见只能作为归档记录，不能再发起答复"
        : "任务已由用户停止，不能再发起答复");
    }
    this.assertAnnotationOwner(task, by);
    const adminOverride = before.assignee !== by;
    let replied: Annotation;
    if (before.owner_reply) {
      if (before.route !== "owner_decision") {
        throw new TaskControlError("责任人已经答复，请逐条处置或让提出人继续补充意见");
      }
      if (before.assignee && before.assignee !== by && !adminOverride) {
        throw new AnnotationPermissionError(
          `这条意见指派给 ${before.assignee}，只能由他继续处理`);
      }
      replied = before;
    } else {
      replied = store.replyAsOwner(annotationId, by, text, adminOverride);
      this.persist(task);
    }
    // 答复通知提出人继续补充意见；闭环仍由任务责任人逐条决定。
    // “责任人决策”下一棒在 Agent，不在这里制造一条对提出人无动作的通知；
    // Agent 真正处理完以后仍走既有的复检通知。
    if (replied.route === "owner_reply" && replied.author !== by && !replied.external_review) {
      const notifier = this.options.notifier;
      if (notifier) {
        const title = String(task.summary.title ?? task.summary.requirement
          ?? task.summary.id).trim().slice(0, 80) || task.summary.id;
        this.bypass(task, `责任人答复通知 ${replied.author}`,
          notifier.notifyReviewReady({
            taskId: task.summary.id,
            senderAccount: by,
            account: replied.author,
            summary: `责任人 ${by} 已答复你在「${title}」中提出的检视意见。`
              + "可继续补充意见；最终由任务责任人逐条闭环。",
            link: personalTaskLink(
              this.notificationLinkBase(), replied.author, task.summary.id),
            revisionKey: `owner-reply:${replied.id}:r${replied.rework ?? 0}`,
          }));
      }
    }
    return this.annotations(task).list().find((item) => item.id === annotationId)!;
  }

  dropAnnotation(
    id: string,
    annotationId: string,
    by: string,
    override = false,
  ): Annotation {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const annotations = this.annotations(task);
    this.assertAnnotationOwner(task, by);
    const item = annotations.list().find((entry) => entry.id === annotationId);
    if (!item) throw new NotFoundError(`批注 ${annotationId} 不存在`);
    if (item?.agent_assigned || (item?.status === "sent" && item.sent_via !== "owner_pending") || item?.status === "verified") throw new TaskControlError("已交给 Agent 或已闭环的意见不能删除");
    const dropped = annotations.drop(annotationId, by, true);
    if (dropped.status === "dropped") this.resolveFeedbackRecords(task, (record) =>
      record.source === "workspace" && record.source_id === dropped.id,
      "closed", "责任人删除待处理意见");
    this.reconcileWorkspaceFeedbackAuthority(task);
    this.refreshWorkspaceReviewClosure(task);
    return dropped;
  }

  supplementAnnotation(id: string, annotationId: string, context: string, by: string): Annotation {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    this.assertAnnotationOwner(task, by);
    return this.annotations(task).saveAgentContext(annotationId, by, context);
  }

  editAnnotation(
    id: string,
    annotationId: string,
    note: string,
    by: string,
  ): Annotation {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const store = this.annotations(task);
    this.assertAnnotationOwner(task, by);
    const item = store.list().find((one) => one.id === annotationId);
    if (!item) throw new NotFoundError(`批注 ${annotationId} 不存在`);
    if (item?.status === "verified") throw new TaskControlError("已闭环意见保留历史；如有新意见请另行提出");
    if (item?.agent_assigned || (item?.status === "sent" && item.sent_via !== "owner_pending")) throw new TaskControlError("已交给 Agent 的意见请等待答复后重新处理，再修改或补充");
    if (item.external_review) throw new TaskControlError("外部检视原文保留，请使用补充修改要求");
    return store.edit(annotationId, note, by, true);
  }

  /** 当前任务责任人逐条处置；保留 override 参数兼容旧调用，但不再授予代签权限。 */
  verifyAnnotation(
    id: string,
    annotationId: string,
    by: string,
    override = false,
    decision?: Omit<AnnotationResolution, "by" | "at"> | number,
  ): Annotation {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const annotations = this.annotations(task);
    const item = annotations.list().find((one) => one.id === annotationId);
    this.assertAnnotationOwner(task, by);
    if (!item) throw new NotFoundError(`批注 ${annotationId} 不存在`);
    if (!(typeof decision === "object" && decision.outcome === "owner_confirmed")
        && !(item.response && item.response.revision === (item.rework ?? 0)) && !(item.owner_reply && item.sent_via === "owner_pending")) throw new TaskControlError("请先交给 Agent 处理并取得处理依据，或由责任人自行答复后再确认闭环");
    const verified = annotations.resolveAsOwner(annotationId, by, typeof decision === "object" ? decision : {
      revision: decision ?? item.rework ?? 0,
      outcome: item.owner_reply && item.sent_via === "owner_pending" && item.resolution?.outcome !== "fixed" ? "answered" : "fixed",
      reason: "",
    });
    this.syncWorkspaceReviewResolutions(task);
    // 闭环保留原始依据；经验统一在 MR 合入完成后提炼。
    this.resolveFeedbackRecords(task, (record) =>
      record.source === "workspace" && record.source_id === verified.id
        && record.source_revision === (verified.rework ?? 0),
    "closed", verified.resolution?.outcome === "owner_confirmed" ? `责任人 ${by} 已核对并闭环` : `责任人 ${by} 逐条处置：${verified.resolution?.outcome}；${verified.resolution?.reason || verified.response?.summary || "已核对答复"}`);
    this.reconcileWorkspaceFeedbackAuthority(task);
    this.refreshWorkspaceReviewClosure(task);
    return verified;
  }

  closeMrFeedback(id: string, feedbackId: string, by: string): void {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    this.assertAnnotationOwner(task, by);
    const store = new FeedbackStore(join(task.summary.workspace, "feedback", "index.jsonl"));
    this.reconcileWorkspaceFeedbackAuthority(task, store);
    const record = store.list().find(item => item.id === feedbackId && item.source === "mr_discussion");
    if (!record) throw new NotFoundError("找不到这条 MR 检视意见");
    const mirror = mrFeedbackNote(record, distinctReviewNotes(this.annotations(task).list()), task.summary.delivery?.mr_url);
    if (mirror) {
      if (endedMrFeedback(record)) return;
      this.verifyAnnotation(id, mirror.id, by, false, { revision: mirror.rework ?? 0, outcome: "owner_confirmed", reason: "" });
      return;
    }
    this.resolveFeedbackRecords(task, row => row.source === "mr_discussion" && row.source_id === record.source_id
      && row.source_revision === record.source_revision && !endedMrFeedback(row),
    "closed", `已在工作台闭环：${by}确认历史 MR 意见`);
  }

  private assertAnnotationOwner(task: TaskState, by: string): void {
    assertAnnotationOwnerAccess(by, task.summary.luban_account ?? "本地用户", task.summary.status);
  }

  /** 裁决另半边:返工。锚点若已失效,趁重锚定结果在手边把它换成当前
   * 原文——不换的话,退回的草稿定位还是指着一段已经不存在的文字。
   * 异步读产物:代码批注锚在完整 diff 上,同步读等于在 HTTP 路由里
   * 现算全工作区 diff(私有网络实锤:大仓上一次就是主线程堵 20 秒)。 */
  async reopenAnnotation(
    id: string, annotationId: string, by: string, expectedRevision?: number,
    clarification?: { answer: string; responded_at: string },
    reworkRequest?: string,
  ): Promise<Annotation> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    this.assertAnnotationOwner(task, by);
    const store = this.annotations(task);
    const item = store.list().find((one) => one.id === annotationId);
    let update: { line?: number; anchor?: string } | undefined;
    if (item) {
      const content = await this.annotationArtifactContentAsync(
        task, item.artifact);
      const [check] = reanchor([item], () => content);
      if (check?.state === "moved") update = { line: check.line };
      if (check?.state === "gone" && check.now) {
        update = { line: item.line, anchor: check.now };
      }
    }
    this.assertAnnotationOwner(task, by);
    if (this.tasks.get(id) !== task) throw new TaskControlError("任务已进入新一轮，请刷新后继续处理");
    const current = store.list().find((one) => one.id === annotationId);
    if (expectedRevision !== undefined && expectedRevision !== (current?.rework ?? 0)) throw new TaskControlError("意见版本已变化，请刷新后处理");
    const returned = reworkRequest !== undefined && task.summary.status === "completed"
      && current?.status === "draft" && (current.returned ?? 0) > 0;
    if (!current || (!returned && current.status !== "sent" && current.status !== "verified"))
      throw new TaskControlError("这条意见已退回，请刷新查看记录");
    if (!annotationClosure(current, this.annotationClosureFacts(task), {
      username: by, can_override: false, can_route_others: true,
    }).can_reopen) {
      throw new TaskControlError(current.status === "verified"
        ? "这条检视意见已闭环"
        : "Agent 尚在处理，请等待答复后继续处理");
    }
    const waitingQuestion = task.summary.waiting?.question;
    const versions = waitingQuestion?.annotation_revisions as Record<string, number> | undefined;
    if (clarification && task.summary.status === "waiting_for_human" && waitingQuestion?.purpose === "clarification"
        && Array.isArray(waitingQuestion.annotation_ids) && waitingQuestion.annotation_ids.includes(annotationId)
        && (!versions || versions[annotationId] === (current.rework ?? 0))) {
      throw new TaskControlError("已有等你答复的追问，请打开问答卡回复");
    }
    if (reworkRequest === undefined) return store.reopen(annotationId, by, { ...update, clarification }, true);
    const request = reworkRequest.trim();
    if (request.length > 4000) throw new TaskControlError("返工意见最多 4000 字");
    if (clarification) throw new TaskControlError("请先回复 Agent 的追问");
    const previous = returned ? store.lastReturnedAttempt(current) : previousAnnotationAttempt(current);
    const publishedStory = current.artifact === OVERALL_STORY_ARTIFACT && this.hasPublishedOverallStory(task);
    const completed = task.summary.status === "completed" && !publishedStory;
    const local = completed && !this.options.host && !this.isRequirementAnalysis(task)
      && !task.summary.repo_url && !task.summary.workspace_reclaimed_at
      && !task.summary.delivery?.mr_url && !task.summary.delivery?.mr_state
      && !task.summary.delivery?.final_mr && !task.summary.delivery?.git_push
      && existsSync(task.cwd ?? task.summary.workspace);
    if (completed && !local) {
      const revision = (current.rework ?? 0) + (returned ? 0 : 1);
      const next: Annotation = {
        ...current, ...update, rework: revision, returned: (current.returned ?? 0) + (returned ? 0 : 1),
        previous_attempt: previous,
        agent_context: request ? { text: request, by, at: new Date().toISOString(), revision } : undefined,
      };
      const text = this.renderWorkspaceAnnotations(task, [next])
        + "\n\n" + workspaceReviewReceiptInstructions([next]);
      const key = createHash("sha256").update(`${annotationId}:${current.rework ?? 0}`).digest("hex");
      await this.continueDelivery(id, text, `review-${key.slice(0, 32)}`, by, { id: annotationId, request });
      return store.list().find(row => row.id === annotationId)!;
    }
    if (local && (task.driver || task.container || task.assistantActive || task.deliveryActive))
      throw new TaskControlError("上一轮仍在结束，请稍后提交返工");
    if (!local) {
      const action = this.annotationSubmissionView(task)[publishedStory ? "story" : "ordinary"];
      if (!action.enabled) throw new TaskControlError(action.hint);
      if (action.requirementOnly && current.artifact !== TASK_REQUIREMENT_ARTIFACT)
        throw new TaskControlError("当前只能交办需求原文上的意见");
    }
    const reopened = returned ? store.saveAgentContext(annotationId, by, request, previous)
      : store.reopen(annotationId, by, { ...update, reworkRequest: request }, true);
    if (local) {
      await submitAnnotationSnapshot(store, [reopened], by, "", async (picked) => {
        store.markSentFor(picked, "interrupt", by);
        this.enqueueRepair(task, [
          this.renderWorkspaceAnnotations(task, picked),
          this.reviewReceiptInstructionsFor(task, picked),
        ].join("\n\n"), "已交办返工，继续处理这条检视意见");
      });
    } else {
      await this.sendAnnotations(id, [annotationId], by, true, true);
    }
    return store.list().find(row => row.id === annotationId)!;
  }

  /** 把批注渲染成模型清单。ids 省略=全部待送出的。
   * 只渲染不落状态——决定卡要先给人看一眼再决定送不送。 */
  previewAnnotations(id: string, ids?: string[]): string {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const picked = this.pickDrafts(task, ids);
    return this.renderWorkspaceAnnotations(task, picked);
  }

  /** 送批注:走插话通道,当场发给正在跑的模型。
   * 送达之后才标 sent——先标后发会留下"提过了"的假账,而人会据此
   * 以为说过了。 */
  async sendAnnotations(
    id: string,
    ids?: string[],
    actor?: string,
    allowForeign = false,
    backgroundRequirementReview = false,
    context = "",
    submissionText = "",
  ): Promise<{
    sent: string[]; text: string; receipt?: string;
  }> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (task.summary.delivery?.final_mr) throw new TaskControlError("已关联最终 MR，云端只跟踪合入结果");
    if (task.summary.status === "canceled") throw new TaskControlError("任务已由用户停止，不能再提交批注");
    const sender = actor ?? "本地用户";
    this.assertAnnotationOwner(task, sender);
    if (this.isTsTaskFlow(task) && this.takeoverOwnsWorkspace(task, true)) throw new TaskControlError("开发助手仍掌握工作区，请先交回主任务");
    const owner = task.summary.luban_account ?? "本地用户";
    if (context.trim() && ids?.length !== 1) throw new TaskControlError("请逐条补充并发送检视意见");
    const requirementReview = task.summary.waiting?.step
      === CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP;
    const submission = this.annotationSubmissionView(task);
    const selected = annotationSubmissionPlan({
      items: this.annotations(task).list(), ids, sender, owner,
      allowForeign, requirementReview, resumeQueued: submission.ordinary.resumeQueued,
    }).selected;
    const picked = this.currentAnnotationInputs(task, selected);
    assertAnnotationsNotQueued(task, picked);
    const historyNote = selected.length > picked.length
      ? "这份报错材料与当前需要补证的流水线不匹配，历史报错批注保留原文。" : "";
    const historicalContext = historyNote && selected.filter(item => !picked.includes(item))
      .map(item => `历史流水线报错（${item.pipeline_source?.sha ?? "版本未知"}，仅供参考）：\n${item.note}`).join("\n\n");
    const publishedStory = this.hasPublishedOverallStory(task);
    const overall = publishedStory ? picked.filter((item) => item.artifact === OVERALL_STORY_ARTIFACT) : [];
    if (overall.length && overall.length !== picked.length) throw new TaskControlError("请将整体 Story 与其他材料的意见分开提交");
    if (task.summary.status === "completed" && !overall.length) throw new TaskControlError("MR 已合入，任务已经结束，不能再提交批注");
    if (!picked.length) {
      if (historyNote) throw new TaskControlError(historyNote);
      return { sent: [], text: "没有待发送的检视意见" };
    }
    const action = submission[overall.length ? "story" : "ordinary"];
    if (!action.enabled) throw new TaskControlError(action.hint);
    if (task.summary.status === "waiting_for_human" && !overall.length && await this.submitAnnotationReviewDecision(task, picked, sender, context)) {
      const sent = this.annotations(task).list().filter(item => picked.some(note => note.id === item.id)
        && item.status !== "draft" && item.sent_via !== "owner_pending").map(item => item.id);
      return { sent, text: this.renderWorkspaceAnnotations(task, picked),
        receipt: annotationSubmissionReceipt(this.annotations(task).list(), sent, picked.length, task.summary.status) + historyNote };
    }
    const relatedText = [submissionText, historicalContext].filter(Boolean).join("\n\n");
    const delivered = await submitAnnotationWithReceipts(this.annotations(task), picked, sender, context,
      snapshot => this.deliverAgentAnnotations(task, snapshot, relatedText || undefined, false, sender, backgroundRequirementReview),
      { requirementReview, ticket: this.ticketOf(task) });
    return {
      sent: delivered.sent,
      text: delivered.text,
      receipt: (requirementReview ? requirementSubmissionReceipt(this.annotations(task).list(), delivered.sent)
        : listInterventionQueue(task).some(item => item.annotation_ids.some(id => delivered.sent.includes(id)))
          ? `已接收 ${delivered.sent.length} 条检视意见，等待主会话接收。`
          : annotationSubmissionReceipt(this.annotations(task).list(), delivered.sent, picked.length, task.summary.status)) + historyNote,
    };
  }

  saveOverallReview(id: string, author: string, text: string, stage: StageReviewReply): Annotation {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    this.assertAnnotationOwner(task, author);
    const waiting = task.summary.waiting;
    if (!waiting || task.summary.status !== "waiting_for_human" || waiting.waiting_id !== stage.waiting_id
        || waiting.state_version !== stage.state_version) throw new StateConflictError("阶段已变化，请刷新后核对检视意见");
    const note = text.trim();
    if (!note || note.length > 4000) throw new TaskControlError("请填写整体意见，最多 4000 字");
    const requirement = waiting.step === CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP;
    const artifact = requirement ? TASK_REQUIREMENT_ARTIFACT : STAGE_REVIEW_PREFIX + waiting.waiting_id;
    let anchor = REQUIREMENT_OVERALL_ANCHOR;
    if (!requirement) {
      const contract = this.waitingReviewContract(task, waiting);
      const answer = annotationReviewAnswer(contract.question, contract.effects, false, stage.answer);
      if (!answer) throw new StateConflictError("当前阶段无法记录这条整体意见");
      anchor = Object.keys(answer)[0];
    }
    const existing = this.annotations(task).list().find(item => item.author === author && item.artifact === artifact
      && item.anchor === anchor && item.line === 0 && item.note === note && item.status === "draft" && !item.agent_assigned);
    return existing ?? this.addAnnotation(id, { author, artifact, file: requirement ? "需求原文" : "阶段整体意见",
      line: 0, anchor, kind: "doc", note, route: "owner_reply" });
  }

  private async submitAnnotationReviewDecision(task: TaskState, picked: Annotation[], actor: string, context = ""): Promise<boolean> {
    if (!task.summary.waiting) return false;
    const contract = this.waitingReviewContract(task, task.summary.waiting);
    return submitAnnotationReviewDecision({ status: task.summary.status, waiting: { ...task.summary.waiting, question: contract.question },
      ids: picked.map(item => item.id), actor, context,
      effects: () => contract.effects,
      decide: input => this.decide(task.summary.id, input) });
  }

  private currentPipelineEvidenceGap(task: TaskState) {
    const delivery = task.summary.delivery;
    const gap = delivery?.evidence_gap;
    return gap?.missing_dimensions.length && gap.sha === delivery?.sha
      && gap.sha === publicationScope(task.summary).sha ? gap : undefined;
  }

  private currentAnnotationInputs(task: TaskState, notes: Annotation[]): Annotation[] {
    if (!notes.some(note => note.artifact === PIPELINE_EVIDENCE_GAP_ARTIFACT)) return notes;
    const scope = publicationScope(task.summary);
    const gap = this.currentPipelineEvidenceGap(task);
    return notes.filter(note => note.artifact !== PIPELINE_EVIDENCE_GAP_ARTIFACT
      || (gap && note.pipeline_source && samePublication(note.pipeline_source, scope)
        && note.pipeline_source.run_id === task.summary.delivery?.pipeline_run_id));
  }

  private async deliverAgentAnnotations(
    task: TaskState,
    picked: Annotation[],
    ownerDecisionContext?: string,
    queueAtHumanGate = false,
    sentBy?: string,
    backgroundRequirementReview = false,
  ): Promise<{ sent: string[]; text: string }> {
    if (this.hasPublishedOverallStory(task)
        && picked.some((item) => item.artifact === OVERALL_STORY_ARTIFACT)) {
      return this.overallStories.submit(task.summary.id, picked, sentBy);
    }
    const gap = this.currentPipelineEvidenceGap(task);
    // 接手期间已排队的批注可在交回时重送，此时原流水线可能已经结束。
    picked = this.currentAnnotationInputs(task, picked);
    if (!picked.length) return { sent: [], text: "历史报错批注保留原文。" };
    const acceptsEvidence = gap && ["queued", "running", "verifying"].includes(task.summary.status);
    const evidence = acceptsEvidence ? picked.filter(item => item.artifact === PIPELINE_EVIDENCE_GAP_ARTIFACT) : [];
    const reviews = evidence.length ? picked.filter(item => item.artifact !== PIPELINE_EVIDENCE_GAP_ARTIFACT) : picked;
    const rawErrors = evidence.map(item => item.note).join("\n\n");
    const text = [
      ownerDecisionContext,
      reviews.length ? this.renderWorkspaceAnnotations(task, reviews) : undefined,
      !this.isTsTaskFlow(task) && requirementAnnotationInstructions(reviews, `.mae-flow-work/${task.summary.ticket ?? task.summary.id}/story.md`, this.isRequirementAnalysis(task)),
      gap && evidence.length ? `人工从工作台贴回的流水线报错原文（提交 ${gap.sha}）：\n${rawErrors}` : undefined,
      ...evidence.map(item => item.agent_context?.text),
    ].filter(Boolean).join("\n\n");
    if (task.summary.status === "waiting_for_human"
        && task.summary.waiting?.step
          === CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP) {
      await submitRequirementReview(task, this.annotations(task), picked,
        (batch) => this.reviseRequirementFromAnnotations(task, batch),
        backgroundRequirementReview ? (error) => {
          task.summary.detail = `Agent 修改需求失败，意见已恢复待提交：${String(error)}`;
          this.persist(task);
        } : undefined, sentBy);
      return { sent: picked.map((item) => item.id), text };
    }
    if (gap && evidence.length) {
      let sentReviews: string[] = [];
      const wasVerifying = task.summary.status === "verifying";
      if (reviews.length) {
        // 两种输入随同一条消息到达；只有明确交办的修改意见需要逐条答复。
        sentReviews = (await this.deliverWorkspaceAnnotations(task, reviews, text, sentBy)).sent;
      } else if (!wasVerifying) {
        await this.continueWithPipelineEvidence(task, gap, text);
      }
      const delivery = task.summary.delivery;
      const sent = this.annotations(task).markSentFor(evidence, "pipeline_evidence", sentBy);
      if (delivery?.evidence_gap === gap) {
        // 只有一项缺报错时，材料已明确所问的检查。多项缺失时，未归类的原文也交给 Agent。
        const dimensions = gap.missing_dimensions.length === 1 ? gap.missing_dimensions
          : assessPipelineRepairEvidence({
            checks: gap.missing_dimensions.map(dimension => ({ dimension, status: "failed" })),
            artifacts: [], failureSummary: rawErrors,
          }).availableDimensions;
        gap.human_dimensions = [...new Set([...(gap.human_dimensions ?? []), ...dimensions])];
        gap.human_evidence = [gap.human_evidence, rawErrors].filter(Boolean).join("\n\n").slice(-12_000);
        const loop = delivery.loop;
        const existingRound = gap.state === "partial" && loop?.kind === "ci" && loop.last_sha === gap.sha;
        if (existingRound) {
          gap.available_dimensions = [...new Set([...gap.available_dimensions, ...dimensions])];
          gap.missing_dimensions = gap.missing_dimensions.filter(dimension => !dimensions.includes(dimension));
          if (!gap.missing_dimensions.length) delivery.evidence_gap = undefined;
        }
        if (!reviews.length && wasVerifying && task.summary.status === "verifying") await this.continueWithPipelineEvidence(task, gap, text);
      }
      this.persist(task);
      return { sent: [...sentReviews, ...sent], text };
    }
    if (queueAtHumanGate && task.summary.status === "waiting_for_human") {
      this.annotations(task).markSentFor(
        picked, "queued_decision", sentBy);
      this.persist(task);
      return { sent: picked.map((item) => item.id), text };
    }
    return this.deliverWorkspaceAnnotations(task, picked, text, sentBy);
  }

  private async deliverWorkspaceAnnotations(
    task: TaskState, picked: Annotation[], text: string, sentBy?: string,
  ): Promise<{ sent: string[]; text: string }> {
    if (this.isTsTaskFlow(task)) {
      const result = await runTaskIntervention(task, { text }, sentBy, this.interventionHost(task, true), picked);
      return { sent: result.sent_annotation_ids, text };
    }
    if (["paused", "pausing"].includes(task.summary.status)) {
      const sent = this.annotations(task).markSentFor(picked, "queued_decision", sentBy);
      this.persist(task);
      return { sent, text };
    }
    if (task.summary.status === "queued" && !this.hasOpenMergeRequest(task)) {
      task.pendingMainSteers = [...(task.pendingMainSteers ?? []), text, this.reviewReceiptInstructionsFor(task, picked)];
      const sent = this.annotations(task).markSentFor(picked, "interrupt", sentBy);
      this.persist(task);
      return { sent, text };
    }
    if (this.hasOpenMergeRequest(task) && task.summary.status !== "waiting_for_human") {
      return this.sendMergeRequestReview(task, picked, text, sentBy);
    }
    // 任务正等人决定时，责任人转交的意见先持久化排队，
    // 正文由当前决定的 continuation 送达 Agent。
    if (task.summary.status === "waiting_for_human") {
      this.annotations(task).markSentFor(
        picked, "queued_decision", sentBy);
      this.persist(task);
      return { sent: picked.map((item) => item.id), text };
    }
    // 回执契约随意见一起到:原来普通插话只让 Agent"逐条回我改了什么",
    // 没有机器回执,平台无从判断处理完没有(举卡前那道闸要读它)。
    this.ensureReviewsDir(task);
    await this.interrupt(task.summary.id,
      [text, this.reviewReceiptInstructionsFor(task, picked)].join("\n\n"), undefined, undefined, "review_batch");
    const sent = this.annotations(task).markSentFor(picked, "interrupt", sentBy);
    return { sent, text };
  }

  /** MR 已经存在但尚未合入时，本地批注不是“给旧会话插句话”，而是
   * 当前 MR 的下一轮修改要求。运行中的修复会话直接合并处理；没有活
   * 会话时开启内核正式的 review 轮。始终复用原分支、原 MR。 */
  private async sendMergeRequestReview(
    task: TaskState,
    picked: Annotation[],
    text: string,
    sentBy?: string,
  ): Promise<{ sent: string[]; text: string }> {
    // 不可送达时先拒绝，不能先向内核开出一批任务再告诉用户“没提交”。
    const assertDeliverable = () => {
      if (!this.hasOpenMergeRequest(task)) throw new TaskControlError("当前 MR 或任务已结束，不能再提交检视修改");
      if (["paused", "pausing", "waiting_for_human"].includes(task.summary.status)) {
        throw new TaskControlError(task.summary.status === "waiting_for_human"
          ? "Agent 正在等你回答当前问题。这批批注已保存，请在当前决定卡提交；系统会把批注一并交给 Agent"
          : "任务当前已暂停，批注已经保存；恢复任务后即可提交给 Agent 继续修改");
      }
    };
    assertDeliverable();
    // await_merge 的页面与平台“刚刚点合入”可能竞态。能查询到终态就
    // 先如实收口；平台不支持门禁契约则 fail-open，后续 push 仍会以
    // 远端事实失败，不拿一次查询抖动阻塞人的意见。
    if (["await_merge", "verifying"].includes(task.summary.status)) {
      const view = await this.fetchGates(task);
      if (view?.mrState === "merged" || view?.mrState === "closed") {
        await this.settleMergeState(task, view.mrState, view.sourceSha);
        throw new TaskControlError(view.mrState === "merged"
          ? "MR 已合入，当前任务已经结束；如需继续修改，请创建后续任务"
          : "MR 已关闭，不能再向原 MR 提交修改；请重新打开 MR 或创建后续任务");
      }
    }
    if (!this.hasOpenMergeRequest(task)) {
      throw new TaskControlError(
        "当前 MR 已结束，不能再向原分支提交检视修改");
    }

    // prepush 是另一只专项 Agent，也会暂时占用 task.driver。把功能检视
    // steer 给它会与“只做编译/UT”使命打架。安全中止旧验证（不清现场），
    // 换代 epoch 让旧回调失去写状态权，再开正式 review 轮；新轮结束后
    // 会从头对新 HEAD 做 prepush，证据不会复用旧结果。
    let interruptedBuildFix = false;
    if (task.prepushActive) {
      interruptedBuildFix = true;
      task.controlEpoch += 1;
      const active = task.prepushActive;
      task.prepushAbort?.abort();
      await active.catch(() => undefined);
      if (task.prepushActive === active) task.prepushActive = undefined;
    }

    // 人工意见先入持久反馈账，再决定是 steer 当前 writer 还是排下一批。
    // 内核若已有 active batch 会把它排成 queued；绝不因新意见并发启动
    // 第二个 Agent。材料先落盘，重启后仍能从同一 source revision 恢复。
    assertDeliverable();
    const saved = new Map(this.annotations(task).list().map(item => [item.id, item]));
    const pending = picked.filter(item => !resolvedWorkspaceFeedback(
      { id: item.id, source_revision: item.rework ?? 0 }, saved.get(item.id)));
    if (!pending.length) return { sent: [], text: "这批工作台意见已经闭环或更新" };
    if (pending.length < picked.length) {
      text = text.replace(this.renderWorkspaceAnnotations(task, picked),
        this.renderWorkspaceAnnotations(task, pending));
      picked = pending;
    }
    const delivered = this.mergeRequestReviewPrompt(task, text, picked);
    const reviewsDir = join(task.summary.workspace, "reviews");
    mkdirSync(reviewsDir, { recursive: true });
    writeFileSync(join(reviewsDir, "local-annotations.json"), JSON.stringify({
      task_id: task.summary.id,
      mr_url: task.summary.delivery?.mr_url,
      submitted_at: new Date().toISOString(),
      annotations: picked,
    }, null, 2));
    this.openFeedbackBatch(task, "workspace", picked.map((item) => ({
      id: `workspace:${item.id}:r${item.rework ?? 0}`,
      source: "workspace",
      source_id: item.id,
      source_revision: item.rework ?? 0,
      kind: "code_review",
      summary: item.note.slice(0, 1000),
      material: resolve(task.summary.workspace, "reviews", "local-annotations.json"),
      verification: item.author,
      file: item.file,
      line: item.line,
    })));

    if (interruptedBuildFix && task.summary.status === "running"
        && !task.driver) {
      // performPrePush 的旧回调已因 epoch 失效，不再有权把 running 改回
      // verifying。宿主在确认专项 writer 已停净后先恢复到可派单投影，
      // 下面统一入口会启动人工反馈轮；否则会误等一个永远不会出现的
      // 主 driver，并把意见塞进无人消费的 pendingMainSteers。
      task.summary.status = "verifying";
      task.summary.detail = "Build-Fix 已为人工意见让出执行权，正在接续检视修复";
    }

    if (task.summary.status === "running") {
      // status 会在 launch 入口先切 running，driver 稍后才就绪。这个短窗
      // 不能误判成“没有会话”再开第二只 Agent；直接持久化到
      // pendingMainSteers，由 launch 在 start 后补送，不让提交请求空等。
      if (task.summary.status === "running" && task.driver) {
        await task.driver.steer(delivered);
      } else if (task.summary.status === "running") {
        task.pendingMainSteers = [...new Set([
          ...(task.pendingMainSteers ?? []), delivered,
        ])];
      } else {
        // 等待 driver 的几毫秒里旧会话可能刚好收口。此时再走一次本方法
        // 的状态分支，仍只会开一轮正式 review，不会与旧 writer 重叠。
        return this.sendMergeRequestReview(task, picked, text, sentBy);
      }
      this.rememberWorkspaceReview(task, picked);
      this.persist(task);
    } else if (task.summary.status === "queued") {
      task.pendingMainSteers = [...(task.pendingMainSteers ?? []), delivered];
      this.rememberWorkspaceReview(task, picked);
      this.persist(task);
    } else if (task.summary.status === "waiting_for_human") {
      throw new TaskControlError(
        "Agent 正在等你回答当前问题。这批批注已保存，请在当前决定卡提交；系统会把批注一并交给 Agent");
    } else if (["paused", "pausing"].includes(task.summary.status)) {
      throw new TaskControlError(
        "任务当前已暂停，批注已经保存；恢复任务后即可提交给 Agent 继续修改");
    } else {
      // 终止旧 SHA 的流水线/合入监控写权限，平台上的旧流水线可以自然
      // 跑完，但它再也不能把新开的检视轮状态覆盖回去。
      const oldReplies = resolve(task.summary.workspace, "review_replies.md");
      if (existsSync(oldReplies)) writeFileSync(oldReplies, "");
      rmSync(this.reviewReceiptsPath(task), { force: true });
      task.controlEpoch += 1;
      this.dispatchWorkspaceReviewRepair(task, picked, delivered);
    }
    const sent = this.annotations(task).markSentFor(picked, "review_repair", sentBy);
    return { sent, text };
  }

  private hasOpenMergeRequest(task: TaskState): boolean {
    const delivery = task.summary.delivery;
    if (!delivery?.mr_url || delivery.final_mr) return false;
    if (["completed", "canceled"].includes(task.summary.status)) {
      return false;
    }
    return !String(delivery.mr_state ?? "").startsWith("已合入")
      && delivery.mr_state !== "已关闭";
  }

  private mergeRequestReviewPrompt(task: TaskState, text: string, annotations: Annotation[]): string {
    return [
      "[MR 本地检视 · 用户已明确提交]",
      "这批意见是责任人明确交办的当前 MR 修改要求，结合正在进行的修复处理；不要另起交付分支或 MR。",
      text,
      this.reviewReceiptInstructionsFor(task, annotations),
      "按责任人的最新目标安排工作；明确暂缓的旧问题用 task_control 登记，未取消的问题仍保留。已提交成果可用 task_control push 请求宿主阶段性推送，无需等所有问题修完。",
    ].filter(Boolean).join("\n\n");
  }

  /** 人工意见与正在运行的 CI 修复并流时，仍要留下独立的回检账。
   * “责任人让 Agent 继续”只会推进修改，不能覆盖意见作者的裁决权。 */
  private rememberWorkspaceReview(
    task: TaskState,
    annotations: Annotation[],
  ): void {
    const delivery = task.summary.delivery;
    if (!delivery) return;
    const max = this.repairBudget(task);
    const loop = delivery.loop
      ?? (delivery.loop = { round: 0, max, state: "repairing" as const });
    const startsNewCycle = !loop.workspace_review_recheck_required;
    loop.kind = "review";
    loop.review_source = "workspace";
    loop.workspace_review_pending = true;
    loop.workspace_review_recheck_required = true;
    loop.workspace_review_annotation_ids = [...new Set([
      ...(loop.workspace_review_annotation_ids ?? []),
      ...annotations.map((item) => item.id),
    ])];
    if (startsNewCycle || !loop.review_ids) {
      loop.review_ids = `workspace:${annotations.map((item) =>
        `${item.id}:r${item.rework ?? 0}`).sort().join(",")}:${Date.now()}`;
    }
    // 意见可能并入正在跑的 CI/冲突会话，不一定经过独立 review 派单。
    // 因此材料必须在登记 review cycle 的同一处落盘，不能只靠
    // dispatchWorkspaceReviewRepair 的旁支写文件。
    try {
      const reviewsDir = join(task.summary.workspace, "reviews");
      mkdirSync(reviewsDir, { recursive: true });
      const wanted = new Set(loop.workspace_review_annotation_ids ?? []);
      const current = this.annotations(task).list().filter((item) =>
        wanted.has(item.id));
      writeFileSync(join(reviewsDir, "local-annotations.json"), JSON.stringify({
        task_id: task.summary.id,
        mr_url: delivery.mr_url,
        submitted_at: new Date().toISOString(),
        annotations: current,
      }, null, 2));
    } catch (error) {
      this.options.log?.(
        `任务 ${task.summary.id} 本地检视材料落盘失败(使命正文仍可用): ${String(error)}`);
    }
    // 同一任务上一轮的回执不能被下一轮误消费。删除的是仓外派生文件，
    // append-only 批注账里的历史回应仍完整保留。
    if (startsNewCycle) {
      try {
        rmSync(this.reviewReceiptsPath(task),
          { force: true });
      } catch { /* 下轮缺文件会明确停下，不拿清理故障挡住意见送达 */ }
    }
  }

  /** 修复轮收口只从旧文件补导尚未登记的意见。 */
  private async consumeWorkspaceReviewReceipts(task: TaskState): Promise<{
    ok: boolean;
    detail?: string;
    /** Agent 说需要作者补充说明的意见——是合法结论不是失败:球交给作者。 */
    clarifications?: Array<{ annotation_id: string; summary: string }>;
  }> {
    const epoch = task.controlEpoch;
    const loop = task.summary.delivery?.loop;
    if (loop?.review_source !== "workspace") return { ok: true };
    const wanted = new Set(loop.workspace_review_annotation_ids ?? []);
    if (!wanted.size) return { ok: true }; // 只有整体说明，由最终总检卡闭环
    const listed = this.annotations(task).list();
    const expected = unansweredAnnotations(agentReviewAnnotations(listed), wanted);
    if (!expected.length) return { ok: true };
    // 同一回执文件服务多批意见：已知但不属于当前批的条目不算“多出”，
    // 不替其他批次或专项会话登记；真正未知的 ID 仍明确报错。
    const expectedIds = new Set(expected.map((item) => item.id));
    const stale = new Set(listed.filter((item) => !expectedIds.has(item.id)).map((item) => item.id));
    const path = this.reviewReceiptsPath(task);
    const missing = expected.map((item) => item.id).join("、");
    let text: string;
    try {
      text = readFileSync(path, "utf-8");
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      return {
        ok: false,
        detail: code === "ENOENT"
          ? `Agent 没有留下逐条检视回执（缺 ${missing}）。`
            + "没有拿总体回复冒充逐条闭环。"
          : `逐条检视回执无法读取（缺 ${missing}）：${String(error)}。`
            + "没有拿总体回复冒充逐条闭环。",
      };
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (error) {
      return {
        ok: false,
        detail: `Agent 留下的逐条检视回执不是有效 JSON（涉及 ${missing}）：`
          + `${String(error)}。没有拿总体回复冒充逐条闭环。`,
      };
    }
    // 回执可能包含作者尚未发送的草稿或已闭环意见；只消费本轮已发送项，
    // 不替作者发送草稿，也不让这些已知残留阻断有效回执。
    const dropStale = (rows: unknown[]) => rows.filter((row) => !stale.has(
      String((row as Record<string, unknown> | null)?.annotation_id ?? "")));
    if (raw && typeof raw === "object" && !Array.isArray(raw)
        && Array.isArray((raw as { receipts?: unknown }).receipts)) {
      (raw as { receipts: unknown[] }).receipts =
        dropStale((raw as { receipts: unknown[] }).receipts);
    } else if (Array.isArray(raw)) {
      raw = dropStale(raw);
    }
    const parsed = parseWorkspaceReviewReceipts(raw, expected);
    if (parsed.errors.length || parsed.missing_ids.length
        || parsed.unexpected_ids.length) {
      const facts = [
        parsed.missing_ids.length
          ? `缺少 ${parsed.missing_ids.join("、")}` : "",
        parsed.unexpected_ids.length
          ? `多出 ${parsed.unexpected_ids.join("、")}` : "",
        ...parsed.errors,
      ].filter(Boolean);
      return {
        ok: false,
        detail: `逐条检视回执不完整：${facts.join("；")}。已停下等待明确处理。`,
      };
    }
    const sha = task.cwd ? (await this.prePushRevision(task)).sha : undefined;
    try { await this.verifyReviewDiagrams(task, expected, parsed.receipts); }
    catch (error) { return { ok: false, detail: String(error) }; }
    const latest = new Map(agentReviewAnnotations(this.annotations(task).list()).map((item) => [item.id, item]));
    if (!this.current(task, epoch) || parsed.receipts.some((receipt) =>
      !latest.has(receipt.annotation_id) || (latest.get(receipt.annotation_id)!.rework ?? 0) !== receipt.revision)) {
      return { ok: false, detail: "任务或检视意见已变化，旧回执未登记，请按当前意见重新核对。" };
    }
    for (const receipt of parsed.receipts) {
      this.annotations(task).respond(receipt.annotation_id, {
        revision: receipt.revision,
        outcome: receipt.outcome,
        summary: receipt.summary,
        evidence: receipt.evidence ?? [],
        fixed_sha: sha,
      });
    }
    const clarification = parsed.receipts.filter((receipt) =>
      receipt.outcome === "needs_clarification");
    if (!clarification.length) return { ok: true };
    // "需要补充说明"是合法结论:回执齐了、球在作者脚下。原来把它当回执
    // 失败——先催 Agent"只补回执"(它只能把同一个问题再写一遍),两次后
    // 判 halted、通知责任人"自动补交仍未完成"(私有网络实锤:人看到的是一条
    // 报错,不是一个问题)。现在:通知意见作者,流程照走,push 前的
    // "逐条意见未闭环"那层会等作者补充并重提。
    const byId = new Map(listed.map((item) => [item.id, item]));
    for (const receipt of clarification) {
      const author = byId.get(receipt.annotation_id)?.author;
      if (!author || !this.options.notifier) continue;
      this.bypass(task, "追问通知", this.options.notifier.notifyOutcome({
        taskId: task.summary.id,
        account: author,
        status: "review_clarification",
        summary: `Agent 对你的检视意见 ${receipt.annotation_id} 有疑问:${
          receipt.summary.slice(0, 200)}。请在工作台「补充说明后重提」`,
        link: personalTaskLink(this.notificationLinkBase(), author, task.summary.id),
      }));
    }
    return {
      ok: true,
      clarifications: clarification.map((receipt) => ({
        annotation_id: receipt.annotation_id, summary: receipt.summary,
      })),
    };
  }

  /** 本轮意见处理完毕后结束复检视图。推送决定独立记录。 */
  private refreshWorkspaceReviewClosure(task: TaskState): void {
    const loop = task.summary.delivery?.loop;
    if (loop?.review_source !== "workspace"
        || !loop.workspace_review_recheck_required) return;
    const wanted = new Set(loop.workspace_review_annotation_ids ?? []);
    if (!wanted.size) return;
    const pending = this.annotations(task).list().some((item) =>
      wanted.has(item.id)
      && (item.status === "draft" || item.status === "sent"));
    if (pending) return;
    loop.workspace_review_recheck_required = false;
    this.persist(task);
  }

  /** Rebuild the reading copy and retire the batches covered by owner decisions. */
  private syncWorkspaceReviewResolutions(task: TaskState, beforePush = false): void {
    const closed = new Map(this.annotations(task).list().filter(item =>
      item.status === "verified" && item.resolution?.revision === (item.rework ?? 0))
      .map(item => [item.id, item]));
    if (!closed.size) return;
    const { workspace, id } = task.summary;
    const material = join(workspace, "reviews", "local-annotations.json");
    try {
      if (existsSync(material)) {
        assertTaskReadRoot(workspace, material);
        const snapshot = JSON.parse(readFileSync(material, "utf8"));
        if (Array.isArray(snapshot?.annotations)) {
          const updated = snapshot.annotations.map((item: Annotation) => {
            const resolved = closed.get(item.id);
            return resolved && (resolved.rework ?? 0) === (item.rework ?? 0) ? resolved : item;
          });
          if (JSON.stringify(updated) !== JSON.stringify(snapshot.annotations)) {
            const temporary = `${material}.${randomUUID()}.tmp`;
            try {
              writeFileSync(temporary, JSON.stringify({ ...snapshot, annotations: updated }, null, 2), { flag: "wx" });
              renameSync(temporary, material);
            } finally { rmSync(temporary, { force: true }); }
          }
        }
      }
    } catch (error) {
      this.options.log?.(`任务 ${id} 的检视材料暂未同步：${String(error)}`);
    }

    const { host } = this.options;
    if (!host || !task.cwd || task.summary.status === "canceled") return;
    try {
      const ts = this.isTsTaskFlow(task) ? readTsFlowState(task.cwd) : undefined;
      if (!ts && (!host.continuousReview || !this.continuousReviewTask(task))) return;
      const state = ts ?? JSON.parse(readFileSync(join(task.cwd, ".mae-flow.json"), "utf8"));
      if (state.current === "end") return;
      const batches = ts ? tsWorkspaceReviewBatches(ts) : (state.delivery_loop?.batches as Array<KernelFeedbackBatch & { status: string }> | undefined)
        ?.filter(batch => ["queued", "repairing", "needs_human", "awaiting_verification", "addressed", "deferred"].includes(batch.status));
      const batchIds = (batches ?? []).filter(batch =>
        batch.items?.length && batch.items.every(item => item.source === "workspace"
          && closed.get(item.source_id)?.resolution?.revision === item.source_revision))
        .map(batch => batch.batch_id);
      if (batchIds.length) {
        closeKernelWorkspaceFeedback({ host: { ...host, flowEngine: task.summary.flow_engine }, cwd: task.cwd, workspace, taskId: id, batchIds });
        if (!beforePush) {
          this.reconcileWorkspaceFeedbackAuthority(task);
          this.refreshWorkspaceReviewClosure(task);
        }
      }
    } catch (error) {
      this.options.log?.(`任务 ${id} 的责任人闭环待同步：${String(error)}`);
      if (beforePush) throw new TaskControlError("责任人闭环已保存，内核状态待同步，请稍后重试推送");
    }
  }

  private pickDrafts(
    task: TaskState,
    ids?: string[],
    actor?: string,
    allowForeign = false,
    acceptRequirementSubmitted = false,
  ): Annotation[] {
    return pickAnnotationSubmission(this.annotations(task).list(), ids,
      actor, allowForeign, acceptRequirementSubmitted);
  }

  /** 决定卡与“主动送批注”不是同一种提交语义。
   *
   * 页面打开后，批注可能先通过插话通道从 draft 变成 sent；随后提交的
   * 决定仍携带旧 ID。它已经送达，不该重复发送，更不能因此拦住本次新写
   * 的补充说明。存在但已 sent/verified/dropped 的条目幂等跳过；真正不
   * 存在的 ID 仍拒绝，避免把跨任务或损坏的引用静默吞掉。 */
  private pickDecisionDrafts(
    task: TaskState,
    ids: string[],
    actor?: string,
  ): Annotation[] {
    const wanted = new Set(ids);
    const items = this.annotations(task).list();
    const found = new Set(items.map((item) => item.id));
    if ([...wanted].some((id) => !found.has(id))) {
      throw new NotFoundError("有批注不存在，请刷新后重试");
    }
    if (actor && items.some((item) => wanted.has(item.id)
        && item.status === "draft" && item.author !== actor)) {
      throw new AnnotationPermissionError("只能随决定提交自己写的批注");
    }
    return items.filter((item) =>
      pendingReviewAnnotation(item) && wanted.has(item.id)
        && (!actor || item.author === actor));
  }

  /** MR/流水线连接是部署基础设施，管理员页面只读自检、不暴露地址。 */
  private effectivePlatformUrl(): string | undefined {
    return this.options.delivery?.platformUrl;
  }

  private effectiveDefaultRepo(): string | undefined {
    return this.options.host?.repoPath;
  }

  /** 生效的提交信息规范(设置层压部署层)。平台钩子按正则拒收不合规
   * 提交(私有网络实测),这条规矩要在每个会话开场就给——包括修复会话。 */
  private effectiveCommitConvention(): string | undefined {
    const text = this.options.commitConvention;
    const trimmed = String(text ?? "").trim();
    return trimmed || DEFAULT_COMMIT_CONVENTION;
  }

  /** 当前生效的 models.json 同形内容(设置层压部署层)——
   * 下单模型选项和校验共用这一个口径。 */
  private activeModelsJson(): Record<string, unknown> {
    return (this.options.settings?.models().json ?? this.options.modelsJson
      ?? {}) as Record<string, unknown>;
  }

  /** 当前生效的视觉角色。角色必须指向 models.json 中明确声明支持图片
   * 的模型；配置漂移时宁可不暴露 Tool，也不把图片误发给文本模型。 */
  private activeVisionChoice(): VisionModelChoice | undefined {
    const choice = this.options.settings?.models().vision ?? this.options.vision;
    if (!choice?.provider || !choice?.model) return undefined;
    const spec = (this.activeModelsJson() as {
      providers?: Record<string, { models?: Array<{
        id?: string; input?: string[];
      }> }>;
    }).providers?.[choice.provider]?.models?.find((item) =>
      String(item?.id ?? "") === choice.model);
    return Array.isArray(spec?.input) && spec.input.includes("image")
      ? choice : undefined;
  }

  private taskVision(task: TaskState) {
    const choice = this.activeVisionChoice();
    return choice ? {
      choice,
      cacheDir: join(task.summary.workspace, "vision-cache"),
      timeoutMs: 45_000,
    } : undefined;
  }

  /** 管理页的一键实测：系统色块图 → 当前视觉模型角色 → 语义校验。
   * 不创建任务、不读取业务图片、不修改配置。 */
  async testVisionCapability(): Promise<VisionProbeResult> {
    const choice = this.activeVisionChoice();
    if (!choice) {
      return {
        status: "failed",
        provider: this.options.settings?.models().vision?.provider
          ?? this.options.vision?.provider ?? "",
        model: this.options.settings?.models().vision?.model
          ?? this.options.vision?.model ?? "",
        latency_ms: 0,
        error: "图片识别模型未完整配置，或模型未声明支持 image 输入",
      };
    }
    return probeVisionCapability({
      modelsJson: this.activeModelsJson(),
      choice,
      timeoutMs: 45_000,
    });
  }

  /** 发起页只读预匹配；不创建 task id、不写任务现场、不返回正文。 */
  previewLaunchKnowledge(
    input: LaunchKnowledgePreviewInput,
  ): LaunchKnowledgePreview {
    const fixedRepo = this.effectiveDefaultRepo();
    const repositories = fixedRepo && !input.repositories?.some(repository => repository.trim())
      ? [fixedRepo] : input.repositories;
    return previewLaunchKnowledge(this.options.dataDir, { ...input, repositories });
  }

  /** 下单表单的数据源。
   *
   * 口径(用户 2026-08-18 拍板,按私有网络实战定的):
   * - **交付仓必填**,没有"默认仓"这回事——一个部署要服务很多个仓,
   *   默认仓只会让人漏看一眼就把单下错地方;
   * - **模型不给选**:管理员统一配一个,所有人用同一个。选择权留给
   *   人只会制造"为什么他的比我快"的困惑,也让成本不可控;
   * - 交付方式与修复轮预算仍按单可选(前者决定走哪条链,后者是钱);
   *   交付方式的选项**现读内核 flow.json**,前端与本文件都不另抄一份。
   *
   * `model` 字段仍然返回当前生效的那一个——不是给人选,是给界面显示
   * "这单会用谁跑",让人心里有数。 */
  launchOptions(account?: string): {
    /** 当前生效的模型(展示用,下单表单不提供选择;配了个人网关的
     * 成员展示个人网关,ADR-0068)。 */
    model?: { provider: string; model: string };
    /** 当前默认修复轮；缺省仍明确返回平台兜底 20。 */
    repair_rounds?: number;
    repo: ReturnType<typeof launchRepositoryOptions>;
    /** 兼容旧下单客户端读取；AR 在确认交付方案时填写。 */
    ticket: { enabled: boolean; required: boolean };
    baseline: { enabled: boolean; default: string };
    /** 交付方式选项:**现读内核 flow.json**,不在 TS 侧另抄一份。
     * 空数组=读不到内核定义,表单就别摆出选择(下单不预选,卡到时
     * 老老实实问人)。 */
    workflows: Array<
      { key: string; label: string; description?: string;
        steps?: number; acks?: number }>;
    /** 阶段内可组合项与能力偏好，和 Agent 消费的是同一份内核目录。 */
    execution_playbooks: ExecutionPlaybookOption[];
    /** 专业编辑器的精确标准基线；缺席时隐藏定制入口，不影响普通下单。 */
    workflow_standard?: WorkflowStandardSnapshot;
    /** 显式发布的业务模块目录。这里只给下单所需摘要，不含知识正文。 */
    business_modules: Array<{
      id: string;
      name: string;
      description: string;
      owner: string;
      repositories: string[];
      revision: number;
      assets: number;
      knowledge: Array<{
        id: string;
        title: string;
        summary: string;
        when_to_use: string;
        form: "document" | "skill" | "rule" | "example";
        repositories: string[];
        version: number;
      }>;
      updated_at: string;
    }>;
    /** 团队管理的 Skill 形态知识目录；正文不随下单接口返回。 */
    team_skills: HostSkillShelfEntry[];
    /** 服务级缺的配置(管理员去补)。非空=不给下单。 */
    blockers: Array<{ key: string; label: string; where: "admin" | "me" }>;
    /** 本部署要不要这两把个人令牌(由形态决定,见下方注释)。 */
    needs: { git_token: boolean; luban_token: boolean };
  } {
    // 表单要展示的"这单会用谁跑":配了个人网关的成员显示其个人网关
    // 模型(ADR-0068,让位判定见 personalLaneChoice),其余人显示平台
    // 网关现选。仍是展示位,不给选。
    const laneResolved = account ? this.resolvedModels(account) : undefined;
    const active = personalLaneChoice(laneResolved)
      ?? this.activeModelChoice();
    const blockers: Array<
      { key: string; label: string; where: "admin" | "me" }> = [];
    let businessModules: Array<{
      id: string; name: string; description: string; owner: string;
      repositories: string[]; revision: number; assets: number;
      knowledge: Array<{
        id: string; title: string; summary: string; when_to_use: string;
        form: "document" | "skill" | "rule" | "example";
        repositories: string[]; version: number;
      }>;
      updated_at: string;
    }> = [];
    let teamSkills: HostSkillShelfEntry[] = [];
    const workflowCatalogRoot = this.options.host?.kernelRoot
      ?? this.options.workflowCatalogRoot;
    const executionPlaybooks = readExecutionPlaybookOptions(
      workflowCatalogRoot);
    const workflowStandard = readWorkflowStandardSnapshot(
      workflowCatalogRoot);
    try {
      businessModules = listBusinessModules(this.options.dataDir).modules
        .filter((module) => module.status === "active")
        .map((module) => {
          const knowledge = module.assets
            .filter((asset) => asset.status === "published")
            .map((asset) => ({
              id: asset.id,
              title: asset.title,
              summary: asset.summary,
              when_to_use: asset.when_to_use,
              form: asset.form,
              repositories: [...asset.repositories],
              version: asset.version,
            }));
          return {
            id: module.id,
            name: module.name,
            description: module.description,
            owner: module.owner,
            repositories: module.repositories,
            revision: module.revision,
            assets: knowledge.length,
            knowledge,
            updated_at: module.updated_at,
          };
        });
    } catch (error) {
      // 模块知识是可选上下文；目录损坏要告警，但不能让所有人无法下单。
      this.options.log?.(`[business-modules] 下单目录读取失败(fail-open): ${error}`);
    }
    if (this.options.requirementDisabled) {
      blockers.push({ key: "requirement_disabled", where: "admin",
        label: "本部署为问题流专用(--issue-only),需求流程未启用;"
          + "处理问题请前往「问题处理」页" });
    }
    try {
      teamSkills = listHostSkillShelf(this.options.dataDir).skills
        .filter((skill) => skill.loadable
          && skill.nature !== "unclassified");
    } catch (error) {
      this.options.log?.(
        `[team-skills] 下单目录读取失败(fail-open): ${String(error)}`);
    }
    // 每条缺项**只在它真会咬人时才拦**:纯会话形态(不接代码仓)拦
    // Git 令牌毫无道理,没接通知端点拦通知令牌也一样——一刀切的门禁
    // 会把用不上那件东西的部署一起挡在门外。
    if (!active) {
      blockers.push({ key: "model", where: "admin",
        label: "模型网关未配置(管理页 → 模型网关,填写地址、API Key 和模型名称)"
          + ";没有它任何任务都跑不起来" });
    }
    if (this.options.host && !this.effectivePlatformUrl()) {
      blockers.push({ key: "platform", where: "admin",
        label: "交付基础设施未就绪；代码暂时无法交付，请联系部署维护人员检查 MR / 流水线服务" });
    }
    if (this.options.host && this.deliveryPlatformCheck
        && !this.deliveryPlatformCheck.ready) {
      blockers.push({ key: "platform_unhealthy", where: "admin",
        label: `交付平台预检未通过：${this.deliveryPlatformCheck.detail}` });
    }
    if (this.options.host && this.options.deploymentRuntime?.status === "error") {
      blockers.push({ key: "deployment_runtime", where: "admin",
        label: `部署自检未通过：${this.options.deploymentRuntime.detail}` });
    }
    return {
      model: active,
      repair_rounds: this.options.settings?.runtime().repair_rounds
        ?? this.options.delivery?.repairRounds
        ?? DEFAULT_REPAIR_ROUNDS,
      repo: launchRepositoryOptions(this.options.host, this.options.requirementDisabled),
      ticket: { enabled: false, required: false },
      baseline: { enabled: !!this.options.host, default: "master" },
      workflows: workflowChoices(workflowCatalogRoot),
      execution_playbooks: executionPlaybooks,
      workflow_standard: workflowStandard,
      business_modules: businessModules,
      team_skills: teamSkills,
      blockers,
      needs: {
        // 个人令牌该不该要,由部署形态决定(同上:只拦真会咬人的)。
        git_token: !!this.options.host,
        // 假小协作平台不索令牌(没人消费它);切了真端点要求立刻恢复。
        // 判定在 Notifier 里,跟着生效端点走——私有网络 agent 实测在演示
        // 形态被"先配令牌"挡住,那是一道谁也过不去也不必过的假门。
        luban_token: this.options.notifier?.needsPersonalToken() ?? false,
      },
    };
  }

  /** 当前生效的模型:设置层显式配的 > models.json 里的第一个 >
   * 部署参数。**自动兜底那一步是有意的**——管理员贴完 models.json
   * 就能用,不必再手打一遍 provider/model(实测:服务起来后表单是空的,
   * 人不知道还差一步)。 */
  private activeModelChoice(): { provider: string; model: string } | undefined {
    const override = this.options.settings?.models() ?? {};
    const providers = (this.activeModelsJson() as {
      providers?: Record<string, { models?: Array<{ id?: string }> }>;
    }).providers ?? {};
    const firstProvider = Object.keys(providers)[0];
    const provider = override.provider || this.options.provider || firstProvider;
    const listed = (providers[provider ?? ""]?.models ?? [])
      .map((item) => String(item?.id ?? "")).filter(Boolean);
    const model = override.model || listed[0] || this.options.model;
    return provider && model ? { provider, model } : undefined;
  }

  private taskThinkingLevel(task: TaskState): ThinkingLevel {
    const account = task.summary.luban_account;
    return resolveThinkingLevel(account && this.options.personalThinkingLevel?.(account));
  }

  /** 网关解析咽喉(ADR-0039/0068):「settings 压部署参数」的唯一合并点,
   *  会话启动点一律从这拿现场 models.json 与 provider/model,不许再
   *  各自内联一条 fallback 链——散弹式漏站(主会话换了网关、摘要
   *  还走老网关)就是这么来的。operator=任务归属人,按人取其个人
   *  网关(配齐即整体换装);缺席=平台口径。 */
  private resolvedModels(operator?: string): ResolvedModelConfig {
    return resolveModelConfig({
      settings: this.options.settings,
      deployment: {
        modelsJson: this.options.modelsJson,
        provider: this.options.provider,
        model: this.options.model,
        vision: this.options.vision,
      },
      personal: operator
        ? this.options.personalModels?.(operator) : undefined,
      operator,
      log: (message) => this.options.log?.(message),
    });
  }

  /** 本任务会话应用的整套模型配置:任务级 model_choice(下单冻结)>
   *  解析咽喉;个人网关命中时 model_choice 让位,模型以个人网关配置
   *  为准(ADR-0068,承 Beta 旧例)。原九处内联链有两种口味,这里保持
   *  各自等价:
   *  - plain(主会话/预热/摘要起草/prepush/开发助手):字段链到底,
   *    设置层没配就用部署参数,不做 models.json 首项兜底;
   *  - auto(需求修订/整体 Story):沿用 activeModelChoice 的首项
   *    兜底("贴完 models.json 就能用")。 */
  private sessionModels(task: TaskState, flavor: "plain" | "auto" = "plain"):
    ResolvedModelConfig & { choice?: { provider: string; model: string } } {
    const resolved = this.resolvedModels(task.summary.luban_account);
    // 个人网关命中:任务级 model_choice 让位(判定收在 personalLaneChoice,
    // ADR-0068,承 Beta 旧例),模型以个人网关配置为准。
    if (resolved.lane === "personal") {
      return { ...resolved, choice: personalLaneChoice(resolved) };
    }
    const choice = task.summary.model_choice
      ?? (flavor === "auto"
        ? this.activeModelChoice()
        : (resolved.provider && resolved.model
            ? { provider: resolved.provider, model: resolved.model }
            : undefined));
    return { ...resolved, choice };
  }

  async scanRepositorySkills(input: RepositorySkillCatalogInput): Promise<RepositorySkillCatalogResponse> {
    return this.repositoryLaunch.scanSkills(input);
  }

  async probeRepositories(input: RepositoryProbeInput): Promise<RepositoryProbeResponse> {
    return this.repositoryLaunch.probeRepositories(input);
  }

  /** 仓内知识的事实源只有 Git。首次进入 checkout 时把发现到的精确
   * commit/path/digest 固定到任务；MFC 不产生自己的发布版本，也不在
   * 后续会话重新扫描已经被 Agent 修改过的工作区。 */
  private freezeRepositoryNativeSkills(
    task: TaskState,
    materialized: ReturnType<typeof materializeRepositorySkills>,
  ): void {
    if (task.summary.repository_skills !== undefined) return;
    task.summary.repository_skills = materialized.entries
      .map(({ skill }) => ({ ...skill }));
    this.persist(task);
  }

  create(
    requirement: string,
    options: {
      /** 用户明确填写的任务名称：只用于列表/通知/搜索，不替代需求原文。 */
      title?: string;
      account?: string;
      repo?: string;
      repos?: string[];
      lane?: string;
      /** 兼容直接开发和旧客户端传入已有 AR。 */
      ticket?: string;
      /** 旧客户端可按仓库预填 AR；需求分析只校验已填值。 */
      repositoryTickets?: Record<string, string>;
      /** 旧客户端可在多仓发起时按仓库地址预填执行人；新入口统一在
       * 最终交付单元形成后再分配。普通单仓缺席时仍默认为下单人。 */
      repositoryAssignees?: Record<string, string>;
      /** 分析主任务的讨论参与人；不与仓库或交付单元绑定。 */
      collaborators?: string[];
      /** 原位重跑沿用主任务已受邀的参与人:他们在受邀时已核过就绪,
       * 之后个人设置过期与否在他们自己行动时再查;不让别人的令牌过期
       * 挡住主责任人重跑。 */
      collaboratorsTrusted?: boolean;
      /** 基线分支,默认 master(同一次拍板)。 */
      baseline?: string;
      productVersion?: string;
      model?: { provider: string; model: string };
      repairRounds?: number;
      /** 任务级低优先级执行补充；详细需求仍放 requirement。编译进
       * workflow_profile.supplements(v1 execution-profile 已退役)。 */
      taskInstructions?: string;
      /** 仅供原位重跑继承「代码仓约定已解析」的事实。 */
      repositorySupplementResolved?: boolean;
      /** 专业模式提交结构化编辑；普通用户缺席即保持既有 Mae-Flow。 */
      workflowDefinition?: unknown;
      /** 保存的工作流/任务复制由服务端资产路由传入；普通 API 不自报。 */
      workflowSource?: WorkflowSourceRef;
      workflowResolvedAssets?: WorkflowResolvedAsset[];
      /** 仅供原位重跑、跨仓拆单复制已经固定的完整最终方案。 */
      workflowProfile?: WorkflowExecutionProfileV2;
      workflowProfileWarning?: string;
      /** 重跑/拆单从父现场复制已经固定的团队 Skill，而不是重新读货架。 */
      hostSkillSnapshotSourceWorkspace?: string;
      /** 浏览器上传的原始文件名；正文仍由 requirement 统一承载。 */
      requirementDocumentName?: string;
      /** ZIP 材料包已由入口解析并改写为安全相对路径的图片。 */
      requirementBundleName?: string;
      requirementAssets?: RequirementAsset[];
      requirementSources?: RequirementSource[];
      requirementWarnings?: string[];
      /** Chain 拆单内部标记；外部下单绝不设置。子任务 requirement 仍是
       * 原始需求，单元任务书单独落盘，不再拼到长文档末尾。 */
      internalRequirement?: boolean;
      /** 单仓先走分析拆分。下单 API 不再接受它(2026-09-03 用户拍板:
       * 拆不拆是分析的产物,不是下单时的开关);只剩原位重跑沿用旧单事实
       * 这一个来源,Agent 提议拆分走 proposeSplit 在运行中置位。多仓天然
       * 分析,无需设置。 */
      requirementAnalysis?: boolean;
      /** 普通新下单进入工作台后先检视需求原文；人工确认后才正式
       * 进入需求分析。重跑和跨仓拆出的内部任务不重复举卡。 */
      requirementAnalysisConfirmation?: boolean;
      /** Chain 确认后生成的仓库交付任务使用；不暴露给普通 API。 */
      parentTaskId?: string;
      /** 按已确认分工保存的两份任务材料。开发任务说明是执行入口，
       * 整体方案只负责解释上下游；普通下单 API 不接收。 */
      deliveryUnitMaterials?: { chain: string; unit: string };
      blockedBy?: string[];
      /** 交付单元的负责文件面(单仓拆分,Chain 建单内部下传):交付
       * 门禁据此校验越界。普通下单不暴露。 */
      deliveryScope?: { name: string; paths: string[] };
      /** 仅供原位从头重跑：复用已删除的 task-N，并等清理完成后再入队。 */
      reuseTaskId?: string;
      deferQueue?: boolean;
      /** 普通 API 只提交短期目录令牌和所选 id；服务端把它还原为
       * 已验证清单。repositorySkills 只供 Chain 拆单内部透传。 */
      repositorySkillCatalogToken?: string;
      selectedRepositorySkillIds?: string[];
      repositorySkills?: SelectedRepositorySkill[];
      /** 内部复制/旧客户端的精确团队 Skill 清单；普通下单页面不暴露
       * 选择，字段缺席时由服务端按任务范围自动匹配全部。工作流精确
       * 引用的 Skill 会在服务端强制并入。 */
      selectedHostSkillPaths?: string[];
      /** 普通下单只提交正式模块 ID；服务端在创建现场时固定当时的已发布
       * 资产版本与正文快照，浏览器不能自报内容。 */
      selectedBusinessModuleIds?: string[];
      businessModuleId?: string;
      /** 前端首次人工确认并由服务端验过的技术画像；知识旁路字段。 */
      repositoryProfiles?: RepositoryProfile[];
      /** 普通新下单开启：每个仓必须有非空技术画像。内部拆单/
       * 重跑和历史调用不开启，避免倒查老任务。 */
      requireRepositoryProfiles?: boolean;
      /** 发起页服务端预览的有序清单指纹；不一致时拒绝静默换名单。 */
      knowledgePreviewDigest?: string;
      /** 仅供跨仓拆单：从父任务复制已经固定的模块版本与正文。 */
      businessModules?: SelectedBusinessModule[];
      businessModuleSourceWorkspace?: string;
      /** 仅供旧跨仓父任务拆单：旧现场没有 repository_skills 字段时，
       * 子任务必须继续保留 undefined，让物化器走旧版全量加载兼容；
       * 不能与新下单的“明确未选择”空数组混为一谈。 */
      preserveUndefinedRepositorySkills?: boolean;
    } = {},
  ): TaskSummary {
    if (this.options.requirementDisabled) {
      throw new Error(
        "本部署为问题流专用(--issue-only),需求流程未启用;"
        + "处理问题请前往「问题处理」页");
    }
    const explicitTitle = options.title?.trim().replace(/\s+/g, " ") || undefined;
    if (explicitTitle && explicitTitle.length > 80) {
      throw new Error("任务名称不能超过 80 个字符");
    }
    let requirementDocument = requirementDocumentMeta(
      requirement, options.requirementDocumentName,
      options.internalRequirement
        ? MAX_REQUIREMENT_DOCUMENT_BYTES * 2
        : MAX_REQUIREMENT_DOCUMENT_BYTES);
    if (options.requirementBundleName || options.requirementAssets?.length || options.requirementSources?.length) {
      if (!requirementDocument) {
        throw new Error("需求资料必须包含可读取的完整正文");
      }
      requirementDocument = {
        ...requirementDocument,
        ...(options.requirementSources?.length ? { context_mode: "file" as const } : {}),
        bundle_name: options.requirementBundleName,
        assets: options.requirementAssets?.map(
          ({ content: _content, ...asset }) => asset) ?? [],
        sources: options.requirementSources?.map(
          ({ content: _content, ...source }) => source),
        warnings: options.requirementWarnings,
      };
    }
    // 交付方式:选项是内核的领地,现读它的 flow.json 校验
    // (2026-08-18 修正:此前 TS 侧自造"快速/慢速",与内核的
    // full/hotfix/tweak/review 对不上,预选永远匹配不上内核举的卡,
    // 用户下单答过一次、页面上还要再答一次)。读不到内核定义时不校验
    // ——宁可放行也不拿一套猜出来的选项挡人。
    const workflowCatalogRoot = this.options.host?.kernelRoot
      ?? this.options.workflowCatalogRoot;
    const workflowCatalog = workflowChoices(workflowCatalogRoot);
    const laneChoices = workflowCatalog.map((item) => item.label);
    const requestedLane = options.lane?.trim() || undefined;
    if (requestedLane !== undefined && laneChoices.length
        && !laneChoices.includes(requestedLane)) {
      throw new Error(
        `交付方式只能是 ${laneChoices.join("/")},收到: ${requestedLane}`);
    }
    // 历史客户端可预填已有 AR。正式下单允许先分析，确认交付单元时再收齐。
    const legacyTicket = options.ticket?.trim() ? assertSafeTicketSegment(options.ticket) : undefined;
    if (legacyTicket && /\s/.test(legacyTicket)) {
      throw new Error("单号不能含空白字符");
    }
    const baseline = (resolveProductBranch(this.options.dataDir, options.productVersion, options.baseline) ?? "").trim()
      || (this.options.host ? "master" : undefined);
    if (baseline && /\s/.test(baseline)) {
      throw new Error("基线分支不能含空白字符");
    }
    const requestedRepo = options.repo?.trim()
      || (options.requirementAnalysisConfirmation ? this.effectiveDefaultRepo() : undefined);
    const repositories = (options.repos ?? [])
      .map((item) => String(item).trim()).filter(Boolean)
      .filter((item, index, all) => all.indexOf(item) === index);
    if (!repositories.length && requestedRepo) repositories.push(requestedRepo);
    const analysisParent = !options.parentTaskId
      && (repositories.length > 1 || options.requirementAnalysis === true
        || (options.requirementAnalysisConfirmation === true && repositories.length === 1));
    const repositoryTickets = new Map<string, string>();
    if (options.repositoryTickets !== undefined) {
      for (const [rawRepository, rawTicket] of Object.entries(
          options.repositoryTickets)) {
        const repository = rawRepository.trim();
        const current = String(rawTicket).trim();
        if (!current && analysisParent) continue;
        if (!repositories.includes(repository)) {
          throw new Error(`逐仓单号对应了本任务之外的代码仓：${repository}`);
        }
        if (!current) {
          throw new Error(`请填写代码仓 ${repository} 对应的 AR 单号`);
        }
        if (/\s/.test(current)) {
          throw new Error(`代码仓 ${repository} 的 AR 单号不能含空白字符`);
        }
        repositoryTickets.set(repository, assertSafeTicketSegment(current));
      }
      const missing = !analysisParent && repositories.find((repository) =>
        !repositoryTickets.has(repository));
      if (missing) {
        throw new Error(`请填写代码仓 ${missing} 对应的 AR 单号`);
      }
    } else if (legacyTicket) {
      repositories.forEach((repository) =>
        repositoryTickets.set(repository, legacyTicket));
    }
    const ticket = (repositories.length && repositoryTickets.size === repositories.length
      ? repositoryTickets.get(repositories[0]) : undefined) ?? legacyTicket;
    if (!ticket && repositories.length && !analysisParent && this.options.host && !this.options.host.repoPath) {
      throw new Error("请填写每个代码仓对应的 AR 单号——分支名和提交信息都要用它");
    }
    const repositoryAssignees = new Map<string, string>();
    if (options.repositoryAssignees !== undefined) {
      for (const [rawRepository, rawAccount] of Object.entries(
          options.repositoryAssignees)) {
        const repository = rawRepository.trim();
        if (!repositories.includes(repository)) {
          throw new Error(`逐仓责任人对应了本任务之外的代码仓：${repository}`);
        }
        const account = String(rawAccount).trim();
        if (!account) throw new Error(`请为代码仓 ${repository} 选择责任人`);
        const readiness = this.options.collaborationAssigneeReadiness?.(account);
        if (readiness && !readiness.ready) {
          throw new Error(
            `代码仓 ${repository} 的责任人 ${account} 不可委派：`
            + readiness.missing.join("、"));
        }
        repositoryAssignees.set(repository, account);
      }
      const missing = repositories.find((repository) =>
        !repositoryAssignees.has(repository));
      if (missing) throw new Error(`请为代码仓 ${missing} 选择责任人`);
    } else if (options.account && !analysisParent) {
      repositories.forEach((repository) =>
        repositoryAssignees.set(repository, options.account!));
    }
    if (repositories.length === 1 && options.account
        && options.repositoryAssignees !== undefined
        && repositoryAssignees.get(repositories[0]) !== options.account) {
      throw new Error("单仓任务责任人必须是当前下单人；多仓任务才支持逐仓分工");
    }
    const collaborators = [...new Set((options.collaborators ?? [])
      .map((account) => String(account).trim())
      .filter((account) => account && account !== options.account))];
    if (collaborators.length && !analysisParent && !options.collaboratorsTrusted) {
      throw new Error("只有先分析再拆分的主任务可以邀请讨论参与人");
    }
    if (collaborators.length > 20) {
      throw new Error("一个主任务最多邀请 20 位讨论参与人");
    }
    for (const account of options.collaboratorsTrusted ? [] : collaborators) {
      const readiness = this.options.collaborationAssigneeReadiness?.(account);
      if (readiness && !readiness.ready) {
        throw new Error(
          `${account} 的个人设置尚未就绪：${readiness.missing.join("、")}`,
        );
      }
    }
    // 同仓并行不允许共用 AR，不能靠换责任人绕过。内部拆单允许串行复用，
    // 调度与提前开始时还会按实际依赖关系复核。不同仓不占用彼此的单号。
    if (ticket && !options.internalRequirement) {
      const duplicate = [...this.tasks.values()].find((existing) => {
        const summary = existing.summary;
        if (["completed", "failed", "canceled"].includes(summary.status)) {
          return false;
        }
        if ((summary.ticket ?? "") !== ticket) return false;
        const existingRepositories = [...new Set([
          ...(summary.repositories ?? []),
          ...(summary.repo_url ? [summary.repo_url] : []),
        ].map((item) => String(item).trim()).filter(Boolean))];
        return existingRepositories.length === 0 || repositories.length === 0
          || existingRepositories.some((repository) =>
            repositories.some(candidate => repositoryIdentity(candidate) === repositoryIdentity(repository)));
      });
      if (duplicate) {
        throw new TaskControlError(
          `单号 ${ticket} 已有在途任务 ${duplicate.summary.id}`
          + `(状态 ${duplicate.summary.status})。同仓并行任务不能使用相同 AR，以免同名分支或交付记录混淆`
          + "；请更换单号，或在旧任务上继续(重跑/答卡)，或先取消"
          + "它再重新发起");
      }
    }
    const repo = repositories[0];
    // 交付仓必填(用户 2026-08-18 拍板:没有"默认仓"这回事)。一个
    // 部署要服务很多个仓,兜底一个默认值只会让人漏看一眼就把单下错
    // 地方——宁可当场拒绝,也不替人猜他要交到哪儿。
    // 唯一豁免:部署显式用 `--repo` 钉死了单仓(演示/试跑/测试的
    // harness 形态,那是命令行不是产品面)。生产按 `--kernel-mode`
    // 不带 `--repo` 起,于是每单都必须写明。
    if (!repo && this.options.host && !this.options.host.repoPath) {
      throw new Error(
        "请填写交付代码仓——本部署不设默认仓,每单都要写明交到哪个仓");
    }
    for (const candidate of repositories) {
      if (!this.options.host) {
        throw new Error("本部署未接内核模式,任务不克隆代码仓");
      }
      // SSH、明文 userinfo 与控制字符的口径同时服务任务创建和 Skill
      // 目录扫描，不能让“能列出、却注定无法交付”的仓进入下一步。
      validateRepositoryAddress(candidate);
    }
    // 钉死单仓部署(serve --repo/假平台,repoPinned)不接受逐单仓:
    // 任务会克隆用户填的地址、把分支推到那里,而交付平台盯的是部署仓
    // ——推送与 MR 各查各的,走到最后一步才 MR 400,整单白烧
    // (e2e-picky-20260830 实锤,MFC-004/024)。与部署仓相同的写法
    // 放行;直接构造 TaskService 的测试/试跑不置 repoPinned,不受限。
    const pinnedRepo = this.options.host?.repoPinned
      ? this.options.host.repoPath : undefined;
    if (pinnedRepo && repositories.length && !options.internalRequirement) {
      const normalize = (value: string) =>
        /^(https?|ssh|git):\/\//i.test(value) ? value : resolve(value);
      const pinnedNormalized = normalize(pinnedRepo);
      const mismatched = repositories.filter((candidate) =>
        normalize(candidate) !== pinnedNormalized);
      if (mismatched.length) {
        throw new Error(
          `本部署已用固定交付仓启动,不接受逐单代码仓(${mismatched[0]})。`
          + "留空即使用部署仓;需要逐单交付请以 --kernel-mode(不带 --repo)部署");
      }
    }
    if (options.model) {
      // 下单不再给选模型(用户拍板:管理员统一配一个)。这条通路留给
      // 试跑器/测试显式指定,仍然当场校验存在性——选了不存在的模型,
      // 晚到会话启动才炸是坑人。
      const providers = (this.activeModelsJson() as {
        providers?: Record<string, { models?: Array<{ id?: string }> }>;
      }).providers ?? {};
      const listed = (providers[options.model.provider]?.models ?? [])
        .map((item) => String(item?.id ?? ""));
      if (!listed.includes(options.model.model)) {
        throw new Error(
          `没有模型 ${options.model.provider}/${options.model.model}`);
      }
    }
    if (options.repairRounds !== undefined
        && (!Number.isFinite(options.repairRounds)
            || options.repairRounds < 0)) {
      throw new Error("修复轮预算必须是 ≥0 的数字");
    }
    // 先校验再分配 task id，避免一个超长输入白白消耗任务序号。
    const taskInstructions = normalizeTaskExecutionInstructions(
      options.taskInstructions);
    const directResources = options.repositorySkills !== undefined;
    const explicitCatalogSelection = options.repositorySkillCatalogToken !== undefined
      || options.selectedRepositorySkillIds !== undefined;
    const selectedResources = !options.preserveUndefinedRepositorySkills
        && !directResources && explicitCatalogSelection
      ? this.repositoryLaunch.selectedResourcesFromCatalog({
          catalogToken: options.repositorySkillCatalogToken,
          selectedSkillIds: options.selectedRepositorySkillIds,
          repositories,
          baseline,
          account: options.account,
        })
      : undefined;
    const repositorySkills = options.preserveUndefinedRepositorySkills
      ? undefined
      : directResources
        ? (options.repositorySkills ?? []).map((skill) => {
            if (!repositories.includes(skill.repository)
                || !validRepositorySkillPath(skill.relative_path)) {
              throw new Error(`仓内 Skill ${skill.name} 不属于本任务代码仓`);
            }
            return { ...skill };
          })
      : selectedResources?.skills;
    if ((repositorySkills?.length ?? 0) > 20) {
      throw new Error("每个任务最多选择 20 个仓内 Skill");
    }
    // 画像必须在知识预览和 task id 分配前定格：同一份输入同时决定
    // 团队 Skill 和任务台账；被拒的新单也不应留下空现场。
    let repositoryProfiles = options.repositoryProfiles ?? [];
    if (options.repositoryProfiles === undefined && repositories.length) {
      try {
        repositoryProfiles = resolveRepositoryProfiles(
          this.options.dataDir, repositories)
          .flatMap((item) => item.profile ? [{ ...item.profile }] : []);
      } catch (error) {
        if (options.requireRepositoryProfiles) {
          throw new Error(
            "仓库技术画像暂时无法读取，请在发起页重新选择：" + String(error));
        }
        this.options.log?.(
          "[repository-profiles] 读取失败，已退化为按仓库匹配"
          + "（不影响旧流程）：" + String(error));
      }
    }
    if (options.requireRepositoryProfiles && repositories.length) {
      repositoryProfiles = requireRepositoryProfiles(
        repositories, repositoryProfiles, this.options.dataDir);
    }
    repositoryProfiles = repositoryProfiles.map((profile) => ({
      ...profile, technologies: [...profile.technologies],
    }));
    if (options.workflowDefinition !== undefined && !options.workflowProfile
        && !options.hostSkillSnapshotSourceWorkspace) {
      requireTechnologyStacks(this.options.dataDir,
        normalizeWorkflowDefinition(options.workflowDefinition).applicability.technologies);
    }
    const profileTechnologies = [...new Set(repositoryProfiles
      .flatMap((profile) => profile.technologies))];
    const effectiveKnowledgeSelections = effectiveLaunchKnowledgeSelections({
      selectedBusinessModuleIds: options.selectedBusinessModuleIds,
      workflowDefinition: !options.workflowProfile
        ? options.workflowDefinition : undefined,
    });
    const workflowSelections = effectiveKnowledgeSelections.workflow;
    const selectedBusinessModuleIds =
      effectiveKnowledgeSelections.businessModuleIds;
    let expectedKnowledgePreview:
      ReturnType<typeof previewLaunchKnowledge> | undefined;
    if (options.knowledgePreviewDigest) {
      const currentPreview = previewLaunchKnowledge(this.options.dataDir, {
        repositories,
        selectedBusinessModuleIds: options.selectedBusinessModuleIds,
        selectedHostSkillPaths: options.selectedHostSkillPaths,
        repositoryProfiles,
        workflowDefinition: !options.workflowProfile
          ? options.workflowDefinition : undefined,
      });
      if (!currentPreview.complete) {
        throw new Error("发起前知识清单暂时无法完整核对，请稍后重试");
      }
      if (currentPreview.selection_digest !== options.knowledgePreviewDigest) {
        throw new Error("发起前知识清单已变化，请核对更新后的清单再发起");
      }
      expectedKnowledgePreview = currentPreview;
    }
    const id = options.reuseTaskId ?? this.allocateTaskId();
    if (options.reuseTaskId && (!/^task-\d+$/.test(id)
        || this.tasks.has(id) || existsSync(join(this.options.dataDir, id)))) {
      throw new TaskControlError(`任务 ${id} 不能安全地原位重建`);
    }
    const businessModule = options.businessModuleId ? this.requireBusinessModule(options.businessModuleId) : undefined;
    if (businessModule && options.parentTaskId) throw new TaskControlError("子任务统一使用主任务所属业务模块");
    const workspace = join(this.options.dataDir, id);
    let workflowProfileWarning = options.workflowProfileWarning;
    let workflowProfile = options.workflowProfile
      ? structuredClone(options.workflowProfile) : undefined;
    mkdirSync(workspace, { recursive: true });
    if (options.requirementAssets?.length) {
      storeRequirementAssets(workspace, options.requirementAssets);
    }
    if (options.requirementSources?.length) {
      storeRequirementSources(workspace, options.requirementSources);
    }
    let issueEnvironments: IssueEnvironmentRef[] = [];
    let businessModules: SelectedBusinessModule[] = [];
    let teamSkills: HostSkillShelfEntry[] = [];
    let hostSkillSnapshotWarnings: string[] = [];
    try {
      if (options.deliveryUnitMaterials) {
        if (!options.parentTaskId) {
          throw new Error("只有拆分后的子任务可以携带单元任务书");
        }
        publishDeliveryDocument(workspace, DELIVERY_CHAIN, options.deliveryUnitMaterials.chain);
        publishDeliveryDocument(workspace, DELIVERY_UNIT, options.deliveryUnitMaterials.unit);
      }
      if (options.businessModules !== undefined) {
        if (!options.businessModuleSourceWorkspace) {
          throw new Error("复制业务模块快照时缺少父任务现场");
        }
        businessModules = copyBusinessModuleSnapshots({
          selected: options.businessModules,
          sourceTaskWorkspace: options.businessModuleSourceWorkspace,
          targetTaskWorkspace: workspace,
          repositories,
        });
      } else {
        businessModules = snapshotBusinessModules({
          dataDir: this.options.dataDir,
          taskWorkspace: workspace,
          moduleIds: selectedBusinessModuleIds,
          repositories,
        });
      }
      const hostSkillSnapshotRoot = join(workspace, "host-skill-snapshot");
      mkdirSync(hostSkillSnapshotRoot, { recursive: true, mode: 0o750 });
      const hostSkillSourceRoot = options.hostSkillSnapshotSourceWorkspace
        ? join(options.hostSkillSnapshotSourceWorkspace, "host-skill-snapshot")
        : join(this.options.dataDir, "skills");
      let selectedHostSkillPaths = options.selectedHostSkillPaths === undefined
          && workflowSelections.teamSkillIds.length === 0
        ? undefined : [...new Set((options.selectedHostSkillPaths ?? [])
          .map((item) => String(item).trim()).filter(Boolean))];
      // 专业工作流是用户明确编排，引用的团队 Skill 不能被普通清单里的
      // 一次取消勾选悄悄拿掉；核心流程仍不依赖任何知识资产。
      if (selectedHostSkillPaths && workflowSelections.teamSkillIds.length
          && !options.hostSkillSnapshotSourceWorkspace) {
        try {
          const shelf = listHostSkillShelf(this.options.dataDir);
          const required = shelf.skills.filter((skill) =>
            workflowSelections.teamSkillIds.includes(
              (skill.source_path ?? skill.path).split("/")[0]))
            .map((skill) => skill.path);
          selectedHostSkillPaths = [...new Set([
            ...selectedHostSkillPaths, ...required,
          ])];
        } catch (error) {
          this.options.log?.(
            `[host-skill-snapshot] 工作流团队 Skill 目录解析失败(fail-open): ${String(error)}`);
        }
      }
      const hostSkillSnapshot = materializeHostSkills({ moduleDataDir: this.options.dataDir,
        sourceRoot: hostSkillSourceRoot,
        workspaceRoot: workspace,
        snapshotRoot: hostSkillSnapshotRoot,
        selectedSourcePaths: options.hostSkillSnapshotSourceWorkspace
          ? undefined : selectedHostSkillPaths,
        // 新任务自动匹配并固定版本。新跨仓子任务复制父快照时仍按该
        // 子仓画像收窄，避免 C++ 单元带入 Java Skill；无画像的旧任务
        // 保留原来的整份复制语义。
        context: !options.hostSkillSnapshotSourceWorkspace
            || profileTechnologies.length > 0 ? {
          repositories, technologies: profileTechnologies,
          businessModuleIds: businessModules.map((module) => module.id),
        } : undefined,
      });
      hostSkillSnapshotWarnings = hostSkillSnapshot.warnings;
      try {
        teamSkills = listHostSkillShelfRoot(hostSkillSnapshotRoot).skills;
      } catch (error) {
        hostSkillSnapshotWarnings.push(`团队 Skill 清单读取失败：${String(error)}`);
      }
      for (const warning of hostSkillSnapshotWarnings) {
        this.options.log?.(
          `[host-skill-snapshot] 任务 ${id}: ${warning}`);
      }
      if (expectedKnowledgePreview) {
        const expectedBusiness = expectedKnowledgePreview.business_knowledge
          .map((item) => ({
            module_id: item.module_id,
            module_revision: item.module_revision,
            id: item.id,
            version: item.version,
            digest: item.digest,
          }));
        const actualBusiness = businessModules.flatMap((module) =>
          module.assets.map((asset) => ({
            module_id: module.id,
            module_revision: module.revision,
            id: asset.id,
            version: asset.version,
            digest: asset.digest,
          })));
        const expectedSkills = expectedKnowledgePreview.team_skills
          .map((item) => ({
            path: item.path,
            digest: item.digest,
            package_digest: item.package_digest,
          }));
        const actualSkills = teamSkills.map((item) => ({
          path: item.source_path ?? item.path,
          digest: item.digest,
          package_digest: item.package_digest,
        }));
        if (JSON.stringify({ business: actualBusiness,
          skills: actualSkills })
            !== JSON.stringify({ business: expectedBusiness,
              skills: expectedSkills })) {
          throw new Error(
            "发起前知识清单未能按核对版本完整固定，请重新核对后再发起");
        }
      }
      storeRequirementDocument(workspace, requirement, requirementDocument);
    } catch (error) {
      removeTaskTree(workspace);
      throw error;
    }
    if (!workflowProfile && options.workflowDefinition !== undefined) {
      const standard = readWorkflowStandardSnapshot(
        workflowCatalogRoot);
      if (!standard) {
        workflowProfileWarning = [
          workflowProfileWarning,
          "工作流标准目录暂不可读，已采用既有 Mae-Flow 默认流程；本次定制未生效",
        ].filter(Boolean).join("；");
      } else {
        workflowProfile = compileWorkflow({
          baseSnapshot: standard,
          definition: options.workflowDefinition,
          source: options.workflowSource ?? { kind: "task", id },
          resolvedAssets: options.workflowResolvedAssets
            ?? resolveWorkflowAssets({
              definition: options.workflowDefinition,
              dataDir: this.options.dataDir,
              repositories,
              technologies: profileTechnologies,
              businessModules,
              repositorySkills,
              hostSkillSnapshotRoot: join(workspace, "host-skill-snapshot"),
            }),
        });
      }
    }
    // 文字建议层(任务补充+团队约定)并入定格方案;没选工作流也一样
    // ——产出 supplement-only 档,内核只认这一个文件(v1 退役)。
    // 原位重跑/拆单传入的 workflowProfile 已带 supplements,不重复叠。
    if (!options.workflowProfile) {
      const supplements = buildTaskSupplements(
        id, taskInstructions,
        this.options.settings?.executionPolicy().team_instructions);
      if (supplements.length) {
        workflowProfile = withWorkflowSupplements(
          workflowProfile, supplements);
      }
    }
    const flow_engine = isTsRequirementFlowEnabled() ? "ts" : "python";
    const summary: TaskSummary = {
      id, flow_engine, agent_engine: defaultTaskAgentEngine(flow_engine),
      // 旧调用方/历史兼容仍可从首行生成；产品下单界面会明确收任务名称，
      // 不再让用户输入的长需求文档悄悄承担标题职责。
      title: explicitTitle ?? taskTitle(requirement),
      requirement,
      requirement_document: requirementDocument,
      status: "queued",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      last_progress_at: new Date().toISOString(),
      workspace,
      luban_account: options.account || undefined,
      collaborators: collaborators.length ? collaborators : undefined,
      repo_url: repo,
      repositories: repositories.length ? repositories : undefined,
      repository_profiles: repositories.length
        ? repositoryProfiles
          .filter((profile) => repositories.some((repository) =>
            repository.replace(/\/+$/, "").replace(/\.git$/i, "").toLowerCase()
            === profile.repository.replace(/\/+$/, "").replace(/\.git$/i, "").toLowerCase()))
        : undefined,
      repository_skills: repositorySkills,
      team_skills: teamSkills.length ? teamSkills : undefined,
      business_modules: businessModules.length ? businessModules : undefined,
      business_module: businessModule,
      business_module_history: businessModule ? [{ at: new Date().toISOString(), by: options.account ?? "本地部署", to: businessModule }] : undefined,
      requirement_graph: repositories.length
        ? {
            stage: analysisParent ? "analysis" : "confirmed",
            // 这里只是让分析开始前能展示候选仓、邀请参与人，不是 Agent
            // 产出的交付图。确认入口必须等 requirement-graph.json 被成功
            // 解析后看到 ready，绝不能拿这份一仓一节点的占位数据建任务。
            projection_state: analysisParent ? "pending" : "ready",
            ...(analysisParent ? { sync_required: true } : {}),
            repositories: repositories.map((url, index) => ({
              id: `repo-${index + 1}`,
              name: basename(url).replace(/\.git$/, "") || `仓库 ${index + 1}`,
              url,
              ticket: repositoryTickets.get(url) ?? ticket,
              assignee: repositoryAssignees.get(url),
            })),
            dependencies: [],
          }
        : undefined,
      parent_task_id: options.parentTaskId,
      ...(analysisParent
        ? { requirement_analysis_requested: true } : {}),
      ...(options.requirementAnalysisConfirmation === true
          && !options.parentTaskId && !options.internalRequirement
          && !options.reuseTaskId
        ? { requirement_analysis_confirmation_required: true } : {}),
      blocked_by: options.blockedBy?.length ? [...options.blockedBy] : undefined,
      ...(options.deliveryScope?.paths.length
        ? { delivery_scope: {
            name: options.deliveryScope.name,
            paths: [...options.deliveryScope.paths],
          } }
        : {}),
      // 用户拍板:交付方式下单就定,不让 agent 再问一遍。默认取内核
      // 选项里的第一项(通常是"完整开发"),读不到内核就不预选。
      lane: requestedLane ?? laneChoices[0],
      ticket,
      baseline,
      product_version: options.productVersion,
      model_choice: options.model,
      repair_rounds: options.repairRounds,
      repository_supplement_resolved: options.repositorySupplementResolved,
      workflow_profile: workflowProfile,
      workflow_profile_warning: workflowProfileWarning,
      host_skills_pinned: true,
      host_skill_snapshot_warnings: hostSkillSnapshotWarnings.length
        ? hostSkillSnapshotWarnings : undefined,
    };
    const runtimeRepairRounds =
      this.options.settings?.runtime().repair_rounds;
    const deploymentRepairRounds = this.options.delivery?.repairRounds;
    const effectiveRepairRounds = options.repairRounds
      ?? runtimeRepairRounds ?? deploymentRepairRounds
      ?? DEFAULT_REPAIR_ROUNDS;
    const creationOrigin = options.parentTaskId
      ? "cross_repository_child"
      : options.reuseTaskId ? "rerun_from_start" : "user_request";
    const repairRoundSource = options.repairRounds !== undefined
      ? options.parentTaskId ? "parent_task"
        : options.reuseTaskId ? "rerun_snapshot" : "task_request"
      : runtimeRepairRounds !== undefined ? "runtime_setting"
        : deploymentRepairRounds !== undefined ? "deployment"
          : "platform_default";
    // 下单审计记录“输入事实 + 最终采用值 + 来源”，尤其不能只留一个
    // repair_rounds=0 让事后的人猜究竟是用户本单填写、团队设置，还是
    // 跨仓父任务传下来的。需求和执行补充的全文已经在 task.json/定格
    // profile 中，只在公共日志写长度与指纹，避免大段业务内容刷日志。
    const creationAudit = {
      schema: "mae-flow-task-creation-audit/1",
      event: "task_created",
      recorded_at: summary.created_at,
      task_id: id,
      origin: creationOrigin,
      parent_task_id: options.parentTaskId ?? null,
      task_record: "task.json",
      request: {
        title: explicitTitle ?? null,
        account: options.account?.trim() || null,
        requirement: {
          bytes: Buffer.byteLength(requirement, "utf-8"),
          sha256: createHash("sha256").update(requirement).digest("hex"),
          document_name: requirementDocument?.name ?? null,
          bundle_name: requirementDocument?.bundle_name ?? null,
          asset_count: requirementDocument?.assets?.length ?? 0,
        },
        repositories: repositories.map((repository) => ({
          url: repository,
          ticket: repositoryTickets.get(repository) ?? null,
          assignee: repositoryAssignees.get(repository) ?? null,
        })),
        lane: requestedLane ?? null,
        ticket: legacyTicket ?? null,
        baseline: baseline ?? null,
        product_version: options.productVersion ?? null,
        model: options.model ?? null,
        repair_rounds: {
          provided: options.repairRounds !== undefined,
          value: options.repairRounds ?? null,
        },
        requirement_analysis: analysisParent,
        collaborators: collaborators.length ? collaborators : null,
        task_instructions: taskInstructions ? {
          bytes: Buffer.byteLength(taskInstructions, "utf-8"),
          sha256: createHash("sha256").update(taskInstructions).digest("hex"),
        } : null,
        knowledge_preview_digest: options.knowledgePreviewDigest ?? null,
        selected_business_module_ids:
          options.selectedBusinessModuleIds ?? null,
        selected_repository_skill_ids:
          options.selectedRepositorySkillIds ?? null,
        selected_team_skill_paths: options.selectedHostSkillPaths ?? null,
        workflow_source: options.workflowSource ?? null,
      },
      effective: {
        title: summary.title,
        account: summary.luban_account ?? null,
        repositories: summary.repositories ?? [],
        lane: summary.lane ?? null,
        ticket: summary.ticket ?? null,
        baseline: summary.baseline ?? null,
        model: summary.model_choice ?? this.activeModelChoice() ?? null,
        repair_rounds: {
          value: effectiveRepairRounds,
          source: repairRoundSource,
          disabled: effectiveRepairRounds === 0,
          unlimited: false,
        },
        requirement_graph_stage: summary.requirement_graph?.stage ?? null,
        workflow: workflowProfile ? {
          source: workflowProfile.source,
          revision: workflowProfile.revision,
          diagnostics: workflowProfile.diagnostics.map((item) => item.code),
          warning: workflowProfileWarning ?? null,
        } : { source: { kind: "platform", id: "default" },
          revision: null, diagnostics: [], warning: workflowProfileWarning ?? null },
        repository_profiles: (summary.repository_profiles ?? []).map((profile) => ({
          repository: profile.repository,
          technologies: profile.technologies,
          confirmed: profile.confirmed,
        })),
        repository_skills: (repositorySkills ?? []).map((skill) => ({
          id: skill.id,
          repository: skill.repository,
          revision: skill.revision,
          path: skill.relative_path,
          digest: skill.digest,
        })),
        team_skills: teamSkills.map((skill) => ({
          name: skill.name,
          path: skill.source_path ?? skill.path,
          nature: skill.nature,
          digest: skill.digest,
          package_digest: skill.package_digest,
        })),
        business_modules: businessModules.map((module) => ({
          id: module.id,
          revision: module.revision,
          assets: module.assets.map((asset) => ({
            id: asset.id, version: asset.version, digest: asset.digest,
          })),
        })),
      },
    };
    const task: TaskState = {
      summary,
      tokenUsage: emptyTokenUsageState(),
      humanGate: new HumanGate(join(workspace, "waiting.json")),
      lastPersistedStatus: summary.status,
      controlEpoch: 0,
    };
    this.tasks.set(id, task);
    if (summary.requirement_analysis_confirmation_required) {
      this.openRequirementAnalysisConfirmation(task);
    }
    try {
      this.persist(task);
      recordTaskCreationAudit(task, creationAudit, this.options.log);
    } catch (error) {
      // 任务事实落不了盘就不能留下半个现场:没有 task.json 的工作区
      // 谁也回收不了。这里必须走 removeTaskTree——知识与 Skill 快照
      // 是只读的,裸 rmSync 会 ENOTEMPTY(见该函数头注释),回滚二次
      // 抛错反而把真正的落盘错误盖掉。
      this.tasks.delete(id);
      removeTaskTree(workspace);
      throw error;
    }
    if (summary.parent_task_id) this.syncCrossRepositoryUpdates(task);
    if (summary.requirement_analysis_confirmation_required) {
      this.notifyWaiting(task);
    } else if (!options.deferQueue) {
      this.queue.push(id);
      this.bypass(undefined, "任务泵", this.pump());
    }
    return { ...summary };
  }

  private allocateTaskId(): string {
    this.counter += 1;
    try {
      this.persistTaskSequence();
    } catch (error) {
      this.counter -= 1;
      throw error;
    }
    return `task-${this.counter}`;
  }

  private persistTaskSequence(): void {
    mkdirSync(this.options.dataDir, { recursive: true });
    const path = join(this.options.dataDir, ".task-sequence");
    const temporary = `${path}.tmp`;
    try {
      writeFileSync(temporary, `${this.counter}\n`, {
        encoding: "utf-8",
        mode: 0o600,
      });
      chmodSync(temporary, 0o600);
      renameSync(temporary, path);
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    }
  }

  private writeTaskState(task: TaskState, strict = false): boolean {
    if (this.tasks.has(task.summary.id) && this.tasks.get(task.summary.id) !== task) return false;
    try {
      const path = join(task.summary.workspace, "task.json");
      writeFileSync(path + ".tmp", JSON.stringify({
        summary: task.summary,
        cwd: task.cwd,
        mission: task.mission,
        assistant_handoff: task.pendingAssistantHandoff,
        pending_main_steers: savePendingMainSteers(task),
        queued_interventions: task.queuedInterventions,
        pending_decision_knowledge: task.pendingDecisionKnowledge,
        pending_resume_waiting_id: task.pendingResume?.waiting_id,
        applied_developer_intervention_id:
          task.appliedDeveloperInterventionId,
        obsolete_developer_waiting: task.obsoleteDeveloperWaiting,
        token_usage_state: task.tokenUsage,
        notify_record: task.notifyRecord,
      }, null, 1));
      // 状态权威文件耐久写(票 #163):tmp 内容 fsync 后再 rename——
      // 硬断电最坏退回上一版,不再是全零块。代价 3.2ms/次,可忽略。
      {
        const fd = openSync(path + ".tmp", "r");
        try {
          fsyncSync(fd);
        } finally {
          closeSync(fd);
        }
      }
      renameSync(path + ".tmp", path);
      return true;
    } catch (error) {
      this.options.log?.(`任务 ${task.summary.id} 落盘失败: ${String(error)}`);
      if (strict) {
        throw new TaskControlError(
          `任务现场未能可靠落盘，已停止本次交还，可直接重试：${String(error)}`,
        );
      }
      return false;
    }
  }

  private recordTaskTokenUsage(
    task: TaskState,
    sample: ModelTokenUsageSample,
  ): void {
    if (this.shuttingDown) return;
    task.tokenUsage = recordTokenUsage(task.tokenUsage, sample);
    // Token 流量不是阶段推进，不能刷新 updated_at / 卡点时钟。
    this.writeTaskState(task);
  }

  /** 子任务的状态变化必须回写主任务。取消表示这部分工作不再需要；
   * 其余范围全部完成后主任务收口，不能把取消项写成已交付。 */
  private reconcileRequirementParent(parent: TaskState, recoverLinks = false): void {
    const { status, requirement_graph: graph } = parent.summary;
    if (status === "canceled" || status === "failed"
        || (status !== "coordinating" && !this.isRequirementAnalysis(parent))) return;
    // 已交给子任务的历史主单可能被展示投影覆盖，丢掉 stage/task_id。
    // 从真实父子关系恢复，不能要求人重新审批，也不能按同仓/同 AR 猜。
    const hasPlan = !!graph?.repositories.length
      && (graph.stage === "confirmed" || (recoverLinks && ["coordinating", "completed"].includes(status)));
    if (!hasPlan && status !== "coordinating") return;
    const actualChildren = [...this.tasks.values()].filter((child) =>
      child.summary.parent_task_id === parent.summary.id);
    if (status === "coordinating" && !actualChildren.length) {
      parent.summary.status = "failed";
      parent.summary.detail = "未找到子任务记录，主任务无法继续。";
      parent.summary.waiting = undefined;
      this.persist(parent, false, false);
      return;
    }
    if (!hasPlan) return;
    const used = new Set(graph.repositories.map((node) => node.task_id).filter(Boolean));
    let repaired = false;
    for (const node of graph.repositories) {
      // 恢复关联只在重启读完全部任务后进行，不能拿加载到一半的候选集匹配。
      if (!recoverLinks || node.task_id) continue;
      const sameRepository = actualChildren.filter((child) =>
        !used.has(child.summary.id) && child.summary.repo_url === node.url);
      const label = node.scope?.name ?? node.name;
      const candidates = graph.repositories.filter((other) => other.url === node.url).length === 1
        ? sameRepository : sameRepository.filter((child) => {
          // 同仓多单元只认创建时随任务保存的任务书；标题/单号可以改，
          // 不能用它们猜测模块归属。旧材料缺失时保留现场，不误收口。
          try {
            const heading = readDeliverySeed(child.summary.workspace, DELIVERY_UNIT)?.split(/\r?\n/, 1)[0];
            return heading === `# 开发任务说明：${label}` || heading === `# 当前单元任务书：${label}`;
          } catch { return false; }
        });
      if (candidates.length !== 1) continue;
      node.task_id = candidates[0].summary.id;
      used.add(node.task_id);
      repaired = true;
    }
    const children = graph.repositories.map((repository) =>
      repository.task_id ? this.tasks.get(repository.task_id) : undefined);
    if (children.some((child) => !child
        || child.summary.parent_task_id !== parent.summary.id)
        || new Set(children).size !== children.length) {
      if (repaired) this.persist(parent, false, false);
      return;
    }
    if (graph.stage !== "confirmed") {
      graph.stage = "confirmed";
      repaired = true;
    }
    // 不能只看图中幸存的映射而漏掉实际已创建的兄弟任务。
    const states = actualChildren;
    const completed = states.filter((child) =>
      child.summary.status === "completed").length;
    const canceled = states.filter((child) =>
      child.summary.status === "canceled").length;
    const attention = states.filter((child) => [
      "waiting_for_human", "paused", "failed",
    ].includes(child.summary.status)).length;
    const allClosed = completed + canceled === states.length;
    const nextStatus: TaskStatus = allClosed
      ? completed ? "completed" : "canceled" : "coordinating";
    const progress = `${completed}/${states.length} 个子任务已完成`
      + (canceled ? `，${canceled} 个已取消` : "");
    const nextDetail = allClosed
      ? completed ? `${progress}，当前需求已完成` : "全部子任务已取消，主任务随之取消"
      : progress
        + (attention ? `，${attention} 个需要处理` : "，其余正在推进");
    const previousStatus = parent.summary.status;
    if (!repaired && previousStatus === nextStatus && parent.summary.detail === nextDetail) return;
    parent.summary.status = nextStatus;
    parent.summary.detail = nextDetail;
    parent.summary.waiting = undefined;
    this.persist(parent, false, false);
    if (previousStatus !== "completed" && nextStatus === "completed") {
      this.notifyOutcome(parent);
    }
  }

  private restoreFailedWaiting(task: TaskState): boolean {
    const summary = task.summary;
    if (summary.status !== "failed" || summary.delivery?.final_mr || continuationPending(summary)
        || ticketCorrectionBlocks(summary.ticket_correction)) return false;
    const records = task.humanGate.all();
    const currentId = summary.waiting?.waiting_id;
    let waiting = records.at(-1);
    if (currentId) waiting = records.find(record => record.waiting_id === currentId);
    else if (records.filter(record => record.status === "waiting").length !== 1) return false;
    if (waiting?.status !== "waiting" || waiting.task_id !== summary.id
        || task.obsoleteDeveloperWaiting?.waitingId === waiting.waiting_id) return false;
    summary.waiting = waiting;
    summary.status = "waiting_for_human";
    summary.detail = waitingTaskDetail(waiting);
    return true;
  }

  /** 任务事实落盘(原子写):进程可死,任务不能死。
   * summary+cwd 就是重启后重建 TaskState 需要的全部——待办在
   * waiting.json、事件在 events.jsonl、流程真相在内核状态文件。 */
  private persist(
    task: TaskState,
    strict = false,
    reconcileParent = true,
  ): void {
    if (this.tasks.get(task.summary.id) !== task) return;
    this.restoreFailedWaiting(task);
    if (task.summary.status !== "await_merge") task.mergeIdle = undefined;
    if (task.retainedSession && (task.retainedSession.epoch !== task.controlEpoch
        || ["paused", "pausing", "canceled", "completed", "failed"].includes(task.summary.status)
        || (task.summary.status === "await_merge" && !task.hostActionActive && !task.pendingMainSteers?.length))) {
      discardRetainedSession(task);
    }
    const now = new Date().toISOString();
    if (task.lastPersistedStatus !== undefined
        && task.lastPersistedStatus !== task.summary.status) {
      task.summary.last_progress_at = now;
      if (["completed", "canceled"].includes(task.summary.status)) this.bypass(task, "保存最后一轮改动", this.changeArchives.get(task)?.endTask());
    }
    if (task.summary.status === "completed") {
      task.summary.completed_at ??= now;
    } else {
      delete task.summary.completed_at;
    }
    task.summary.updated_at = now;
    task.lastPersistedStatus = task.summary.status;
    this.writeTaskState(task, strict);
    if (!task.summary.delivery?.final_mr) {
      if (this.shouldAutoRunPostMergeAnalysis(task)) {
        this.deliveryExperiences.start(task);
      }
      if (!isFinalCodeReview(task.summary.waiting) && !(task.summary.delivery?.mr_url
          && task.summary.status === "running" && this.taskProgress(task)?.step_id === "delivery_review")) {
        this.deliverySummaries.start(task);
      }
    }
    this.considerDeliveryImprovement(task);
    if (isReviewTaskEnded(task.summary.status)) this.reviews.cancelTask(task.summary.id);
    // 文件先落袋(它才是真相),投影旁路跟进;失败由投影自己 fail-open。
    this.bypass(task, "投影 upsert",
      this.options.projection?.upsertTask(this.project(task)));
    this.maybeCaptureDiagnostics(task);
    if (reconcileParent && task.summary.parent_task_id) {
      const parent = this.tasks.get(task.summary.parent_task_id);
      if (parent) this.reconcileRequirementParent(parent);
    }
  }

  /** 任务一进事故态(failed / 交付停摆)就自动落一份诊断包——第一
   * 时间抓现场,人来看时不用再翻七八处。纯旁路:采集失败只记日志,
   * 绝不影响任务;同一事故(状态+原因)只落一份。 */
  private maybeCaptureDiagnostics(task: TaskState): void {
    const stalled = task.summary.delivery?.stalled ?? "";
    const key = task.summary.status === "failed"
      ? `failed:${task.summary.detail ?? ""}`
      : stalled ? `stalled:${stalled}` : "";
    if (!key || task.lastDiagnosticsKey === key) return;
    task.lastDiagnosticsKey = key;
    this.bypass(task, "诊断包采集", writeTaskDiagnostics({
      ...this.diagnosticsInput(task),
      reason: key.startsWith("failed:")
        ? `任务失败:${task.summary.detail ?? ""}`
        : `交付停摆:${stalled}`,
      dedupeKey: key,
    }).then(({ path, skipped }) => {
      if (!skipped) {
        this.options.log?.(`任务 ${task.summary.id} 已自动落诊断包:${path}`);
      }
    }));
  }

  private diagnosticsInput(task: TaskState): DiagnosticsInput {
    const meta = task.container?.metadata;
    return {
      taskId: task.summary.id,
      workspace: task.summary.workspace,
      ...(task.cwd ? { cwd: task.cwd } : {}),
      ...(this.options.recentLog
        ? { serviceLogTail: this.options.recentLog() } : {}),
      ...(meta ? { container: {
        name: meta.name, containerId: meta.containerId } } : {}),
      dataDir: this.options.dataDir,
    };
  }

  /** 人工导出诊断包(页面按钮/HTTP):现采现回,同时落盘留档。 */
  async exportDiagnostics(
    id: string,
  ): Promise<{ path: string; content: string }> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const input = { ...this.diagnosticsInput(task), reason: "人工导出" };
    const content = await collectTaskDiagnostics(input);
    const dir = join(task.summary.workspace, "diagnostics");
    mkdirSync(dir, { recursive: true });
    const path = join(dir,
      `${new Date().toISOString().replace(/[:.]/g, "-")}-manual.md`);
    writeFileSync(path, content);
    return { path, content };
  }

  /** 服务重启后恢复任务(服务启动时调用一次):
   * - 终态任务(completed/failed/verifying/await_merge)只重建索引;
   * - waiting_for_human 原地挂起,决定到来时走重建会话续跑;
   * - 崩溃时在跑/在排队的任务重新入队,以内核 current 为锚续跑。 */
  recover(): { restored: number; requeued: number } {
    let restored = 0;
    let requeued = 0;
    if (!existsSync(this.options.dataDir)) return { restored, requeued };
    // 按任务号数值排序,不是字典序:task-10 若排在 task-2 前面,重启后
    // 重建的等待队列会悄悄插队(2026-08-29 部署审计实锤)。
    for (const name of readdirSync(this.options.dataDir).sort((a, b) => {
      const [na, nb] = [a, b].map((item) =>
        /^task-\d+$/.test(item) ? Number(item.slice(5)) : Number.NaN);
      return Number.isNaN(na) || Number.isNaN(nb)
        ? a.localeCompare(b) : na - nb;
    })) {
      const workspace = join(this.options.dataDir, name);
      const path = join(workspace, "task.json");
      if (!/^task-\d+$/.test(name) || !existsSync(path)
          || this.tasks.has(name)) {
        continue;
      }
      this.options.log?.(`开始恢复任务 ${name}`);
      const recoveryStarted = performance.now();
      try {
        const saved = JSON.parse(readFileSync(path, "utf-8"));
        const summary = saved.summary as TaskSummary;
        // 旧版遗留的交付方式("快速/慢速"是宿主自造的词,内核不认):
        // 留着它,预答会永远命中不了内核举的卡——续跑的老单看起来就是
        // "更新了还在中途问交付方式"。清掉+留痕,让老单诚实地走真等人。
        const laneChoices = workflowChoices(this.options.host?.kernelRoot)
          .map((item) => item.label);
        if (summary.lane && laneChoices.length
            && !laneChoices.includes(summary.lane)) {
          this.options.log?.(
            `任务 ${summary.id} 的交付方式「${summary.lane}」不在内核选项`
            + `(${laneChoices.join("/")})里——旧版自造的词,已清除;`
            + `流程举卡时将真等人,答卡请选内核选项原文`);
          summary.lane = undefined;
        }
        const savedCwd = typeof saved.cwd === "string" ? saved.cwd : undefined;
        const recoveredCwd = recoverTaskCwd(summary, workspace, savedCwd);
        const inferFlow = summary.flow_engine === undefined || summary.agent_engine === undefined;
        summary.flow_engine ??= inferTaskFlowEngine(summary, recoveredCwd);
        summary.agent_engine ??= restoreTaskAgentEngine(summary, recoveredCwd);
        const task: TaskState = {
          summary,
          tokenUsage: restoreTokenUsageState(saved.token_usage_state),
          humanGate: new HumanGate(join(workspace, "waiting.json")),
          cwd: recoveredCwd,
          resume: true,
          mission: typeof saved.mission === "string"
            ? saved.mission : undefined,
          pendingAssistantHandoff:
            typeof saved.assistant_handoff === "string"
              ? saved.assistant_handoff : undefined,
          ...restorePendingMainSteers(saved.pending_main_steers),
          queuedInterventions: Array.isArray(saved.queued_interventions) ? saved.queued_interventions : undefined,
          pendingDecisionKnowledge:
            Array.isArray(saved.pending_decision_knowledge)
              ? saved.pending_decision_knowledge.map(String).filter(Boolean)
              : undefined,
          assistantEpoch: 0,
          appliedDeveloperInterventionId:
            typeof saved.applied_developer_intervention_id === "string"
              ? saved.applied_developer_intervention_id : undefined,
          obsoleteDeveloperWaiting:
            saved.obsolete_developer_waiting
              && typeof saved.obsolete_developer_waiting.waitingId === "string"
              && Number.isInteger(saved.obsolete_developer_waiting.stateVersion)
              ? saved.obsolete_developer_waiting : undefined,
          lastPersistedStatus: summary.status,
          // 上一段进程记下的通知发送结果(含"没送到"红旗)要跟着回来,
          // 页面才不会把发送失败演成"通知过了"。
          notifyRecord: saved.notify_record
              && typeof saved.notify_record.waiting_id === "string"
            ? saved.notify_record as NotifyRecord : undefined,
          controlEpoch: 0,
        };
        // 决定已落袋但重建会话尚未启动：只保存权威账的 ID，重启仍带回原话。
        if (typeof saved.pending_resume_waiting_id === "string") {
          const pending = task.humanGate.get(saved.pending_resume_waiting_id);
          if (pending?.status === "resolved") task.pendingResume = pending;
        }
        this.tasks.set(summary.id, task);
        if (inferFlow) this.writeTaskState(task, true);
        reconcileQueuedInterventions(task, () => this.annotations(task), () => this.writeTaskState(task, true), true);
        this.restoreOwnerMessages(task);
        if (recoverCorrectedMr(summary)) this.writeTaskState(task);
        // 准备继续修改可能在 Git/内核初始化之间中断，不能用旧合入记录恢复完成或启动 Agent。
        if (continuationPending(summary)) {
          restored++;
          summary.continuation!.state = "failed";
          summary.continuation!.error = "上次准备被服务重启中断，请点击继续修改重试";
          summary.detail = summary.continuation!.error;
          this.writeTaskState(task);
          this.counter = Math.max(this.counter, Number(summary.id.slice("task-".length)) || 0);
          this.replayProjection(task);
          continue;
        }
        // 旧版把一次交付异常留在 skipped；后续等待合入、完成或明确停摆
        // 已有更新的结论，不再把历史异常当作第二个当前阻塞原因。
        if (summary.delivery?.skipped && (summary.delivery.stalled
            || ["await_merge", "completed"].includes(summary.status))) {
          delete summary.delivery.skipped;
          this.writeTaskState(task);
        }
        if (interruptWarmupReceipt(summary.baseline_build)) this.writeTaskState(task);
        // 本地视觉回归需要同一批排队/运行/验证/待合入样本跨重启保持
        // 原样，否则 recover 会把它们重新入队或继续轮询，浏览器刚打开
        // 场景就消失。双重门禁：环境变量 + 单任务标记缺一不可，正式数据
        // 即使误开环境变量也仍按正常恢复语义执行。
        if (process.env.MAE_FLOW_UI_FIXTURE_MODE === "1"
            && summary.ui_fixture === true) {
          this.counter = Math.max(
            this.counter, Number(name.slice("task-".length)) || 0);
          restored += 1;
          continue;
        }
        if (summary.delivery?.final_mr) {
          // 开发者接手后恢复只读监听。旧工作区的验证、检视和推送都不再续跑。
          this.counter = Math.max(this.counter, Number(name.slice("task-".length)) || 0);
          restored++;
          this.replayProjection(task);
          if (summary.status === "completed") this.finalMrSamples.schedule(task);
          continue;
        }
        if (ticketCorrectionBlocks(summary.ticket_correction)) {
          summary.ticket_correction!.state = "failed";
          summary.ticket_correction!.message = "服务重启中断了纠正，请在任务详情中继续重试";
          summary.status = "paused";
          this.writeTaskState(task);
          this.counter = Math.max(this.counter, Number(name.slice("task-".length)) || 0);
          restored += 1;
          continue;
        }
        const assistantSnapshot = this.recoverDeveloperAssistantHandoff(task);
        const recoveringHandoff = assistantSnapshot.handoff;
        if (task.appliedDeveloperInterventionId && recoveringHandoff && recoveringHandoff.state !== "returned"
            && task.appliedDeveloperInterventionId === (recoveringHandoff.id ?? recoveringHandoff.started_at)) {
          const obsolete = task.obsoleteDeveloperWaiting;
          if (obsolete) {
            this.supersedeWaitingForUserIntervention(task, {
              waiting_id: obsolete.waitingId,
              state_version: obsolete.stateVersion,
            });
          }
          this.markPreparedDeveloperAssistantReturned(task);
        }
        // 启动恢复先辨认工作区所有者，避免旧任务回放在接手期间重新写入工作区。
        if (this.takeoverOwnsWorkspace(task) || (summary.delivery?.takeover_remote_end
            && ["verifying", "await_merge"].includes(summary.status))) {
          this.counter = Math.max(this.counter, Number(name.slice("task-".length)) || 0);
          restored++;
          if (summary.status === "pausing") {
            summary.status = "paused";
            this.persist(task);
          }
          if (summary.status === "paused") {
            if (assistantSnapshot.state === "acquiring") this.activatePendingDeveloperAssistant(task);
            else this.observeDuringTakeover(task);
          } else if (summary.delivery?.takeover_remote_end) {
            this.bypass(task, "恢复交回后的 MR 核对", this.settleAfterTakeover(task, summary.delivery.takeover_remote_end));
          }
          this.replayProjection(task);
          continue;
        }
        if (this.restoreFailedWaiting(task)) this.writeTaskState(task);
        this.deliveryExperiences.start(task);
        if (recoverHostPushProjection(summary)) this.writeTaskState(task);
        if (!isFinalCodeReview(summary.waiting)) this.deliverySummaries.start(task, true);
        if (!["completed", "canceled"].includes(summary.status) && validPushReceipt(summary.delivery?.git_push)) {
          try { this.recordPublishedPush(task, summary.delivery.git_push); }
          catch (error) {
            const conflict = ownerDecisionConflict(error);
            if (!conflict) throw error;
            if (summary.status !== "waiting_for_human") this.markVerificationStalled(task, conflict, "safety");
          }
        }
        if (recoveredCwd !== savedCwd) {
          this.options.log?.(
            `任务 ${summary.id} 已从单号目录恢复代码现场: ${recoveredCwd ?? "未找到唯一候选"}`,
          );
          // 自愈结果立刻回写；否则每次重启都重复猜一次，且下一个进程仍
          // 会读到 cwd=null。这里只补内部索引，不制造流程状态变化。
          if (recoveredCwd) this.writeTaskState(task);
        }
        if (summary.delivery?.scope_violation) {
          delete summary.delivery.scope_violation;
          if (summary.delivery.stalled) {
            summary.delivery.waiting_on = "旧模块目录限制已取消，请继续验证";
            summary.detail = "旧模块目录限制已取消；原改动保留，继续任务后执行正常验证与检视";
          }
          this.persist(task);
        }
        resetQueuedRequirementReviews(this.annotations(task));
        try { this.overallStories.recoverTask(summary.id); }
        catch (error) { this.options.log?.(`整体 Story 恢复失败 ${summary.id}：${String(error)}`); }
        this.refreshRequirementGraph(task);
        if (summary.requirement_revision?.state === "running") {
          const interruptedIds = new Set(
            summary.requirement_revision.annotation_ids ?? []);
          const store = this.annotations(task);
          for (const item of store.list()) {
            if (interruptedIds.has(item.id) && item.status === "sent") {
              store.reopen(item.id, item.author);
            }
          }
          summary.requirement_revision = {
            ...summary.requirement_revision,
            state: "failed",
            finished_at: new Date().toISOString(),
            error: "服务重启中断了本轮修改，请重新提交这些检视意见",
          };
          summary.detail = "需求文档修改被服务重启中断，请重新提交检视意见";
          this.persist(task);
        }
        // 先迁移内核事实，再让任何恢复队列/对账逻辑观察它。这样旧的
        // await_merge end 不会被当伪终态重跑，真实事故留下的 config
        // 重开现场也不会先启动第二只 Agent。completed/canceled 原样跳过。
        if (this.options.host?.continuousReview && task.cwd && !this.isTsTaskFlow(task)) {
          try {
            const migrated = migrateContinuousReviewTask({
              host: this.options.host,
              cwd: task.cwd,
              workspace,
              taskId: summary.id,
              status: summary.status,
              ticket: summary.ticket,
              baseline: summary.baseline ?? summary.delivery?.target_branch,
              sourceBranch: summary.delivery?.source_branch,
              reviewRepair: summary.delivery?.loop?.kind === "review",
            });
            if (migrated.kind === "restored_accident") {
              this.openPersistedReviewFeedback(task);
              summary.detail = "已恢复原任务的持续检视现场，将从当前反馈继续";
              this.writeTaskState(task);
            } else if (migrated.kind === "adopted_watch") {
              this.options.log?.(
                `任务 ${summary.id} 已从旧 end 幂等迁移到 delivery_watch`,
              );
            }
          } catch (error) {
            const diagnosis = error instanceof ContinuousReviewMigrationError
              ? error.message : String(error);
            this.markVerificationStalled(task,
              `持续检视迁移无法安全完成：${diagnosis}`,
              stallClassForError(error, "contract"));
          }
        }
        if (!["completed", "canceled"].includes(summary.status) && !summary.workspace_reclaimed_at) {
          this.syncWorkspaceReviewResolutions(task);
        }
        if (!["completed", "canceled"].includes(summary.status)
            && this.continuousReviewTask(task)) {
          const completed = this.taskCompletionAttestation(task);
          if (completed?.complete) {
            const closeEvent = this.latestKernelCloseEvent(task);
            const unpushedCommits = Array.isArray(closeEvent?.unpushed_local_commits)
              ? closeEvent.unpushed_local_commits.length : 0;
            const unpushedPaths = Array.isArray(closeEvent?.unpushed_local_paths)
              ? closeEvent.unpushed_local_paths.length : 0;
            if (summary.delivery?.loop) summary.delivery.loop.state = "merged";
            if (summary.delivery) {
              summary.delivery.mr_state = "已合入";
              summary.delivery.merged_sha = String(closeEvent?.sha ?? "");
              summary.delivery.stalled = undefined;
              summary.delivery.stall_class = undefined;
              summary.delivery.waiting_on = undefined;
            }
            summary.status = "completed";
            summary.detail = unpushedCommits || unpushedPaths
              ? `服务重启后已从可信 close 恢复完成；合入时另有 ${unpushedCommits}`
                + ` 个未推送提交、${unpushedPaths} 个未提交路径，均已留痕`
              : "服务重启后已从平台核验记录恢复交付完成";
            this.persist(task);
            const account = summary.luban_account;
            if (this.options.notifier && account) {
              this.bypass(task, "恢复收口通知", this.options.notifier.notifyOutcome({
                taskId: summary.id,
                account,
                status: "merged",
                summary: `MR 已合入${summary.delivery?.mr_url
                  ? `:${summary.delivery.mr_url}` : ""}`,
                link: personalTaskLink(this.notificationLinkBase(), account, summary.id),
              }));
            }
          } else if (this.isTsTaskFlow(task) && completed?.terminal) {
            summary.status = "verifying";
            summary.detail = "正在核对平台的 MR 合入结果";
            this.persist(task);
          }
        }
        this.reconcileResolvedDecisionAnnotations(task);
        this.annotations(task).resetUnsentAssignments(this.annotations(task).list());
        let authoritativeWaiting = summary.waiting
          ? task.humanGate.get(summary.waiting.waiting_id) : undefined;
        if (!authoritativeWaiting && this.isRequirementAnalysis(task) && summary.status === "running") {
          const planReview = task.humanGate.pending().find(wait => wait.step === CLOUD_REQUIREMENT_PLAN_REVIEW_STEP);
          if (planReview) {
            authoritativeWaiting = planReview;
            summary.waiting = planReview;
            summary.status = "waiting_for_human";
            summary.detail = waitingTaskDetail(planReview);
            this.writeTaskState(task);
          }
        }
        if (summary.status === "waiting_for_human"
            && retireKernelReviewRequest(task.humanGate, authoritativeWaiting)) {
          summary.waiting = undefined;
          summary.status = "queued";
          task.resume = true;
          authoritativeWaiting = undefined;
          this.persist(task);
        }
        if ((summary.status === "waiting_for_human" && this.retireCompletedAnalysisQuestion(task, authoritativeWaiting))
            || this.recoverMisroutedRequirementAnalysisWaiting(task, authoritativeWaiting)) {
          authoritativeWaiting = undefined;
        }
        // 升级前已经停在最终方案确认卡的任务没有 review_snapshot。
        // 这里以恢复时磁盘上的完整产物做一次迁移封版，避免继续拿运行中
        // 被页面轮询碰巧读到的中间哈希当成正式版本。
        const sealedRecoveredRequirementGraph =
          summary.status === "waiting_for_human"
          && authoritativeWaiting?.status === "waiting"
          && this.sealRequirementGraphReview(task, authoritativeWaiting);
        // 修复旧版本已经落盘的矛盾投影：waiting.json 明确仍在等当前
        // 问题，task.json 的 detail 却可能还写着“服务重启,等待续跑”。
        // 重启时就以人工待办权威账重建展示文案，不要求用户再触发一次
        // 状态变化；这也是升级后让在途任务立即自愈的入口。
        if (summary.status === "waiting_for_human"
            && authoritativeWaiting?.status === "waiting") {
          if (isFinalCodeReview(authoritativeWaiting) && !hasCurrentReviewReport(
            deliveryReportView(summary.workspace), authoritativeWaiting.waiting_id)) {
            this.bypass(task, "补全本次交付报告", this.preparePendingReviewReport(task));
          }
          const detail = waitingTaskDetail(authoritativeWaiting);
          if (summary.detail !== detail) {
            summary.detail = detail;
            this.persist(task);
          } else if (sealedRecoveredRequirementGraph) {
            // 不触发一整轮状态迁移，只把新补的送审快照原子落袋。
            this.writeTaskState(task);
          }
        }
        // 旧版本把 repairing 一直保留到流水线最终绿灯。若修复使命已经
        // 消费完，真实当前动作其实是 prepush/流水线验证；恢复时同步
        // 校正，不能让重新部署后的老任务继续同时显示两种当前阶段。
        if (enterRepairVerification(task)) this.persist(task);
        this.counter = Math.max(
          this.counter, Number(name.slice("task-".length)) || 0);
        restored += 1;
        let terminalMismatch = false;
        let resumePublishedPipeline = false;
        // 现场回收过的单:内核状态原件已经删了,再对账一次必然"读不到证据"
        // → 老单被翻成验证中,tryDeliver 甚至会把早已合入的分支重新推回去。
        // 这正是"老单不被新尺子重新量"那条教训的同一个坑,只是这回尺子
        // 是我们自己弄丢的。回收 = 台账封存,不再重新裁决。
        if (["completed", "await_merge"].includes(summary.status)
            && !summary.workspace_reclaimed_at
            && !this.settledBeforeContract(task)) {
          const attestation = summary.status === "await_merge"
            ? this.deliveryReadyAttestation(task)
            : this.taskCompletionAttestation(task);
          if (attestation && !attestation.complete) {
            terminalMismatch = true;
            delete summary.completed_at;
            if (summary.status === "await_merge" && this.waitForPublishedPipeline(task, attestation)) {
              resumePublishedPipeline = true;
            } else if (attestation.kind === "external_verify"
                || (attestation.terminal && attestation.external_required)) {
              // 进程可能死在“平台已回结果→内核登记→状态投影”之间。
              // 恢复只重做对账/核销，不拿旧 task.json 直接放行。
              summary.status = "verifying";
              summary.detail = `恢复对账：${attestation.reason}`;
              summary.delivery = {
                ...summary.delivery,
                mr_state: "验证中",
                waiting_on: attestation.reason,
              };
            } else {
              summary.status = "queued";
              summary.detail = `恢复对账发现伪终态：${attestation.reason}，`
                + "将从内核 current 继续";
              task.resume = true;
            }
            this.persist(task);
          }
        }
        this.replayProjection(task);
        // 进程退出时可能只来得及留下 running，内核已明确交给宿主。
        // 不再派一轮只会 current/done 的 Agent；未答卡、暂停和待执行的
        // 宿主请求仍各走原入口，不能被这次恢复抢走。
        if (["running", "queued"].includes(summary.status) && !task.mission && !task.pendingMainSteers?.length && !hasSendableIntervention(task) && !task.pendingAssistantHandoff
            && authoritativeWaiting?.status !== "waiting" && !new TaskHostLedger(summary).pending()) {
          const position = inspectKernelPosition(task.cwd, this.options.host?.kernelRoot);
          if (position.kind === "external_verify") {
            summary.status = "verifying"; summary.detail = "Agent 已结束，宿主正在接续交付与流水线验证";
            this.persist(task);
          } else if (position.kind === "delivery_watch" && summary.status === "running" && !summary.waiting) {
            resumePublishedPipeline = this.waitForPublishedPipeline(task, this.deliveryReadyAttestation(task));
            if (resumePublishedPipeline) this.persist(task);
          }
        }
        // annotations.jsonl 是工作台人工裁决的权威账。部署前若批注已被
        // 撤回/确认、进程却死在 FeedbackStore 核销前，不能在重启后把
        // 已关闭意见重新显示成进行中；反过来，Agent 仅回复 fixed 仍须
        // 等提出人确认，绝不能趁恢复自动关闭。
        try {
          this.syncFeedbackStoreFromKernel(task, true);
          this.reconcileWorkspaceFeedbackAuthority(task);
        } catch (error) {
          const receiptRecovery = error instanceof KernelUnavailableError && summary.status === "verifying"
            && heldForKernelUnavailable(summary.delivery?.waiting_on);
          const detail = receiptRecovery
            ? "内核暂时无法核对持续检视反馈，恢复后会继续登记回执"
            : `持续检视索引损坏或不可写，已停止自动闭环，不能静默隐藏反馈：${String(error).slice(0, 800)}`;
          this.options.log?.(`任务 ${summary.id} ${detail}`);
          if (!receiptRecovery && !["completed", "canceled"].includes(summary.status)) {
            this.markVerificationStalled(task, detail, "infrastructure");
          }
        }
        const reviewOutboxStalled = this.reviewReplyOutboxStalled(task);
        if (!["completed", "canceled"].includes(summary.status)
            && summary.status !== "await_merge"
            && !reviewOutboxStalled
            && summary.delivery?.git_push?.sha) {
          this.bypass(task, "检视回复 outbox 恢复",
            this.flushReviewReplyOutbox(task));
        }
        // 服务在“正在暂停”窗口退出时，所有执行资源已经随进程消失；
        // 恢复为 paused 比擅自续跑更符合用户最后一次明确指令。
        if (summary.status === "pausing") {
          summary.status = "paused";
          summary.detail = "服务重启时已完成暂停";
          summary.control = {
            ...(summary.control ?? {
              last_action: "pause",
              actor: "系统",
              at: new Date().toISOString(),
            }),
            last_action: "pause",
            paused_from: summary.control?.paused_from ?? "running",
          };
          this.persist(task);
        }
        if (summary.status === "paused"
            && readDeveloperAssistant(workspace).state === "acquiring") {
          this.activatePendingDeveloperAssistant(task);
        }
        if (["running", "queued"].includes(summary.status) && !summary.waiting
            && task.mission?.startsWith(LEGACY_HOST_PUSH_REPAIR)) {
          const last = this.lastLegacyHostPushDecision(task);
          if (last && this.legacyPushDeferred(task, last)) this.pauseLegacyPush(task, last);
        }
        if (this.recoverFailedEarlyPipeline(task)) { requeued += 1; continue; }
        const prepushRecovery = this.reconcileInterruptedPrePush(task);
        if (prepushRecovery !== "none") {
          if (prepushRecovery === "scheduled") requeued += 1;
          // prepush 是独立交付会话；已经接管或明确停机后，不得再掉进
          // 通用 verifying/任务队列分支启动第二条恢复链。
          continue;
        }
        if (hasSendableIntervention(task) && !summary.waiting && ["verifying", "await_merge", "failed"].includes(summary.status)
            && !this.takeoverOwnsWorkspace(task, true) && !new TaskHostLedger(summary).pending()) {
          this.queueMainSession(task, "已恢复待发送消息，继续主会话");
          requeued += 1;
          continue;
        }
        if (summary.status === "verifying" && !summary.delivery?.stalled
            && heldForKernelUnavailable(summary.delivery?.waiting_on)) {
          this.scheduleDeliveryRecovery(task, task.controlEpoch);
          continue;
        }
        // 只做过后台观察的提交，还没有经过正式交付。恢复时沿用同一个交付入口。
        if (summary.status === "verifying" && !summary.delivery?.stalled
            && this.readyToHandOffDelivery(task)
            && (!this.hasDeliveryMr(task) || summary.delivery?.pipeline_background)) {
          this.bypass(task, "恢复交付", this.tryDeliver(task, task.controlEpoch));
          continue;
        }
        if (this.recoverEarlyPipeline(task)) { requeued += 1; continue; }
        const partialGap = summary.delivery?.evidence_gap;
        const currentRepairHasGap = partialGap?.state === "partial" && partialGap.sha === publicationScope(summary).sha
          && summary.delivery?.loop?.kind === "ci" && summary.delivery.loop.last_sha === partialGap.sha;
        const recoveringPartialEvidence = currentRepairHasGap && Boolean(partialGap.retry_deadline);
        if (recoveringPartialEvidence && summary.status !== "verifying") this.bypass(task, "恢复并行补取流水线证据",
          this.supplementPartialRepairEvidence(task, task.controlEpoch));
        if (summary.status === "verifying"
            && !summary.delivery?.stalled
            && !currentRepairHasGap
            && summary.delivery?.pipeline !== "success"
            && this.dispatchPromotedFeedback(task)) {
          requeued += 1;
          continue;
        }
        // 进程可死,轮询不死:重启前在等流水线的任务续轮
        // (锚是 delivery.sha,结果仍只认绑定版本)。
        if (summary.status === "verifying" && reviewOutboxStalled) {
          // delivery-outbox.jsonl 是可由管理员原地修复的持久化账本。
          // 修复后须在本进程续接 tryDeliver，不能只清掉 stalled 后等
          // 第二次重启才继续交付。
          this.scheduleDeliveryRecovery(task, task.controlEpoch);
        } else if (summary.status === "verifying"
            && summary.delivery?.evidence_gap
            && summary.delivery.sha) {
          // 红灯证据缺口是交付侧等待，不是内核编码会话停机。进程重启后
          // 继续从同一 SHA 取证/分诊；不能走 tryDeliver 重做 prepush，
          // 更不能把主 Agent 从 current 重新拉起来猜改。
          const gap = summary.delivery.evidence_gap;
          const max = this.repairBudget(task);
          if (recoveringPartialEvidence) this.bypass(task, "恢复并行补取流水线证据",
            this.supplementPartialRepairEvidence(task, task.controlEpoch));
          else if (!currentRepairHasGap) this.bypass(task, "流水线失败证据恢复",
            this.dispatchCiRepair(task, summary.delivery.sha,
              gap.failure_log ?? "", max, task.controlEpoch));
        } else if (summary.status === "verifying" && !summary.delivery?.stalled
            && (resumePublishedPipeline || summary.delivery?.pipeline?.startsWith("running") || summary.delivery?.pipeline === "not_found"
              || summary.delivery?.pipeline === "查询失败，正在重试")) {
          // 已有 MR 且远端尚未给终态，续查同 SHA；不要重建 MR 或重触发。
          // running 可能带注记，仍属运行中；查不到有效 run 则受原验证期限约束。
          this.bypass(task, "流水线轮询",
            this.pollPipeline(task, task.controlEpoch, { immediately: true }));
        } else if (summary.status === "verifying"
            && !summary.delivery?.stalled
            && summary.delivery?.pipeline === "success"
            && summary.delivery.sha) {
          // 平台已绿但内核还没 PASS（进程可能死在登记窗口，或当时逐项
          // 结果不完整）：重启只重做核销，不重复触发同 SHA 流水线。
          if (summary.delivery.verify_deadline) {
            this.schedulePipelineEvidenceRetry(task, summary.delivery.sha, task.controlEpoch,
              summary.delivery.attested?.startsWith("STALE@") ?? false);
          } else {
            this.bypass(task, "流水线证据核销",
              this.pipelineVerdict(task, summary.delivery.sha, "success", "", summary.delivery.checks, task.controlEpoch));
          }
        } else if (summary.status === "verifying"
            && !summary.delivery?.stalled) {
          // 没有可续轮的旧平台状态也不能静默蹲住；让 tryDeliver 查远端
          // 分支并触发/恢复权威验证，仍由内核裁决是否能到 end。
          // 这一支原来只认 terminalMismatch(落盘是 completed/await_merge
          // 的伪终态),于是"落盘就是 verifying、连平台状态都没有"的那类
          // ——推送失败停在等待点的——重启后一行代码都不碰它,永远蹲着
          // (实测)。已经如实停摆的不动:那是在等人,不是在等机器。
          this.bypass(task, "验证恢复对账",
            this.tryDeliver(task, task.controlEpoch));
        }
        // task.json 仍在等人而权威账已 resolved/superseded：前者带决定
        // 续跑，后者仅恢复宿主 MR 描述卡；普通 Agent 旧卡不得复活。
        if (summary.status === "waiting_for_human" && this.continueRetiredPushWaiting(task)) {
          requeued += 1;
        } else if (summary.status === "waiting_for_human" &&
            authoritativeWaiting?.status === "superseded"
            && authoritativeWaiting.step === MR_DESCRIPTION_STEP) {
          // 保留旧卡审计，回到原交付入口按同一 AR 单另举新卡。
          this.continueAfterMrDescription(task, "原 MR 描述卡已失效，正在重新发起填写");
          requeued += 1;
        } else if (summary.status === "waiting_for_human"
            && authoritativeWaiting?.status === "resolved") {
          // task.json 只是页面投影副本，真正的决定在 waiting.json。
          // 旧代码检查 summary.waiting.status，恰好检查了崩溃前的 stale
          // 副本，注释写着“以 waiting.json 为准”却从未读它。
          this.bypass(task, "已决待办恢复对账",
            this.resumeResolvedDecision(task, authoritativeWaiting));
          requeued += 1;
        } else if (summary.status === "running" || summary.status === "queued") {
          summary.status = "queued";
          summary.detail = this.options.requirementDisabled
            ? "问题流专用部署(--issue-only),需求流程未加载;"
              + "用完整部署重启后自动续跑"
            : (terminalMismatch ? summary.detail : "服务重启,等待续跑");
          this.persist(task);
          this.queue.push(summary.id);
          requeued += 1;
        }
      } catch (error) {
        this.options.log?.(`恢复 ${name} 失败: ${String(error)}`);
      } finally {
        this.options.log?.(`[task-recovery] ${JSON.stringify({ id: name, elapsed_ms: Math.round(performance.now() - recoveryStarted) })}`);
      }
    }
    // 全部任务加载后先恢复父子关联，再发布 Story/补任务书；不受加载顺序影响。
    for (const task of this.tasks.values()) this.reconcileRequirementParent(task, true);
    // 确认建单后发布 Story 的进程中断可恢复；先加载全部子任务再同步。
    for (const task of this.tasks.values()) {
      if (task.summary.requirement_graph?.stage !== "confirmed") continue;
      try { this.adoptRequirementStory(task); }
      catch (error) { this.options.log?.(`全局 Story 发布恢复失败 ${task.summary.id}: ${error}`); }
    }
    // 等全部任务都加载完再补子任务材料：父任务可能排在子任务之后，
    // 单任务恢复循环里还不一定找得到它。补齐发生在任务泵启动前，当前
    // 已经生成的在途子任务升级后也会先拿到自己的任务书再恢复 Agent。
    for (const task of this.tasks.values()) {
      if (!task.summary.parent_task_id) continue;
      try {
        this.ensureDeliveryUnitMaterials(task);
      } catch (error) {
        this.options.log?.(
          `任务 ${task.summary.id} 补齐交付单元材料失败，将保留原现场: ${String(error)}`);
      }
    }
    // 全部任务恢复后补齐历史广播，避免加载顺序影响接收范围。
    for (const parentId of new Set([...this.tasks.values()]
      .map((task) => task.summary.parent_task_id).filter(Boolean))) {
      const parent = this.tasks.get(parentId!);
      if (parent) this.syncCrossRepositoryUpdates(parent);
    }
    if (this.counter > 0) {
      try {
        this.persistTaskSequence();
      } catch (error) {
        this.options.log?.(`任务编号水位落盘失败: ${String(error)}`);
      }
    }
    // 独立于恢复分支；修复排队、prepush 恢复的 continue 也不能漏掉 MR。
    for (const task of this.tasks.values()) {
      this.ensureMergeWatch(task);
      if (!task.summary.delivery?.final_mr && !task.summary.delivery?.takeover_remote_end && !this.takeoverOwnsWorkspace(task) && needsRemoteRecovery(task.summary, task.cwd, task.mission)) {
        if (["running", "queued", "failed"].includes(task.summary.status)) { task.summary.status = "verifying"; this.persist(task); }
        this.bypass(task, "恢复推送确认前核验远端", this.refreshRemoteDelivery(task.summary.id, task.summary.luban_account));
      }
    }
    if (requeued) this.bypass(undefined, "任务泵", this.pump());
    return { restored, requeued };
  }

  /** 现场保留期(天):管理页运行时设置 > 部署值 > 默认 14 天。
   * 0 = 永不回收(诚实的"关掉",不是偷偷不干活)。 */
  workspaceRetentionDays(): number {
    const runtime = this.options.settings?.runtime().workspace_retention_days;
    const value = runtime ?? this.options.workspaceRetentionDays
      ?? DEFAULT_WORKSPACE_RETENTION_DAYS;
    return Number.isFinite(value) && value >= 0
      ? value : DEFAULT_WORKSPACE_RETENTION_DAYS;
  }

  buildCacheRetentionDays(): number {
    const runtime = this.options.settings?.runtime().build_cache_retention_days;
    const value = runtime ?? this.options.buildCacheRetentionDays
      ?? DEFAULT_BUILD_CACHE_RETENTION_DAYS;
    return Number.isFinite(value) && value >= 0
      ? value : DEFAULT_BUILD_CACHE_RETENTION_DAYS;
  }

  buildCacheMaxGb(): number {
    const runtime = this.options.settings?.runtime().build_cache_max_gb;
    const value = runtime ?? this.options.buildCacheMaxGb
      ?? DEFAULT_BUILD_CACHE_MAX_GB;
    return Number.isFinite(value) && value >= 0
      ? value : DEFAULT_BUILD_CACHE_MAX_GB;
  }

  /**
   * 真正占用缓存的容器 + 仍可能继续执行的任务共同构成租约。
   * 后者覆盖服务刚恢复、任务已入队但容器尚未创建的窄竞态。
   */
  private activeBuildCacheKeys(): Set<string> {
    const keys = new Set<string>();
    for (const key of this.options.externalBuildCacheKeys?.() ?? []) keys.add(key);
    for (const context of this.activeContainerContexts.values()) {
      context.cacheKeys.forEach((key) => keys.add(key));
    }
    if (!this.options.isolation?.cacheRoot) return keys;
    for (const task of this.tasks.values()) {
      if (HARD_DELETE_STATUSES.includes(task.summary.status)) continue;
      const repository = task.summary.repo_url
        ?? this.effectiveDefaultRepo()
        ?? task.cwd
        ?? task.summary.id;
      keys.add(buildCacheKey(repository));
    }
    return keys;
  }

  async buildCacheStatus(): Promise<BuildCacheStatus> {
    return inspectBuildCaches({
      cacheRoot: this.options.isolation?.cacheRoot,
      activeKeys: this.activeBuildCacheKeys(),
      retentionDays: this.buildCacheRetentionDays(),
      maxBytes: this.buildCacheMaxGb() * 1024 ** 3,
    });
  }

  async reclaimIdleBuildCaches(options: {
    allUnused?: boolean;
    now?: number;
  } = {}): Promise<BuildCacheReclaimResult> {
    if (this.buildCacheReclaimActive) {
      throw new TaskControlError("构建缓存正在清理，请稍后重试");
    }
    this.buildCacheReclaimActive = true;
    try {
      const result = await reclaimBuildCaches({
        cacheRoot: this.options.isolation?.cacheRoot,
        activeKeys: () => this.activeBuildCacheKeys(),
        retentionDays: this.buildCacheRetentionDays(),
        maxBytes: this.buildCacheMaxGb() * 1024 ** 3,
        allUnused: options.allUnused,
        now: options.now,
      });
      if (result.reclaimed || result.failed.length || result.skipped_active) {
        this.options.log?.(`[${new Date().toISOString()}] [build-cache] 回收 ${result.reclaimed} 个分区，释放 `
          + `${humanBytes(result.freed_bytes)}`
          + `${result.skipped_active ? `，跳过占用中 ${result.skipped_active} 个` : ""}`
          + `${result.failed.length ? `，失败 ${result.failed.length} 个` : ""}`);
      }
      return result;
    } finally {
      this.buildCacheReclaimActive = false;
    }
  }

  /**
   * 扫一遍终态任务,回收过了保留期的现场(纯旁路,fail-open)。
   *
   * 由 serve 定时驱动,不在这里起 setInterval——TaskService 一直没有自己的
   * 定时器,加一个就多一个重启后忘了清的句柄。
   *
   * 只删克隆等能再生的重货,台账原样留下(见 workspaceReclaim.ts)。
   * 回收后把 workspace_reclaimed_at 记进 task.json:页面据此如实说
   * "现场已回收",恢复时据此**不再重新裁决**这单。
   */
  reclaimIdleWorkspaces(now = Date.now()): {
    reclaimed: number; freed: number;
  } {
    const retentionDays = this.workspaceRetentionDays();
    let reclaimed = 0;
    let freed = 0;
    for (const task of this.tasks.values()) {
      const summary = task.summary;
      if (continuationPending(summary) || this.historyMutationActive.has(summary.id)) continue;
      const verdict = judgeReclaim({
        id: summary.id,
        status: summary.status,
        workspace: summary.workspace,
        completed_at: summary.completed_at,
        updated_at: summary.updated_at,
        created_at: summary.created_at,
        workspace_reclaimed_at: summary.workspace_reclaimed_at,
      }, {
        now,
        retentionDays,
        // 状态是收口那一刻写的,清理和收尾可能正擦肩而过:句柄还在就不碰。
        busy: !!task.driver || !!task.container || !!task.containerReopen || !!task.finalMrAnalysis?.running || this.deliverySummaries.isRunning(summary.id) || this.deliveryImprovements.isRunning(summary.id),
      });
      if (!verdict.reclaim) continue;
      try {
        const result = reclaimWorkspace(summary.workspace, {
          cwd: task.cwd,
          // 现场路径是任务创建时写死的绝对路径,现场目录被拷走/搬走之后
          // 它会指向别处——删除动作必须自己验边界,不能信这个字段。
          dataDir: this.options.dataDir,
        });
        if (result.refused) {
          this.options.log?.(`回收现场 ${summary.id} 被边界拦下: ${result.refused}`);
          continue;
        }
        summary.workspace_reclaimed_at = new Date(now).toISOString();
        this.persist(task);
        reclaimed += 1;
        freed += result.freed;
        this.options.log?.(
          `回收现场 ${summary.id}(${verdict.reason}):释放 `
          + `${humanBytes(result.freed)},删除 ${result.removed.join("、") || "无"}`
          + `;台账与证据保留${result.snapshotted ? ",内核阶段已留档" : ""}`);
      } catch (error) {
        // 回收是旁路:删不动就是磁盘没省下来,绝不许它影响任务读写。
        this.options.log?.(`回收现场 ${summary.id} 失败: ${String(error)}`);
      }
    }
    return { reclaimed, freed };
  }

  /** 恢复重放投影(§11):以现场文件为源补齐读侧——摘要整行覆盖,
   * 事件副本重灌((taskId,eventId) 幂等锚把重复兜成 no-op)。
   * 现场文件损坏只影响投影补齐,不影响任务恢复本身。 */
  private replayProjection(task: TaskState): void {
    const projection = this.options.projection;
    if (!projection) return;
    this.bypass(task, "投影 upsert",
      projection.upsertTask(this.project(task)));
    this.bypass(task, "投影事件恢复", projection.replayEvents?.(
      task.summary.id, join(task.summary.workspace, "events.jsonl")));
  }

  /** 重跑一单:completed/failed 的任务重新入队,host 模式以内核
   * current 为锚续跑。用于环境修复后续推(run7-resume 实测:容器
   * 被并行实例误杀,整单被迫收口,内核还停在 verify_ut——环境
   * 修好后流程应当接着推,而不是从头再来)。
   *
   * verifying 的准入按事实收窄:只有修复环停机(halted/exhausted)
   * 或轮询预算耗尽的才许重跑——在途轮询/修复中点重跑只会重复烧
   * 流水线。停机重跑=人工背书"外部的事我办完了/值得再试":清掉
   * 停机账本,同 SHA 也给全新的修复机会(halted 的 last_sha 刹车
   * 挡的是"机器无人看管地空转",不该挡人工明确授权的再来一次)。 */
  /** 用户显式跳过推送前验证(仅失败停机后可用)。本地验证是省流水线
   * 的前闸,不是权威——权威裁决在绑 SHA 流水线,所以这是"fail-closed
   * 停下后由人接手"的合法出路,不是自动降级。跳过绑当下 HEAD:之后
   * 出现新提交,跳过即失效,重新走真验证(旧拍板不背书新代码)。 */
  async skipPrePushVerification(
    id: string,
    actor?: string,
  ): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (task.summary.delivery?.final_mr) throw new TaskControlError("已关联最终 MR，云端只跟踪合入结果");
    if (task.prepushActive) {
      throw new TaskControlError("Build-Fix 正在进行中，不能跳过");
    }
    const prepush = task.summary.delivery?.prepush;
    if (!prepush
        || !["blocked", "environment_error"].includes(prepush.state)) {
      throw new TaskControlError(
        "只有 Build-Fix 失败停机后才能跳过；当前没有可跳过的失败验证");
    }
    if (!task.cwd) {
      throw new TaskControlError("代码现场不可用,无法绑定跳过时刻的 HEAD");
    }
    const revision = await this.prePushRevision(task);
    this.setPrePushState(task, {
      ...prepush,
      state: "user_skipped",
      // 恒填(无鉴权部署记"用户")，并用 reason 区分“失败后放行”和
      // “清单调整后不重编”。只有前者需要给 MR 加风险标记。
      skipped_by: actor ?? "用户",
      skip_reason: "failed_build_fix",
      sha: revision.sha,
      workspace_fingerprint: revision.workspace_fingerprint,
      message: `${actor ?? "用户"}选择跳过本地验证,`
        + "编译与 UT 交由权威流水线裁决",
      updated_at: new Date().toISOString(),
    });
    this.persist(task);
    // 复用「重跑续推」的恢复链路续接交付;交付环走到 preparePush 时
    // 命中同 HEAD 的跳过放行,不再起验证 Agent。
    return this.retry(id, actor);
  }

  /** 用户显式重跑推送前编译。实锤场景(2026-08-27 私有网络):部署重启杀掉
   * 在途编译轮后,任务停在 verifying、prepush 停在 preparing,而
   * 「重跑续推」按 verifying 在途拒绝——人对着僵尸现场没有任何出路。
   * 这个口子同时是活性探针:真在跑时 prepushActive 挡住并明说
   * "正在进行",人立刻知道不是卡死。只动 prepush,不重排内核会话。 */
  async retryPrePush(id: string, actor?: string): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (task.summary.delivery?.final_mr) throw new TaskControlError("已关联最终 MR，云端只跟踪合入结果");
    if (task.prepushActive) {
      throw new TaskControlError(
        "Build-Fix 正在进行中（本进程内有在途轮），不是卡死；"
        + "等本轮收口或失败停机后再重跑");
    }
    if (task.driver || task.container) {
      throw new TaskControlError(
        "任务的执行资源尚未释放（会话或容器仍在），不能重跑 Build-Fix");
    }
    const prepush = task.summary.delivery?.prepush;
    if (!prepush) {
      throw new TaskControlError("该任务还没有 Build-Fix 现场，无可重跑");
    }
    if (prepush.state === "passed") {
      throw new TaskControlError(
        "Build-Fix 已通过，收据仍绑定当前 HEAD，无需重跑");
    }
    if (!task.cwd) {
      throw new TaskControlError("代码现场不可用，无法重跑 Build-Fix");
    }
    if (!["verifying", "failed"].includes(task.summary.status)) {
      throw new TaskControlError(
        `任务状态是 ${task.summary.status},只有 verifying/failed 的任务`
        + "能重跑 Build-Fix");
    }
    const epoch = task.controlEpoch;
    task.summary.status = "verifying";
    task.summary.detail = actor
      ? `人工重跑 Build-Fix(${actor})` : "人工重跑 Build-Fix";
    this.markBuildFixResuming(task);
    this.persist(task);
    // 交付链自己会收口僵尸 attempt(restore 的 recovered 转移)并起新轮;
    // 这里只负责把链路重新踢活。
    this.bypass(task, "Build-Fix 人工重跑",
      this.resumePrePushVerification(task, epoch));
    return this.project(task);
  }

  /** 用户主动停止在途的推送前编译并直推流水线(2026-08-27 用户拍板:
   * "把停止变为停止并直推流水线")。语义是两步一次点完:先中止本轮
   * (在跑的走 prepushAbort;还在排编译槽位队的直接出队——这条路不
   * 经过 runner 收口,得在这里如实补账,否则留下 preparing 僵尸),
   * 收口成失败停机后立刻走跳过链路(绑当下 HEAD 的 user_skipped,
   * 编译与 UT 交由权威流水线裁决,任务自动续跑)。不是静默放行:
   * 停机账、跳过拍板都如实落在现场里。两个例外:本轮在停止瞬间已经
   * 通过的,按通过继续推,不冤枉它;暂停中的任务只停不推——暂停是
   * 用户更早的明确指令,不许被顺手续跑。 */
  async stopPrePush(id: string, actor?: string, pushAfterStop = true): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (task.summary.delivery?.final_mr) throw new TaskControlError("已关联最终 MR，云端只跟踪合入结果");
    const active = task.prepushActive;
    if (!active) {
      throw new TaskControlError(
        "当前没有在途的 Build-Fix；失败停机后请用重跑或跳过");
    }
    // 中止要反复补刀直到本轮真正收口:prepushAbort 在拿到编译槽位后
    // 才创建、排队 waiter 也是晚注册的,单发 abort 会打空(竞态)。
    // 这个等待有出路——attempt 预算兜底,绝不会无限等。
    await settleVerificationStop(active, () => { this.removePrePushBuildWaiter(task); task.prepushAbort?.abort(); });
    const prepush = task.summary.delivery?.prepush;
    if (prepush && !["passed", "blocked", "environment_error", "user_skipped"]
      .includes(prepush.state)) {
      // 排队被打断的路径没有 runner 报告,补一笔如实的停机账。
      this.setPrePushState(task, {
        ...prepush,
        state: "environment_error",
        active_attempt: undefined,
        message: `${actor ?? "用户"}停止了本轮 Build-Fix${pushAfterStop ? "，直推流水线裁决" : "，按新要求继续"}`,
        updated_at: new Date().toISOString(),
      });
    }
    if (!pushAfterStop) {
      task.summary.detail = "本轮验证已停止，未自动跳过验证或推送";
      this.persist(task);
      return this.project(task);
    }
    // 停止瞬间恰好收口通过的:交付链已按收据继续推,别再动它。
    const closedState = task.summary.delivery?.prepush?.state;
    if (closedState === "passed") {
      this.persist(task);
      return this.project(task);
    }
    if (["paused", "pausing", "canceled"].includes(task.summary.status)) {
      // 暂停/取消是用户更早的明确指令,只停编译,不顺手续跑去推。
      task.summary.detail = "Build-Fix 已由用户停止";
      this.persist(task);
      return this.project(task);
    }
    task.summary.status = "failed";
    task.summary.detail = "Build-Fix 已由用户停止，转直推流水线";
    this.persist(task);
    // 停止并直推:失败停机后立刻走既有跳过链路(绑 HEAD 的
    // user_skipped + retry 续跑),语义与人分两步点完全一致。
    return this.skipPrePushVerification(id, actor);
  }

  retry(id: string, actor?: string): TaskSummary {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (task.summary.delivery?.final_mr) throw new TaskControlError("已关联最终 MR，云端只跟踪合入结果");
    const { status, delivery } = task.summary;
    // stalled = 外部验证的自愈预算已经烧完并如实停下(推送一直失败、
    // 流水线迟迟不给可核销结果……)。它必须和修复环停机同等对待:
    // 那种状态下没有任何东西在收敛,再拦着人重跑就是把任务锁死。
    if (status === "verifying" && delivery?.takeover_remote_end === "merged" && delivery.stalled) {
      this.bypass(task, "重新核对交回的工作区", this.settleAfterTakeover(task, "merged"));
      return this.project(task);
    }
    const evidenceStopped = delivery?.evidence_gap?.state === "waiting_human";
    const repairStopped = deliveryStopped(delivery) || evidenceStopped;
    if (status === "verifying" && !repairStopped) {
      throw new NotFoundError(
        `任务 ${id} 流水线验证还在进行中,重跑会重复烧流水线;` +
        `等它收敛或停机后再说`);
    }
    if (continuationPending(task.summary)) throw new TaskControlError("请使用继续修改入口重试准备，不能按旧流程重跑");
    if (!["completed", "failed", "verifying"].includes(status)) {
      throw new NotFoundError(
        `任务 ${id} 状态是 ${status},只有 completed/failed/停机的 verifying 可重跑`);
    }
    if (task.container || task.driver) {
      throw new TaskControlError(
        `任务 ${id} 上一次执行资源尚未确认释放，拒绝重跑；`
        + "请先取消重试或重启服务触发 ownership 清扫",
      );
    }
    this.syncWorkspaceReviewResolutions(task);
    // 常规“重跑续推”只续接交付，不因旧 Build-Fix 失败强制再烧一轮。
    // 原结果保留；真正重跑独立验证仍由 retryPrePush / retry_verification 发起。
    const failedPrePush = delivery?.prepush;
    if (status === "failed" && failedPrePush
        && ["blocked", "environment_error"].includes(failedPrePush.state)
        && task.cwd) {
      task.summary.status = "verifying";
      task.summary.detail = "继续交付；独立 Build-Fix 结果保留，不自动重跑";
      this.markBuildFixResuming(task);
      this.persist(task);
      this.bypass(task, "交付重试", this.tryDeliver(task, task.controlEpoch));
      return { ...task.summary };
    }
    if (status === "verifying" && evidenceStopped && delivery?.evidence_gap) {
      // 人点“重试”只重新打开平台取证预算；它不是授权主 Agent 在没有
      // 报错时重跑编码，也不应凭空消耗 CI 修复轮次。
      const gap = delivery.evidence_gap;
      gap.state = "retrying";
      gap.attempts = 0;
      gap.retry_deadline = new Date(
        Date.now() + this.repairEvidenceBudgetMs()).toISOString();
      gap.notified_at = undefined;
      delivery.pipeline = "failed(人工要求重新取证)";
      delivery.waiting_on = "正在重新拉取流水线具体报错，尚未派 Agent";
      task.summary.detail = delivery.waiting_on;
      this.persist(task);
      const max = this.repairBudget(task);
      this.bypass(task, "人工重试流水线失败证据",
        this.dispatchCiRepair(task, gap.sha, gap.failure_log ?? "",
          max, task.controlEpoch));
      return { ...task.summary };
    }
    if (status === "verifying" && delivery?.stalled && delivery.loop?.state === "halted"
        && this.activeFeedbackResult(task)) {
      const failure = this.recordActiveFeedbackResult(task);
      if (failure) {
        const verdict = classifyDeliveryFailure(failure, "receipt");
        if (verdict.disposition !== "stall") {
          delivery.stalled = undefined;
          delivery.stall_class = undefined;
          delivery.waiting_on = undefined;
          delivery.verify_deadline = undefined;
          delivery.loop.feedback_receipt_retry_for = undefined;
        }
        if (verdict.disposition === "dispatch" || verdict.disposition === "repair") {
          delivery.loop.state = "repairing";
          this.enqueueRepair(task, this.feedbackReceiptRepairPrompt(failure), "已重新交给 Agent 补齐逐条反馈回执");
        } else if (verdict.disposition === "retry") {
          this.holdWithRecovery(task, failure, task.controlEpoch);
        } else {
          this.markVerificationStalled(task, failure, verdict.stall_class);
        }
        return this.project(task);
      }
    }
    // 检视轮因缺逐条回执停机时,generic retry 曾把 loop 连同批注 id、
    // review_source 一起清空——批注停在 sent、恢复意图全丢,唯一出路
    // 变成删批注(e2e-picky-20260830 双复现,MFC-003)。这里改成保留
    // 检视账,派一条"只补回执"的窄使命,不清 loop、不烧无关修复。
    if (status === "verifying") {
      const loop = task.summary.delivery?.loop;
      const pendingReview = loop?.kind === "review"
        && loop.review_source === "workspace"
        ? unansweredAnnotations(this.annotations(task).list(),
            loop.workspace_review_annotation_ids ?? [])
        : [];
      if (loop && pendingReview.length) {
        loop.state = "repairing";
        loop.diagnosis = undefined;
        // 人明确点了重跑，这是一次新的恢复尝试；新会话仍应先自己补救
        // 一次格式/落盘疏漏，不能因为上一会话用过自动预算就立即停机。
        task.summary.delivery!.stalled = undefined;
        task.summary.delivery!.stall_class = undefined;
        task.summary.delivery!.waiting_on = undefined;
        task.summary.delivery!.verify_deadline = undefined;
        task.summary.delivery!.pipeline = "人工重跑,补齐检视回执";
        this.enqueueRepair(task, [
          "上一轮检视修改已经完成,但缺少机器可核对的逐条回执,系统据此停下。",
          "本次使命只有一件事:复核当前 HEAD 上这些意见的落实情况并补写回执;",
          "不要重新修改代码,除非复核发现某条意见确实没有落实。",
          this.reviewReceiptInstructionsFor(task, pendingReview),
        ].join("\n"), "人工重跑:复核当前 HEAD 并补齐逐条检视回执");
        return { ...task.summary };
      }
    }
    // 外部交付接口停机只需要宿主重试 MR / 流水线。旧实现把任务重新
    // 入 Agent 队列，模型醒来后只能读到 external_verify 再原样结束：
    // 用户白等一轮还多烧 token。没有修复环、没有证据缺口时，清掉
    // 上一轮错误并直接继续交付。整理失败同样属于宿主交付失败，
    // 不能只恢复 verifying，却让 failed 重新启动编码 Agent。
    if (delivery && ((status === "verifying" && delivery.stalled)
          || (status === "failed" && delivery.skipped))
        && !delivery.evidence_gap
        // 生产任务必须已经离开可编辑步骤。历史工作流以 end 表示 Agent
        // 已收口，新工作流以 external_verify 表示宿主等待；两者都只该
        // 续宿主交付。无 host 的纯交付演练没有内核状态文件。
        && (this.atHostDeliveryWait(task)
          || (status === "verifying" && !this.options.host))) {
      task.summary.status = "verifying";
      delete task.summary.completed_at;
      delivery.pipeline = "人工重跑,待重新验证";
      delivery.stalled = undefined;
      delivery.stall_class = undefined;
      delivery.verify_deadline = undefined;
      delivery.skipped = undefined;
      delivery.waiting_on = undefined;
      task.summary.detail = actor
        ? `人工重新尝试交付(${actor})` : "人工重新尝试交付";
      this.markBuildFixResuming(task);
      this.persist(task);
      this.bypass(task, "人工重新尝试交付",
        this.tryDeliver(task, task.controlEpoch));
      return this.project(task);
    }
    if (status === "verifying" && task.summary.delivery) {
      task.summary.delivery.loop = undefined;
      task.summary.delivery.evidence_gap = undefined;
      task.summary.delivery.pipeline = "人工重跑,待重新验证";
      // 人工背书"再试一次":停摆账本清掉,自愈预算重新开表。
      task.summary.delivery.stalled = undefined;
      task.summary.delivery.stall_class = undefined;
      task.summary.delivery.verify_deadline = undefined;
      // 失败原因属于上一轮事故；续推已经受理后继续把它渲染成
      // “交付已阻止”，会与正在运行的新状态互相矛盾。历史仍在诊断包
      // 与服务日志里，当前态只保留这一轮的事实。
      task.summary.delivery.skipped = undefined;
      task.summary.delivery.waiting_on = undefined;
    }
    if (status === "failed" && delivery) {
      delivery.skipped = undefined;
      delivery.waiting_on = undefined;
    }
    task.summary.status = "queued";
    delete task.summary.completed_at;
    task.summary.detail = actor
      ? `人工重跑(${actor}),续接内核当前步骤` : "人工重跑,续接内核当前步骤";
    task.resume = true;
    this.persist(task);
    this.queue.push(id);
    this.bypass(undefined, "任务泵", this.pump());
    return { ...task.summary };
  }

  /** 已合入任务的继续修改：保留任务、目录和缓存，显式开始新的内核流程。 */
  async continueDelivery(id: string, text: string, requestId: string, actor: string, review?: TaskContinuation["review"]): Promise<TaskSummary> {
    let task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (!/^[a-zA-Z0-9-]{8,80}$/.test(requestId)) throw new TaskControlError("继续修改请求编号无效");
    const message = text.trim();
    if (!message || message.length > 12_000) throw new TaskControlError("请填写本次修改要求（不超过 12000 字）");
    if (task.summary.luban_account && task.summary.luban_account !== actor) throw new TaskControlError("只有任务责任人可以继续修改");
    if (task.summary.continuation?.id === requestId && task.summary.continuation.state === "active") return this.project(task);
    if (task.summary.delivery_history?.some(item => item.archive === requestId)) {
      throw new TaskControlError("这次继续修改请求已结束，请重新填写本次修改要求");
    }
    const pending = continuationPending(task.summary);
    if (task.summary.status !== "completed" || this.isRequirementAnalysis(task) || task.summary.origin === "issue") {
      throw new TaskControlError("请在 MR 已合入的具体代码任务中继续修改；主任务请打开对应子任务");
    }
    const blocked = finalMrContinuationBlock(task.summary);
    if (blocked) throw new TaskControlError(blocked);
    const release = this.beginHistoryMutation(id);
    try {
      if (!this.options.host) throw new TaskControlError("当前部署没有启用需求内核");
      if (task.finalMrAnalysis) await task.finalMrAnalysis.work;
      if (!pending && !["merged", "已合入"].includes(task.summary.delivery?.mr_state ?? "")) {
        throw new TaskControlError("当前任务没有已合入的 MR，不能开始下一次交付");
      }
      if (task.driver || task.container || task.containerReopen || task.prepushActive || task.assistantActive
          || task.mergeSettlement || task.deliveryActive || task.evidenceRetryActive
          || task.transportActive || task.hostActionActive || task.mrCreateActive
          || task.reviewOutboxFlush || hasAuxiliarySessions(task)) {
        throw new TaskControlError("上一轮执行仍在结束，请稍后继续修改");
      }
      const previous = task.summary;
      const branch = previous.continuation && pending ? previous.continuation.branch : previous.delivery?.source_branch;
      const baseline = continuationTarget(previous);
      if (!branch || !baseline) throw new TaskControlError("历史交付缺少工作分支或基准分支，无法继续修改");
      const tsPrepared = this.isTsTaskFlow(task) && pending && !!task.cwd && tsContinuationHasStarted(task.cwd, branch);
      if (task.cwd && existsSync(task.cwd)) {
        const state = new KernelHost({ kernelRoot: this.options.host.kernelRoot,
          workspace: task.cwd, taskId: id, transcriptPath: join(previous.workspace, "transcript.jsonl") }).flowState();
        if (state && !state.terminal && !tsPrepared && !(pending && !this.isTsTaskFlow(task) && state.current === "config_confirm")) {
          throw new TaskControlError(`内核仍在 ${state.current}，不能重置代码目录`);
        }
      }
      const continuation: TaskContinuation = pending ? { ...previous.continuation!, state: "preparing", error: undefined }
        : { id: requestId, text: message, actor, at: new Date().toISOString(), state: "preparing", branch, baseline, ...(review ? { review } : {}) };
      if (pending && (requestId !== continuation.id || message !== continuation.text)) throw new TaskControlError("上次准备尚未完成，请先按已保存的要求重试");
      snapshotContinuation(previous, task.cwd, continuation.id);
      // 替换运行对象，使旧监听与迟到回调仍属于旧对象；任务 ID 和累计用量保留。
      task.controlEpoch += 1;
      discardRetainedSession(task);
      const replacement: TaskState = { summary: { ...structuredClone(previous), continuation },
        cwd: task.cwd, humanGate: task.humanGate, tokenUsage: task.tokenUsage,
        controlEpoch: task.controlEpoch, assistantEpoch: 0 };
      task = replacement;
      this.tasks.set(id, task);
      task.summary.detail = "正在从最新基准准备继续修改，保留原目录与构建缓存";
      this.writeTaskState(task, true);
      this.removeFromQueue(id);
      await Promise.all([this.deliverySummaries.stopTask(id), this.deliveryExperiences.stopTask(id), this.deliveryImprovements.stopTask(id), awaitTaskDeliveryAnalytics(previous)]);
      const repo = task.summary.repo_url ?? this.effectiveDefaultRepo();
      if (!repo) throw new TaskControlError("任务没有配置代码仓");
      validateRepositoryAddress(repo);
      if (/^[a-z][a-z\d+.-]*:/i.test(repo) && !/^(?:https?|file):\/\//i.test(repo)
          && !/^[a-z]:[\\/]/i.test(repo)) throw new TaskControlError("代码仓传输协议不受支持");
      const sandbox = this.prepareHostGitSandbox(this.options.gitCredential?.(task.summary.luban_account));
      try {
        if (!task.cwd || !existsSync(task.cwd)) {
          task.cwd = await this.cloneRepo(task.summary.workspace, sandbox,
            this.options.gitCredential?.(task.summary.luban_account), repo, baseline);
          this.writeTaskState(task, true);
        }
        if (!tsPrepared) await resetContinuationBranch({ cwd: task.cwd, repo, branch, baseline, sandbox });
      } finally { this.cleanupHostGitCredential(sandbox); }
      if (this.shuttingDown) throw new TaskControlError("服务正在关闭，请重启后重试继续修改");
      const original = snapshotContinuation(task.summary, task.cwd, continuation.id);
      archiveContinuationRuntime(task.summary.workspace, continuation.id, new TaskHostLedger(task.summary).path);
      if (this.isTsTaskFlow(task)) {
        initializeNextTsDelivery({ cwd: task.cwd!, workspace: previous.workspace, taskId: id,
          ticket: previous.ticket ?? id, branch, baseline, badge: previous.luban_account ?? actor });
      } else await new KernelHost({ kernelRoot: this.options.host.kernelRoot, python: this.options.host.python,
        workspace: task.cwd!, fileAccessRoot: task.summary.workspace,
        transcriptPath: join(task.summary.workspace, "transcript.jsonl"), taskId: id }).initializeNextDelivery();
      if (this.shuttingDown) throw new TaskControlError("服务正在关闭，请重启后重试继续修改");
      restoreContinuationReview(task.summary.workspace, continuation);
      if (continuation.review) {
        const assigned = this.annotations(task).list().find(item => item.id === continuation.review!.id);
        if (assigned) this.bypass(task, "保存返工轮次", this.reviewRoundArchive(task).submitted([assigned]));
      }
      const summary = task.summary;
      summary.delivery_history = [...(original.delivery_history ?? []), {
        id: original.delivery_generation ?? "initial", started_at: original.delivery_started_at ?? original.created_at,
        completed_at: original.completed_at ?? continuation.at, delivery: original.delivery,
        request: original.continuation?.text, archive: continuation.id,
      }];
      summary.delivery_generation = continuation.id;
      summary.delivery_started_at = new Date().toISOString();
      summary.continuation = { ...continuation, state: "active" };
      for (const key of ["delivery", "delivery_selection", "waiting", "progress", "execution_plan", "control",
        "completed_at", "baseline_build", "notify", "feedback", "feedback_error", "focus", "status_label",
        "repair_stopped", "execution_plan_alerts", "workspace_reclaimed_at", "ticket_correction"] as const) delete summary[key];
      summary.baseline = baseline;
      summary.lane = "局部修改";
      summary.status = "queued";
      summary.detail = "继续修改已受理，沿用原任务和代码目录";
      task.humanGate = new HumanGate(join(summary.workspace, "waiting.json"));
      task.resume = false;
      try { this.persist(task, true, true); }
      catch (error) {
        task.summary = { ...previous, continuation };
        throw error;
      }
      try {
        const log = new EventLog(this.eventLogPath(id), event => this.bypass(task, "记录继续修改", this.options.projection?.appendEvent(event)));
        log.append({ eventId: log.lastEventId() + 1, taskId: id, sessionId: "main", ts: continuation.at,
          kind: "user_message", payload: { text: continuation.text, actor, via: "continue_delivery" } });
        recordTaskHostInstruction(summary, continuation.text, actor);
      } catch (error) { this.options.log?.(`继续修改要求已随任务保存，时间线记录失败：${String(error)}`); }
      this.queue.push(id);
      this.bypass(undefined, "任务泵", this.pump());
      return this.project(task);
    } catch (error) {
      if (task && continuationPending(task.summary)) {
        task.summary.status = "completed";
        task.summary.continuation!.state = "failed";
        task.summary.continuation!.error = String(error);
        task.summary.detail = `继续修改准备未完成：${String(error)}。修改要求已保存，可重试`;
        this.writeTaskState(task);
        this.replayProjection(task);
      }
      throw error;
    } finally { release(); }
  }

  /** 从头重跑不是 retry：它原位覆盖同一个 task-N，只继承下单配置与
   * 结构关系，不继承工作区、流程进度、人工卡、交付结果或检视记录。 */
  async rerunFromStart(id: string): Promise<TaskSummary> {
    const release = this.beginHistoryMutation(id);
    try {
      return await this.rerunFromStartLocked(id);
    } finally {
      release();
    }
  }

  private async rerunFromStartLocked(id: string): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (continuationPending(task.summary)) throw new TaskControlError("继续修改尚未准备完成，请先从继续修改入口重试");
    if (!HARD_DELETE_STATUSES.includes(task.summary.status)) {
      throw new TaskControlError(
        `任务 ${id} 当前是 ${task.summary.status}，只有 completed/failed/canceled`
        + " 的任务可以从头重跑",
      );
    }
    if (task.driver || task.container || task.containerReopen
        || task.prepushActive || task.assistantActive
        || task.mergeSettlement || task.evidenceRetryActive
        || task.repairEvidenceRetryActive
        || task.deliveryRecoveryActive || task.reviewOutboxFlush || task.finalMrAnalysis?.running || this.deliveryImprovements.isRunning(id)) {
      throw new TaskControlError(
        `任务 ${id} 仍有执行资源或后台收尾动作，暂不能从头重跑`,
      );
    }
    const generatedChildren = task.summary.requirement_graph?.repositories
      .flatMap((repository) => repository.task_id && repository.task_id !== id ? [repository.task_id] : [])
      ?? [];
    if (generatedChildren.length) {
      throw new TaskControlError(
        `该跨仓父任务已生成子任务 ${generatedChildren.join("、")}；`
        + "原位重跑会造成重复拆单，请在对应子任务上分别从头重跑",
      );
    }
    const source = task.summary;
    const preserveUndefinedRepositorySkills =
      source.repository_skills === undefined;
    const workspace = resolve(this.options.dataDir, id);
    const dataRoot = resolve(this.options.dataDir);
    const backup = join(dataRoot, `.${id}.rerun-${randomUUID()}`);
    const createOptions = {
      title: source.title,
      account: source.luban_account,
      repo: source.repo_url,
      repos: source.repositories ? [...source.repositories] : undefined,
      collaborators: source.collaborators ? [...source.collaborators] : undefined,
      collaboratorsTrusted: true,
      requirementAnalysis: source.requirement_analysis_requested === true,
      lane: source.lane,
      ticket: source.ticket,
      baseline: source.baseline,
      model: source.model_choice ? { ...source.model_choice } : undefined,
      repairRounds: source.repair_rounds,
      repositorySupplementResolved: source.repository_supplement_resolved,
      workflowProfile: source.workflow_profile,
      workflowProfileWarning: source.workflow_profile_warning,
      requirementDocumentName: source.requirement_document?.name,
      requirementBundleName: source.requirement_document?.bundle_name,
      requirementAssets: loadRequirementAssets(
        workspace, source.requirement_document),
      requirementSources: loadRequirementSources(workspace, source.requirement_document),
      requirementWarnings: source.requirement_document?.warnings,
      internalRequirement: Boolean(source.parent_task_id),
      parentTaskId: source.parent_task_id,
      blockedBy: source.blocked_by ? [...source.blocked_by] : undefined,
      repositorySkills: preserveUndefinedRepositorySkills
        ? undefined
        : source.repository_skills!.map((item) => ({ ...item })),
      businessModuleId: source.parent_task_id ? undefined : source.business_module?.id,
      businessModules: (source.business_modules ?? []).map((module) => ({
        ...module,
        assets: module.assets.map((asset) => ({ ...asset })),
      })),
      businessModuleSourceWorkspace: backup,
      repositoryProfiles: source.repository_profiles?.map((item) => ({ ...item })),
      hostSkillSnapshotSourceWorkspace: backup,
      preserveUndefinedRepositorySkills,
      reuseTaskId: id,
      deferQueue: true,
    };

    if (dirname(workspace) !== dataRoot) {
      throw new TaskControlError(`任务 ${id} 的重建路径越过数据目录边界`);
    }
    if (existsSync(workspace) && !lstatSync(workspace).isSymbolicLink()) {
      const realRoot = realpathSync(dataRoot);
      const realWorkspace = realpathSync(workspace);
      if (dirname(realWorkspace) !== realRoot) {
        throw new TaskControlError(`任务 ${id} 的真实路径越过数据目录边界`);
      }
    }
    const hadWorkspace = existsSync(workspace);
    let movedWorkspace = false;

    try {
      if (this.options.projection) {
        await this.options.projection.deleteTask(id, true);
      }
      // 数据库事务期间原现场保持原位；这样进程若在 await 中退出，重启
      // 仍能从 task.json 恢复并重放投影。其后的替换均为同步文件操作。
      if (hadWorkspace) {
        renameSync(workspace, backup);
        movedWorkspace = true;
      }
      this.removeFromQueue(id);
      this.tasks.delete(id);
      const replacement = this.create(source.requirement, createOptions);
      this.reviews.purgeTask(id);
      this.options.notifier?.purgeTask(id);
      if (hadWorkspace) removeTaskTree(backup);
      try { removeTaskTree(reviewArchiveDirectory(this.options.dataDir, id)); }
      catch (error) { this.options.log?.(`任务 ${id} 清理旧检视改动失败：${String(error)}`); }
      this.queue.push(id);
      this.bypass(undefined, "任务泵", this.pump());
      return replacement;
    } catch (error) {
      this.removeFromQueue(id);
      this.tasks.delete(id);
      removeTaskTree(workspace);
      if (movedWorkspace && existsSync(backup)) renameSync(backup, workspace);
      this.tasks.set(id, task);
      this.persist(task);
      throw error;
    }
  }

  /** 管理员彻底删除一张真终态历史。外部 Git/MR 本身不属于 Cloud
   * 存储，不在此处远程销毁；Cloud 内的工作区、凭据、检视、引用和
   * PostgreSQL 投影全部清理。 */
  async hardDeleteHistory(id: string): Promise<TaskDeletionResult> {
    const release = this.beginHistoryMutation(id);
    try {
      return await this.hardDeleteHistoryLocked(id);
    } finally {
      release();
    }
  }

  private async hardDeleteHistoryLocked(id: string): Promise<TaskDeletionResult> {
    const taskNumber = /^task-(\d+)$/.exec(id)?.[1];
    const numericId = Number(taskNumber);
    if (!taskNumber || !Number.isSafeInteger(numericId) || numericId < 1) {
      throw new NotFoundError(`任务 ${id} 不存在`);
    }
    const task = this.tasks.get(id);
    if (task && !HARD_DELETE_STATUSES.includes(task.summary.status)) {
      throw new TaskControlError(
        `任务 ${id} 当前是 ${task.summary.status}，只能彻底删除 `
        + "completed/failed/canceled 的历史任务",
      );
    }
    if (task && (task.driver || task.container || task.containerReopen
        || task.prepushActive || task.assistantActive
        || task.mergeSettlement || task.evidenceRetryActive
        || task.repairEvidenceRetryActive
        || task.deliveryRecoveryActive || task.reviewOutboxFlush || task.finalMrAnalysis?.running || this.deliveryImprovements.isRunning(id))) {
      throw new TaskControlError(
        `任务 ${id} 仍有执行资源或后台收尾动作，拒绝彻底删除`,
      );
    }
    const liveReferences = [...this.tasks.values()].filter((other) =>
      other !== task && !HARD_DELETE_STATUSES.includes(other.summary.status)
      && (other.summary.parent_task_id === id
        || other.summary.blocked_by?.includes(id)));
    if (liveReferences.length) {
      throw new TaskControlError(
        `任务 ${id} 仍被未终止任务 ${liveReferences
          .map((item) => item.summary.id).join("、")} 引用，`
        + "请先让关联任务收口或取消，拒绝删除后改变其调度语义",
      );
    }

    // 先把删除目标解析到 dataDir 的直属 task-N；绝不信 task.json 里的
    // workspace 字段。目录若是软链，后续只 unlink 软链本身，不跟出去。
    const dataRoot = resolve(this.options.dataDir);
    const workspace = resolve(dataRoot, id);
    if (dirname(workspace) !== dataRoot) {
      throw new TaskControlError(`任务 ${id} 的删除路径越过数据目录边界`);
    }
    if (existsSync(workspace) && !lstatSync(workspace).isSymbolicLink()) {
      const realRoot = realpathSync(dataRoot);
      const realWorkspace = realpathSync(workspace);
      if (dirname(realWorkspace) !== realRoot) {
        throw new TaskControlError(`任务 ${id} 的真实路径越过数据目录边界`);
      }
    }

    // projection-only 的历史编号也可能高于本机仍保留的现场。先封存水
    // 位再删，避免下一次重启把已经发出去过的永久链接复用给别的任务。
    this.counter = Math.max(this.counter, numericId);
    this.persistTaskSequence();

    const projection = this.options.projection;
    const projected = projection
      ? await projection.deleteTask(id, Boolean(task))
      : { found: false, deleted: false };
    if (!task && !projected.found) {
      throw new NotFoundError(`任务 ${id} 不存在`);
    }
    if (projected.found && !projected.deleted) {
      throw new TaskControlError(
        `任务 ${id} 的历史状态是 ${projected.status}，只能彻底删除 `
        + "completed/failed/canceled 的历史任务",
      );
    }

    removeTaskTree(reviewArchiveDirectory(this.options.dataDir, id));
    const reviewsRemoved = this.reviews.purgeTask(id);
    const notificationsRemoved = this.options.notifier?.purgeTask(id) ?? 0;
    this.removeFromQueue(id);

    // 清除其余现场对这张任务的结构化引用，避免看板留下点不开的父子
    // 链。逐张严格落盘；失败时保留源任务在内存，管理员可原样重试。
    for (const other of this.tasks.values()) {
      if (other === task) continue;
      let changed = false;
      if (other.summary.parent_task_id === id) {
        delete other.summary.parent_task_id;
        changed = true;
      }
      if (other.summary.blocked_by?.includes(id)) {
        const kept = other.summary.blocked_by.filter((item) => item !== id);
        other.summary.blocked_by = kept.length ? kept : undefined;
        changed = true;
      }
      for (const repository of
        other.summary.requirement_graph?.repositories ?? []) {
        if (repository.task_id === id) {
          delete repository.task_id;
          changed = true;
        }
      }
      if (changed) this.persist(other, true);
    }

    removeTaskTree(workspace);
    this.tasks.delete(id);
    const parent = task?.summary.parent_task_id && this.tasks.get(task.summary.parent_task_id);
    if (parent) this.reconcileRequirementParent(parent);
    return {
      id,
      deleted: true,
      local_task: Boolean(task),
      projection_task: projected.found,
      reviews_removed: reviewsRemoved,
      notifications_removed: notificationsRemoved,
    };
  }

  private beginHistoryMutation(id: string): () => void {
    if (this.historyMutationActive.has(id)) {
      throw new TaskControlError(`任务 ${id} 正在准备继续修改、清空重跑或删除，请勿重复操作`);
    }
    this.historyMutationActive.add(id);
    return () => this.historyMutationActive.delete(id);
  }

  /** 举卡与提交共用方案、依赖合法性校验。单号与分工可在确认时填写。 */
  private requirementGraphSchedule(
    task: TaskState,
  ): {
    graph: RequirementGraph;
    order: string[];
    incoming: Map<string, string[]>;
  } {
    this.refreshRequirementGraph(task);
    const graph = task.summary.requirement_graph;
    // stage=analysis 时只认 Agent 机读产物成功解析后的 ready。下单初始化
    // 的候选仓占位图即使“覆盖全部仓库”也不能通过；无改动仓只需要有
    // assessment，不需要、也不允许伪造交付节点。
    if (!graph || (graph.stage === "analysis"
        && graph.projection_state !== "ready")) {
      const reason = graph?.projection_error
        ? `：${graph.projection_error}` : "";
      throw new NotFoundError(
        `模块拆分与依赖图尚未生成完整${reason}。请让 Agent 补齐后再确认`,
      );
    }
    const artifact = currentRequirementPlan(task.summary, task.cwd);
    if (!artifact?.content.trim()) {
      throw new NotFoundError("全局设计正文尚未生成，请先让 Agent 补齐 Story");
    }
    // 真实前置合入后从最新基线启动；无依赖的单元各自分支、MR 并行。
    const ids = new Set(graph.repositories.map((repository) => repository.id));
    const prerequisites = new Map<string, string[]>();
    for (const id of ids) prerequisites.set(id, []);
    for (const edge of graph.dependencies) {
      if (!ids.has(edge.from) || !ids.has(edge.to) || edge.from === edge.to) {
        throw new NotFoundError("需求图包含无效依赖，请让 Agent 修正后再确认");
      }
      // `from 依赖 to`：from 的前置项是 to。
      prerequisites.get(edge.from)!.push(edge.to);
    }
    const remaining = new Set(ids);
    const order: string[] = [];
    while (remaining.size) {
      const ready = [...remaining].filter((id) =>
        (prerequisites.get(id) ?? []).every((parent) => !remaining.has(parent)));
      if (!ready.length) throw new NotFoundError("仓库依赖存在循环，不能生成任务");
      ready.forEach((id) => { remaining.delete(id); order.push(id); });
    }
    return { graph, order, incoming: prerequisites };
  }

  private requirementPlanForReview(task: TaskState): RequirementGraph {
    try { if (task.cwd) prepareAnalysisPlanSubmission(task.cwd, task.summary); }
    catch (error) { this.refreshRequirementGraph(task); throw error; }
    const { graph } = this.requirementGraphSchedule(task);
    const previous = graph.review_snapshot;
    if (previous?.projection_sha256 === graph.projection_sha256 && previous?.chain_sha256 === graph.chain_sha256 && previous) {
      const card = task.humanGate.get(previous.waiting_id);
      if (card?.status === "resolved" && [card.decision, ...Object.values(card.answers ?? {})].some(confirmsRequirementGraph)) {
        throw new NotFoundError("该版方案已获批准");
      }
    }
    return graph;
  }

  /** 在保存人工决定前检查单号，实际建单仍在决定落盘后。 */
  private requirementGraphPlan(
    task: TaskState,
    assignmentOverrides?: Record<string, string>,
    ticketOverrides?: Record<string, string>,
  ) {
    const schedule = this.requirementGraphSchedule(task);
    const { graph, incoming } = schedule;
    const ticketFor = (repository: RequirementGraph["repositories"][number]) =>
      (ticketOverrides?.[repository.id] ?? repository.ticket ?? task.summary.ticket)?.trim();
    if (this.options.host && (!this.options.host.repoPath || task.summary.requirement_analysis_confirmation_required)) {
      const missing = graph.repositories.find((repository) => !ticketFor(repository));
      if (missing) {
        throw new TaskControlError(
          `请为交付单元「${missing.scope?.name ?? missing.name}」填写 AR `
          + "单号——下单时未填单号的需求,确认拆分时逐单元补齐");
      }
    }
    // 只执行已确认的真实依赖；同仓不能自动推导串行。
    const dependsOn = (from: string, target: string): boolean =>
      (incoming.get(from) ?? []).some(id => id === target || dependsOn(id, target));
    for (let i = 0; i < graph.repositories.length; i++) {
      const left = graph.repositories[i];
      for (const right of graph.repositories.slice(i + 1)) {
        if (repositoryIdentity(left.url) !== repositoryIdentity(right.url)
            || dependsOn(left.id, right.id) || dependsOn(right.id, left.id)) continue;
        const leftTicket = ticketFor(left), rightTicket = ticketFor(right);
        // 已建单任务沿用持久化的执行安排，不因新建单规则阻断旧任务材料恢复。
        if (graph.stage !== "confirmed" && leftTicket && leftTicket === rightTicket) {
          throw new TaskControlError(`同仓并行单元「${left.scope?.name ?? left.name}」与「${right.scope?.name ?? right.name}」不能共用 AR ${leftTicket}，请填写不同单号；只有真实依赖才应安排串行`);
        }
      }
    }
    return schedule;
  }

  /** 主任务采用“一个主责任人 + 多位共同开发者”。协作者参与澄清，
   * 但最终确认和任务控制仍只有主责任人，避免多人同时改写结论。 */
  setRequirementCollaborators(
    id: string,
    accounts: string[],
  ): TaskSummary {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (!this.isRequirementAnalysis(task)) {
      throw new NotFoundError("只有需求分析主任务可以邀请共同开发者");
    }
    this.refreshRequirementGraph(task);
    const graph = task.summary.requirement_graph;
    // 单仓需求也支持邀请协作者参与澄清和方案检视。
    if (!graph || !graph.repositories.length) {
      throw new NotFoundError("需求图尚未生成，暂不能邀请共同开发者");
    }
    if (graph.stage === "confirmed"
        || graph.repositories.some((repository) => repository.task_id)) {
      throw new TaskControlError("仓库任务已经生成，主任务协作成员不能再调整");
    }
    const owner = task.summary.luban_account;
    const normalized = [...new Set(accounts.map((account) => account.trim())
      .filter((account) => account && account !== owner))];
    if (normalized.length > 20) {
      throw new TaskControlError("一个跨仓主任务最多邀请 20 位共同开发者");
    }
    for (const account of normalized) {
      const readiness = this.options.collaborationAssigneeReadiness?.(account);
      if (readiness && !readiness.ready) {
        throw new TaskControlError(
          `${account} 的个人设置尚未就绪：${readiness.missing.join("、")}`,
        );
      }
    }
    task.summary.collaborators = normalized;
    this.persist(task);
    return { ...task.summary };
  }

  /** 人工分工是主任务契约的一部分，不是 create 子任务时临时拼的参数。
   * 全量提交避免半张图新、半张图旧；就绪校验失败时一项都不落盘。 */
  assignRequirementRepositories(
    id: string,
    assignments: Record<string, string> | undefined,
    tickets?: Record<string, string>,
  ): TaskSummary {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (!this.isRequirementAnalysis(task)) {
      throw new NotFoundError("只有需求分析主任务可以委派交付单元责任人");
    }
    this.refreshRequirementGraph(task);
    const graph = task.summary.requirement_graph;
    // 单仓拆分:单元 ≥1 即可分工(每个单元一行,单元数由图说了算)。
    if (!graph || !graph.repositories.length) {
      throw new NotFoundError("需求图尚未生成，暂不能分工");
    }
    if (graph.stage === "confirmed"
        || graph.repositories.some((repository) => repository.task_id)) {
      throw new TaskControlError("仓库任务已经生成，责任人不能在主任务上改派");
    }
    const ids = new Set(graph.repositories.map((repository) => repository.id));
    const submitted = Object.keys(assignments ?? {});
    const unknown = submitted.filter((repositoryId) => !ids.has(repositoryId));
    const missingRepositories = assignments ? [...ids].filter((repositoryId) =>
      !Object.prototype.hasOwnProperty.call(assignments, repositoryId)) : [];
    const ticketKeys = Object.keys(tickets ?? {});
    const unknownTickets = ticketKeys.filter((repositoryId) => !ids.has(repositoryId));
    if (unknown.length || missingRepositories.length
        || unknownTickets.length) {
      throw new TaskControlError("请为需求图中的每个仓库完整选择责任人后再保存");
    }
    const normalized = new Map<string, string>();
    const normalizedTickets = new Map<string, string>();
    for (const repository of graph.repositories) {
      const account = String((assignments ? assignments[repository.id] : repository.assignee ?? task.summary.luban_account) ?? "").trim();
      if (!account) {
        throw new TaskControlError(`仓库 ${repository.name} 尚未选择责任人`);
      }
      const readiness = this.options.collaborationAssigneeReadiness?.(account);
      if (readiness && !readiness.ready) {
        throw new TaskControlError(
          `${account} 的个人设置尚未就绪：${readiness.missing.join("、")}`,
        );
      }
      normalized.set(repository.id, account);
      const ticket = String(tickets?.[repository.id]
        ?? repository.ticket ?? task.summary.ticket ?? "").trim();
      if (!ticket) {
        throw new TaskControlError(`仓库 ${repository.name} 尚未填写 AR 单号`);
      }
      if (/\s/.test(ticket)) {
        throw new TaskControlError(`仓库 ${repository.name} 的 AR 单号不能含空白字符`);
      }
      normalizedTickets.set(repository.id, ticket);
    }
    for (const repository of graph.repositories) {
      repository.assignee = normalized.get(repository.id)!;
      repository.ticket = normalizedTickets.get(repository.id)!;
    }
    this.persist(task);
    return { ...task.summary };
  }

  /** 方案确认卡里的分工草稿要边填边落盘。它和最终确认是两件事：
   * 这里允许只填一部分，切换任务、刷新页面后仍能恢复；真正创建子任务
   * 时仍由 assignRequirementRepositories 做全量完整性与就绪校验。 */
  saveRequirementRepositoryAssignmentDraft(
    id: string,
    assignments: Record<string, string>,
    tickets?: Record<string, string>,
  ): TaskSummary {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (!this.isRequirementAnalysis(task)) {
      throw new NotFoundError("只有需求分析主任务可以保存交付单元分工草稿");
    }
    this.refreshRequirementGraph(task);
    const graph = task.summary.requirement_graph;
    if (!graph || !graph.repositories.length) {
      throw new NotFoundError("需求图尚未生成，暂不能保存分工草稿");
    }
    if (graph.stage === "confirmed"
        || graph.repositories.some((repository) => repository.task_id)) {
      throw new TaskControlError("仓库任务已经生成，责任人不能在主任务上改派");
    }
    const ids = new Set(graph.repositories.map((repository) => repository.id));
    const unknown = [...Object.keys(assignments), ...Object.keys(tickets ?? {})]
      .filter((repositoryId) => !ids.has(repositoryId));
    if (unknown.length) {
      throw new TaskControlError(
        `分工草稿包含已失效的交付单元：${[...new Set(unknown)].join("、")}`,
      );
    }
    for (const repository of graph.repositories) {
      if (Object.prototype.hasOwnProperty.call(assignments, repository.id)) {
        const account = String(assignments[repository.id] ?? "").trim();
        if (account) {
          const readiness = this.options.collaborationAssigneeReadiness?.(account);
          if (readiness && !readiness.ready) {
            throw new TaskControlError(
              `${account} 的个人设置尚未就绪：${readiness.missing.join("、")}`,
            );
          }
          repository.assignee = account;
        } else {
          delete repository.assignee;
        }
      }
      if (tickets
          && Object.prototype.hasOwnProperty.call(tickets, repository.id)) {
        const ticket = String(tickets[repository.id] ?? "").trim();
        if (/\s/.test(ticket)) {
          throw new TaskControlError(
            `仓库 ${repository.name} 的 AR 单号不能含空白字符`,
          );
        }
        if (ticket) repository.ticket = ticket;
        else delete repository.ticket;
      }
    }
    this.persist(task);
    return { ...task.summary };
  }

  /** 同一需求广播：先落盘，再通知正在运行的 Agent；其他任务继续时读取。 */
  private syncCrossRepositoryUpdates(task: TaskState): void {
    const parent = task.summary.parent_task_id
      ? this.tasks.get(task.summary.parent_task_id) : task;
    if (!parent) return;
    try {
      syncCrossRepositoryGroup(parent, this.tasks.values(), (member) => { this.persist(member); this.refreshOwnerInputs(member); });
    } catch (error) {
      this.options.log?.(`[cross-repo-update] ${task.summary.id} 历史通知补齐失败，保留已有记录: ${error}`);
    }
  }

  async publishCrossRepositoryUpdate(
    id: string,
    author: string,
    text: string,
  ): Promise<CrossRepositoryUpdate> {
    const source = this.tasks.get(id);
    if (!source) throw new NotFoundError(`任务 ${id} 不存在`);
    const message = text.trim();
    if (!message) throw new TaskControlError("请写清楚发生了什么变化或哪里不确定");
    if (message.length > 8_000) {
      throw new TaskControlError("单条跨仓同步不能超过 8000 字");
    }
    const parentId = source.summary.parent_task_id;
    const parent = parentId ? this.tasks.get(parentId) : undefined;
    const graph = parent?.summary.requirement_graph;
    if (!parent) {
      throw new NotFoundError("该任务不隶属于可协作的跨仓大任务");
    }
    const sourceRepository = graph?.repositories.find((repository) =>
      repository.task_id === source.summary.id);
    const update: CrossRepositoryUpdate = {
      id: `cross-${randomUUID()}`,
      parent_task_id: parentId!,
      source_task_id: source.summary.id,
      source_repository: sourceRepository?.name ?? source.summary.repo_url,
      author,
      text: message,
      target_task_ids: [],
      created_at: new Date().toISOString(),
    };
    const recorded = syncCrossRepositoryGroup(parent, this.tasks.values(),
      (member) => { this.persist(member); this.refreshOwnerInputs(member); }, update).find((item) => item.id === update.id)!;
    // 先落盘再并行入队，一个 Agent 的即时发送失败不影响其他任务。
    await Promise.all([parent.summary.id, ...recorded.target_task_ids].map(async (targetId) => {
      const target = this.tasks.get(targetId);
      if (!target || target.summary.status !== "running") return;
      try {
        const context = crossRepositoryUpdateContext(target);
        if (target.driver) {
          await target.driver.steer([
            `[需求协作通知 · ${author} · ${sourceRepository?.name ?? id}]`,
            message, context,
          ].join("\n"));
        }
      } catch (cause) {
        this.options.log?.(
          `[cross-repo-update] ${update.id} 即时发送 ${targetId} 失败，已落盘待后续注入: ${cause}`);
      }
    }));
    return recorded;
  }

  /** 升级前的子任务只有 chain-plan.md，任务书被拼在长需求末尾。重启时
   * 从父任务已确认图补出独立任务书，并把“需求原文”恢复成用户原文。
   * 只修同时能找到父任务和 task_id 映射的确定形态，无法确认时不猜。 */
  private ensureDeliveryUnitMaterials(task: TaskState): boolean {
    if (!task.summary.parent_task_id) return false;
    const parent = this.tasks.get(task.summary.parent_task_id);
    const repository = parent?.summary.requirement_graph?.repositories
      .find((item) => item.task_id === task.summary.id);
    if (!parent || !repository) return false;
    const workspace = task.summary.workspace;
    const hasChain = hasDeliverySeed(workspace, DELIVERY_CHAIN);
    const hasUnit = hasDeliverySeed(workspace, DELIVERY_UNIT);
    const requirementPolluted = task.summary.requirement
      !== parent.summary.requirement
      && task.summary.requirement.startsWith(parent.summary.requirement)
      && task.summary.requirement.includes("本单元任务书");
    if (hasChain && hasUnit && !requirementPolluted) {
      return false;
    }
    const { order, incoming } = this.requirementGraphPlan(parent);
    if (!hasChain) {
      const artifact = currentRequirementPlan(parent.summary, parent.cwd);
      if (!artifact?.content) return false;
      publishDeliveryDocument(workspace, DELIVERY_CHAIN, artifact.content);
    }
    if (!hasUnit) {
      publishDeliveryDocument(workspace, DELIVERY_UNIT, deliveryUnitBrief(parent.summary, repository, order, incoming));
    }
    if (requirementPolluted) {
      task.summary.requirement = parent.summary.requirement;
      task.summary.requirement_document = parent.summary.requirement_document
        ? structuredClone(parent.summary.requirement_document) : undefined;
      materializeRequirementAssets(parent.summary.workspace, task.summary.workspace, task.summary.requirement_document);
      materializeRequirementSources(parent.summary.workspace, task.summary.workspace, task.summary.requirement_document);
      storeRequirementDocument(task.summary.workspace,
        task.summary.requirement, task.summary.requirement_document);
      this.persist(task);
    }
    this.options.log?.(
      `任务 ${task.summary.id} 已补齐开发任务说明与需求设计入口`);
    return true;
  }

  /** 人工确认全局 Story（旧版 CHAIN）后，把图上的模块交付单元落成现有普通任务。
   * 可重入:已有 task_id 的单元跳过(第 N 个单元 create 抛错或中途重启后
   * 重试,不许把前面的单元再建一遍);每建一个就 persist——task_id 只写
   * 内存的话,重启即失忆,重试必出重复任务。 */
  private createRepositoryDeliveries(task: TaskState): void {
    const { graph, order, incoming } = this.requirementGraphPlan(task);
    if (graph.repositories.length === 0) {
      graph.stage = "confirmed";
      task.summary.detail = "分析结论已确认：候选仓均无需修改，未生成开发任务";
      this.persist(task);
      this.adoptRequirementStory(task);
      return;
    }
    if (graph.repositories.every((repository) => repository.task_id)) {
      graph.stage = "confirmed";
      this.persist(task);
      this.adoptRequirementStory(task);
      return;
    }
    const artifact = currentRequirementPlan(task.summary, task.cwd);
    if (!artifact?.content) {
      throw new TaskControlError(
        "已确认的需求设计暂时无法读取，未生成子任务；请刷新后重试");
    }
    if (graph.repositories.length === 1) {
      if (!this.isTsTaskFlow(task)) {
        publishDeliveryDocument(task.summary.workspace, DELIVERY_CHAIN, artifact.content);
        publishDeliveryDocument(task.summary.workspace, DELIVERY_UNIT, deliveryUnitBrief(task.summary, graph.repositories[0], order, incoming));
      }
      graph.stage = "confirmed";
      graph.repositories[0].task_id = task.summary.id;
      this.persist(task, true);
      this.adoptRequirementStory(task);
      return;
    }
    // 确认事实先落盘，再逐个建单。persist 的展示投影会刷新 analysis 图，
    // 若到循环末尾才 confirmed，后续 task_id/stage 会写进被替换的旧对象。
    // confirmed 不代表已建齐；未关联单元继续由下面的可重入建单补齐。
    graph.stage = "confirmed";
    this.persist(task);
    const taskIds = new Map<string, string>();
    for (const repository of graph.repositories) {
      if (repository.task_id) taskIds.set(repository.id, repository.task_id);
    }
    for (const id of order) {
      const repository = graph.repositories.find((item) => item.id === id)!;
      if (repository.task_id) continue;
      const blockers = (incoming.get(id) ?? [])
        .map((parent) => taskIds.get(parent)).filter(Boolean) as string[];
      const unitLabel = repository.scope?.name ?? repository.name;
      const unitBrief = deliveryUnitBrief(task.summary, repository, order, incoming);
      const preserveUndefinedRepositorySkills =
        task.summary.repository_skills === undefined;
      const parentWorkflow = task.summary.workflow_profile;
      const child = this.create(task.summary.requirement, {
        // 单元名在前:父标题常常本身就是截到 80 字的需求首行,单元名放后面
        // 会被截掉,列表里两个子任务一模一样(2026-09-06 跨仓真模型演练实锤)。
        title: taskTitle(
          `${unitLabel} · ${task.summary.title ?? taskTitle(task.summary.requirement)}`),
        account: repository.assignee ?? task.summary.luban_account,
        repo: repository.url,
        lane: task.summary.lane,
        ticket: repository.ticket ?? task.summary.ticket,
        baseline: task.summary.baseline,
        model: task.summary.model_choice,
        repairRounds: task.summary.repair_rounds,
        // 父任务的文字补充随拆单下传(团队约定会按当前设置重建,
        // 仓库约定由子任务自己的首次 clone 重新解析)。
        taskInstructions: parentWorkflow?.supplements
          ?.find((item) => item.scope === "task")?.instructions,
        // 子任务的仓库、技术和可用 Skill 已经变窄，不能整份照搬父任务
        // 的最终方案；用父 profile 保存的 base+edits 在子任务快照上重编，
        // 不适用资产逐项回退，平台流程继续。supplement-only 档没有
        // base_snapshot,无结构可重编。
        workflowDefinition: parentWorkflow?.base_snapshot ? {
          schema: "mae-flow-workflow-definition/1",
          base: {
            standard_id: parentWorkflow.base_snapshot.standard_id,
            standard_version: parentWorkflow.base_snapshot.standard_version,
            catalog_digest: parentWorkflow.base_snapshot.catalog_digest,
          },
          applicability: {
            business_module_ids: (task.summary.business_modules ?? [])
              .map((module) => module.id),
            repositories: [repository.url],
            technologies: (task.summary.repository_profiles ?? [])
              .filter((profile) => profile.repository === repository.url)
              .flatMap((profile) => profile.technologies),
          },
          edits: structuredClone(parentWorkflow.edits),
        } : undefined,
        workflowSource: parentWorkflow?.base_snapshot
          ? structuredClone(parentWorkflow.source) : undefined,
        workflowProfileWarning: task.summary.workflow_profile_warning,
        hostSkillSnapshotSourceWorkspace: task.summary.workspace,
        parentTaskId: task.summary.id,
        deliveryUnitMaterials: {
          chain: artifact.content,
          unit: unitBrief,
        },
        internalRequirement: true,
        requirementDocumentName: task.summary.requirement_document?.name,
        requirementBundleName: task.summary.requirement_document?.bundle_name,
        requirementAssets: loadRequirementAssets(
          task.summary.workspace, task.summary.requirement_document),
        requirementSources: loadRequirementSources(task.summary.workspace, task.summary.requirement_document),
        requirementWarnings: task.summary.requirement_document?.warnings,
        blockedBy: blockers,
        repositorySkills: preserveUndefinedRepositorySkills
          ? undefined
          : task.summary.repository_skills!.filter(
              (skill) => skill.repository === repository.url),
        businessModules: (task.summary.business_modules ?? [])
          .map((module) => ({
            ...module,
            assets: module.assets.map((asset) => ({ ...asset })),
          })),
        businessModuleSourceWorkspace: task.summary.workspace,
        repositoryProfiles: (task.summary.repository_profiles ?? [])
          .filter((profile) => profile.repository === repository.url),
        preserveUndefinedRepositorySkills,
      });
      repository.task_id = child.id;
      taskIds.set(id, child.id);
      this.persist(task);
    }
    graph.stage = "confirmed";
    task.summary.detail = `需求方案已确认，已生成 ${order.length} 个模块开发任务`;
    this.persist(task);
    this.adoptRequirementStory(task);
  }

  private adoptRequirementStory(task: TaskState): void {
    if (task.summary.requirement_graph?.source_document !== "story.md"
        || (isMainTaskDelivery(task.summary) && !this.isRequirementAnalysis(task))) return;
    const plan = currentRequirementPlan(task.summary, task.cwd);
    if (!plan?.content) return;
    if (!readStoryState(task.summary.workspace).current
        && createHash("sha256").update(plan.content, "utf8").digest("hex")
          !== task.summary.requirement_graph.chain_sha256) {
      throw new TaskControlError("分析 Story 已偏离确认版本，保留现有任务材料，请恢复已确认文档后重试发布");
    }
    const architecture = readAnalysisArchitectureInput(task.cwd, task.summary.ticket ?? task.summary.id);
    this.overallStories.adoptAnalysis(task.summary.id, plan.content,
      task.summary.luban_account ?? "责任人", architecture.legacy, architecture.semantic);
  }
  /** 派生材料随发布版本更新；通知使用已有持久账本，不改变任务编排。 */
  private syncPublishedStory(parent: TaskState, content: string, revision: string): void {
    if (!parent.summary.parent_task_id && parent.cwd && !parent.summary.workspace_reclaimed_at
        && existsSync(join(parent.cwd, ".git"))) {
      try { syncPublishedStoryCopy(parent.summary.workspace, parent.cwd, parent.summary.ticket ?? parent.summary.id, content); }
      catch (error) { this.options.log?.(`任务 ${parent.summary.id} 无法同步仓内 Story：${String(error)}`); }
    }
    if (parent.summary.requirement_graph?.source_document !== "story.md") return;
    for (const node of parent.summary.requirement_graph.repositories) {
      const child = node.task_id ? this.tasks.get(node.task_id) : undefined;
      if (!child) continue;
      try {
        const cwd = child.cwd && child.cwd !== child.summary.workspace && !child.summary.workspace_reclaimed_at
          && !this.isRequirementAnalysis(child) && existsSync(child.cwd) ? child.cwd : undefined;
        publishDeliveryDocument(child.summary.workspace, DELIVERY_CHAIN, content, cwd);
      } catch (cause) {
        this.options.log?.(`全局 Story ${revision} 向 ${child.summary.id} 同步失败，下次启动重试: ${cause}`);
      }
    }
    if (isMainTaskDelivery(parent.summary)) return;
    const id = `story-${revision}`;
    const alreadyRecorded = parent.summary.cross_repository_updates?.some((item) => item.id === id);
    const message = `全局 Story 已发布版本 ${revision}。用 task_document 读取父任务 ${parent.summary.id} 的 ${OVERALL_STORY_ARTIFACT}，`
      + `与本模块工作稿 ${DELIVERY_CHAIN.working} 核对职责、接口和验收场景的变化，保留已有修改，必要时同步子 Spec/Story。`
      + "文档更新不表示代码已完成，也不自动重启任务。职责或接口出现歧义、冲突时请责任人判断。";
    const update: CrossRepositoryUpdate = {
      id, parent_task_id: parent.summary.id, source_task_id: parent.summary.id,
      source_repository: "全局 Story",
      author: readStoryState(parent.summary.workspace).revisions.find((item) => item.id === revision)?.by ?? "系统",
      text: message, target_task_ids: [], created_at: new Date().toISOString(),
    };
    // 同一版本只记一条消息；恢复时仍补齐新增子任务和落盘失败的材料。
    const recorded = syncCrossRepositoryGroup(parent, this.tasks.values(),
      (member) => { this.persist(member); this.refreshOwnerInputs(member); }, alreadyRecorded ? undefined : update)
      .find((item) => item.id === id);
    if (alreadyRecorded || !recorded) return;
    this.bypass(parent, "全局 Story 更新提示", Promise.all(recorded.target_task_ids.map(async (targetId) => {
      const target = this.tasks.get(targetId);
      if (!target?.driver || target.summary.status !== "running") return;
      try { await target.driver.steer(`${message}\n${crossRepositoryUpdateContext(target)}`); }
      catch (cause) { this.options.log?.(`全局 Story 即时提示 ${targetId} 失败，已落盘待继续时读取: ${cause}`); }
    })));
  }

  /** 有依赖的子任务启动时，把“上游实际交付”而非最初计划交给它。
   * 这是 Cloud 编排上下文，不是内核步骤/完成证据；读取失败 fail-open，
   * 但文件一旦生成就进入 prompt 硬要求，避免接口已经变了下游还按旧
   * Chain 猜。 */
  private async materializeDependencyHandoff(
    task: TaskState,
    cwd: string,
  ): Promise<boolean> {
    const blockers = task.summary.blocked_by ?? [];
    if (!blockers.length) return false;
    const parent = task.summary.parent_task_id
      ? this.tasks.get(task.summary.parent_task_id) : undefined;
    const graph = parent?.summary.requirement_graph;
    const currentRepository = graph?.repositories.find((repository) =>
      repository.task_id === task.summary.id);
    const sections: string[] = [];
    for (const blockerId of blockers) {
      const predecessor = this.tasks.get(blockerId);
      if (!predecessor) continue;
      const predecessorRepository = graph?.repositories.find((repository) =>
        repository.task_id === blockerId);
      const edge = currentRepository && predecessorRepository
        ? graph?.dependencies.find((candidate) =>
            candidate.from === currentRepository.id
            && candidate.to === predecessorRepository.id)
        : undefined;
      const snapshot = predecessor.cwd && existsSync(predecessor.cwd)
        ? await deliveryChangeSnapshot(predecessor.cwd).catch(() => undefined)
        : undefined;
      let assistantSummary = "";
      try {
        const messages = new EventLog(join(
          predecessor.summary.workspace, "events.jsonl")).replay()
          .filter((event) => event.kind === "assistant_message"
            && String(event.sessionId ?? "main") === "main")
          .map((event) => String(event.payload?.text ?? "").trim())
          .filter(Boolean);
        assistantSummary = messages.slice(-2).join("\n\n").slice(0, 3500);
      } catch {
        // 交接的其他事实仍可用，事件旁路损坏不拦下游启动。
      }
      const delivery = predecessor.summary.delivery;
      sections.push([
        `## ${predecessorRepository?.name ?? predecessor.summary.repo_url ?? blockerId}`,
        `- 前置任务：${blockerId}`,
        `- 责任人：${predecessor.summary.luban_account ?? "未记录"}`,
        `- 当前状态：${predecessor.summary.status}`,
        edge?.reason ? `- 依赖原因：${edge.reason}` : "",
        delivery?.sha ? `- 交付 SHA：${delivery.sha}` : "",
        delivery?.mr_url ? `- 合并请求：${delivery.mr_url}` : "",
        snapshot?.committed_paths.length
          ? `- 实际改动文件：\n${snapshot.committed_paths
              .map((path) => `  - ${path}`).join("\n")}`
          : "- 实际改动文件：现场未提供可证明的提交清单，请不要据此猜接口未变",
        assistantSummary
          ? `\n### 上游 AI 收口说明\n\n${assistantSummary}` : "",
      ].filter(Boolean).join("\n"));
    }
    if (!sections.length) return false;
    writeFileSync(join(cwd, ".mae-flow-dependencies.md"), [
      "# 跨仓前置交接（平台生成）",
      "",
      "以下内容来自前置仓的真实交付现场，优先用于核对最初 Chain 契约。",
      "开始设计或修改接口前必须阅读；若实际交付与 Chain 文档、当前仓实现",
      "不一致，停止猜测并向责任人举卡，把冲突回报跨仓主任务。",
      "",
      ...sections,
      "",
    ].join("\n"));
    return true;
  }

  /** 需求图面板不是第二套审批:分析会话正在等人时,这颗结构化按钮
   * 先消费当前 HumanGate 决定、恢复同一会话,再幂等生成各仓普通任务。
   * 这样不会出现“子任务已经生成,父分析单却还在等确认”的双状态。
   * 已经收尾的旧单仍允许从图面板补建,用于兼容历史现场。 */
  async confirmRequirementGraph(
    id: string,
    skillSelection?: {
      catalog_token?: string;
      selected_ids?: string[];
      repository_assignees?: Record<string, string>;
      repository_tickets?: Record<string, string>;
    },
  ): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (isMainTaskDelivery(task.summary) && !this.isRequirementAnalysis(task)) return { ...task.summary };
    if (!this.isRequirementAnalysis(task)) {
      throw new NotFoundError("该任务不是多仓需求分析单,没有需求图可确认");
    }
    // 正常路径在举卡时已经封版；这一步同时兜住升级前已经在等待中的
    // 老任务：第一次确认只认用户此刻实际看到的文件，随后立即锁定。
    this.sealRequirementGraphReview(task);
    this.requirementGraphPlan(task, skillSelection?.repository_assignees,
      skillSelection?.repository_tickets);
    const alreadyGenerated = task.summary.requirement_graph?.repositories
      .every((repository) => repository.task_id) ?? false;
    if (alreadyGenerated && !isMainTaskDelivery(task.summary) && task.summary.status !== "waiting_for_human") {
      return { ...task.summary };
    }
    if (task.summary.status === "waiting_for_human" && task.summary.waiting) {
      if (!this.isRequirementGraphReviewWaiting(task)) {
        throw new NotFoundError("当前还有其他问题待处理，请完成后再确认交付方案");
      }
      return this.decide(id, {
        state_version: task.summary.waiting.state_version,
        decision: REQUIREMENT_GRAPH_APPROVE,
        repository_skill_catalog_token: skillSelection?.catalog_token,
        selected_repository_skill_ids: skillSelection?.selected_ids,
        repository_assignees: skillSelection?.repository_assignees,
        repository_tickets: skillSelection?.repository_tickets,
      });
    }
    if (task.summary.status === "canceled") throw new TaskControlError("任务已取消，不能继续确认方案");
    if (!["completed", "failed"].includes(task.summary.status)) {
      throw new NotFoundError("需求分析尚未进入人工检视，暂不能确认方案");
    }
    if ((skillSelection?.repository_assignees || skillSelection?.repository_tickets) && !alreadyGenerated) {
      this.assignRequirementRepositories(id, skillSelection.repository_assignees,
        skillSelection.repository_tickets);
    }
    this.createRepositoryDeliveries(task);
    await this.finishRequirementAnalysis(task);
    return { ...task.summary };
  }

  /** 确认后结束分析会话：一个单元在本任务开发，多个单元汇总子任务，零单元完成。 */
  private async finishRequirementAnalysis(task: TaskState): Promise<void> {
    const epoch = ++task.controlEpoch;
    const inMain = isMainTaskDelivery(task.summary);
    this.removeFromQueue(task.summary.id);
    const hasDeliveries = (task.summary.requirement_graph?.repositories.length ?? 0) > 0;
    task.summary.status = inMain ? "waiting_for_human" : hasDeliveries ? "coordinating" : "completed";
    if (hasDeliveries) delete task.summary.completed_at;
    else task.summary.completed_at = new Date().toISOString();
    task.mission = undefined;
    this.persist(task);
    task.connectingDriverCancel?.();
    const driver = task.driver;
    const container = task.container;
    const prepushAbort = task.prepushAbort;
    prepushAbort?.abort();
    const cleanup = await Promise.allSettled([
      driver?.abort() ?? Promise.resolve(),
      container?.stop() ?? Promise.resolve(),
    ]);
    if (cleanup[0].status === "fulfilled" && task.driver === driver) {
      task.driver = undefined;
      driver?.dispose();
    }
    if (cleanup[1].status === "fulfilled" && task.container === container) {
      task.container = undefined;
    }
    if (task.prepushAbort === prepushAbort) task.prepushAbort = undefined;
    if (task.controlEpoch !== epoch) return;
    const failures = cleanup.flatMap((result, index) =>
      result.status === "rejected"
        ? [`${index === 0 ? "会话中止" : "容器回收"}: ${String(result.reason)}`]
        : []);
    if (failures.length) {
      if (inMain) task.summary.status = "failed";
      task.summary.detail = (inMain ? "分析资源尚未释放，未启动开发，请重试方案确认：" : hasDeliveries
        ? "子任务已开始推进，但分析资源未能确认释放："
        : "分析结论已确认且无需修改代码，但分析资源未能确认释放：")
        + failures.join("；") + "。服务重启会按 ownership 再清扫";
      this.persist(task);
      this.options.log?.(`任务 ${task.summary.id} 分析收口清理不完整: `
        + failures.join(" | "));
    }
    if (inMain) {
      if (failures.length) return;
      const previous = { summary: task.summary, cwd: task.cwd, mission: task.mission,
        resume: task.resume, progressCache: task.progressCache, pendingResume: task.pendingResume };
      try {
        prepareMainTaskDelivery(task, this.options.dataDir);
        this.persist(task, true);
      } catch (cause) { Object.assign(task, previous); throw cause; }
      if (!this.queue.includes(task.summary.id)) this.queue.push(task.summary.id);
    } else this.reconcileRequirementParent(task);
    this.bypass(undefined, "任务泵", this.pump());
  }

  private unresolvedAnnotations(task: TaskState): Annotation[] {
    return blockingAnnotations(
      this.annotations(task).visible(),
      task.summary.luban_account,
    );
  }

  private pushConfirmationAccepted(waiting: WaitingRecord): boolean {
    const answers = Object.values(waiting.answers ?? {});
    // 已发出的卡片文案是历史契约；只认明确确认原文，绝不做包含匹配。
    return (answers.length ? answers : [waiting.decision]).every((answer) =>
      answer === PUSH_CONFIRM_ACCEPT || answer === "确认按清单推送" || answer === "确认推送并进入检视");
  }

  private markResolvedDecisionAnnotations(
    task: TaskState,
    waiting: WaitingRecord,
  ): void {
    const durableIds = waiting.continuation?.annotation_ids;
    if (waiting.request_digest && !Array.isArray(durableIds)) return;
    try {
      const store = this.annotations(task);
      const items = store.list();
      const drafts = items.filter(pendingReviewAnnotation);
      const queued = items.filter(item => queuedDecisionAnnotation(item) && !!item.sent_at && item.sent_at <= waiting.resolved_at);
      const ids = Array.isArray(durableIds)
        ? durableIds.map(String)
        // 旧记录缺少意见 ID，且原文和要求都在已提交的决定里才补记。
        : drafts.filter((item) => item.created_at <= waiting.resolved_at
          && waiting.notes.includes(item.note)
          && waiting.notes.includes(item.anchor)).map((item) => item.id);
      if (!ids.length) return;
      const versions = waiting.continuation?.annotation_versions;
      const history = Array.isArray(versions) ? [] : store.history();
      const included = (item: Annotation) => {
        if (!ids.includes(item.id)) return false;
        if (Array.isArray(versions)) {
          // 同一个 id 会在退回、改字后继续使用；旧决定只授权当时那版正文。
          return versions.some((version) => version?.id === item.id
            && version.revision === (item.rework ?? 0) && version.note === item.note);
        }
        // 在途旧决定没有版本快照，只补从未完成的投影。决定之后已有送达、
        // 退回、改字或系统重置记录，就不能再拿它覆盖后来的人工作业。
        return !history.some((operation) => {
          if (operation.op === "sent") return operation.ids.includes(item.id)
            && operation.at >= waiting.resolved_at;
          return (operation.op === "edit" || operation.op === "reopen"
            || operation.op === "delivery_reset" || operation.op === "clarified")
            && operation.id === item.id && operation.at >= waiting.resolved_at;
        });
      };
      const pending = drafts.filter(included).map(item => item.id);
      for (const id of pending) store.assignToAgent(id, waiting.decided_by ?? task.summary.luban_account ?? "本地用户");
      store.markSent(pending, "decision", waiting.decided_by);
      // 答卡的人可能是检视人。排队意见保留原交办人的身份。
      store.markSent(queued.filter(included).map(item => item.id), "decision");
    } catch (error) {
      // waiting.json 已经把决定、批注 id 和完整原文一起落袋。批注账只是
      // 展示投影，写坏不能把已经生效的决定伪装成“提交失败”；重启或
      // 同请求重放会继续尝试对账。
      this.options.log?.(`任务 ${task.summary.id} 批注送达状态暂未落盘: ${String(error)}`);
    }
  }

  private projectResolvedReviewDecision(task: TaskState, waiting: WaitingRecord): void {
    this.markResolvedDecisionAnnotations(task, waiting);
    try {
      this.projectReviewClarification(task, waiting);
    } catch (error) {
      this.options.log?.(`任务 ${task.summary.id} 追问答复暂未更新到检视看板: ${String(error)}`);
    }
  }

  /** 决定事实和批注展示是两个 append-only 账。若进程死在两次写之间，
   * 任务可能已经继续、summary.waiting 也已清空；因此不能只在“当前卡”
   * 恢复时对账。任务恢复和批注读侧都用全部 resolved 收据补投影。 */
  private reconcileResolvedDecisionAnnotations(task: TaskState): void {
    try {
      const items = this.annotations(task).list();
      const hasUndelivered = items.some(item => pendingReviewAnnotation(item) || queuedDecisionAnnotation(item));
      const pending = new Set(pendingReviewProcessing(items).map(item => item.id));
      if (!hasUndelivered && !pending.size) return;
      for (const waiting of task.humanGate.resolved()) {
        const ids = waiting.question.annotation_ids;
        if (hasUndelivered || (Array.isArray(ids) && ids.some(id => pending.has(id)))) {
          this.projectResolvedReviewDecision(task, waiting);
        }
      }
      const current = task.summary.waiting && task.humanGate.get(task.summary.waiting.waiting_id);
      if (current?.status === "waiting") this.projectReviewClarification(task, current);
    } catch (error) {
      this.options.log?.(
        `任务 ${task.summary.id} 批注送达投影暂无法对账: ${String(error)}`);
    }
  }

  /** push 卡没有挂起的 Agent 工具调用，必须由宿主消费 resolved 收据。
   * 这一个函数同时服务正常提交、完全相同的网络重放和崩溃恢复。 */
  private finishResolvedPushConfirmation(
    task: TaskState,
    waiting: WaitingRecord,
  ): void {
    const review = this.legacyPushReviewText(task, waiting);
    if (this.legacyPushDeferred(task, waiting, review)) {
      this.pauseLegacyPush(task, waiting);
      return;
    }
    // 返工先登记正式反馈批次，而且必须在消费卡、改任何内存态之前。
    // feedback-open 幂等；失败时卡和 Cloud 状态原样保留，可安全重放。
    if (!this.pushConfirmationAccepted(waiting)) {
      this.openFeedbackBatch(task, "push_confirmation", [{
        id: `push-confirmation:${waiting.waiting_id}`,
        source: "push_confirmation",
        source_id: waiting.waiting_id,
        source_revision: 0,
        kind: "delivery_scope",
        summary: review.slice(0, 1000)
          || "用户要求调整本轮待推送文件",
        verification: waiting.decided_by
          ?? task.summary.luban_account ?? "owner",
      }]);
    }
    task.summary.waiting = undefined;
    // 人解决这张卡(不论通过还是返工)就是"看过了这个 HEAD":钉住它,
    // 复检轮的"这次修改"从这里起算(MFC-035)。
    const reviewedHead = task.summary.delivery?.push_review?.head_sha;
    if (reviewedHead) {
      task.summary.delivery = { ...task.summary.delivery, last_reviewed_head: reviewedHead };
    }
    if (task.summary.delivery) delete task.summary.delivery.push_review;
    if (this.pushConfirmationAccepted(waiting)) {
      this.releasePushDecisionAnnotations(task);
      this.resolveFeedbackRecords(task,
        (record) => record.source === "push_confirmation",
        "closed", "任务责任人已确认本轮待推送内容");
      task.summary.status = "verifying";
      task.summary.detail = "已确认推送，继续交付";
      this.persist(task);
      this.bypass(task, "push 确认续推",
        this.tryDeliver(task, task.controlEpoch));
      return;
    }
    const annotationIds = Array.isArray(waiting.continuation?.annotation_ids)
      ? waiting.continuation.annotation_ids.map(String) : [];
    const annotations = this.annotations(task).list().filter((item) =>
      annotationIds.includes(item.id));
    // 即使只有补充说明、没有逐行批注，也要回到同一张总检卡；有逐行
    // 批注时则必须由各自作者逐条裁决，责任人的“继续”不能代点通过。
    this.rememberWorkspaceReview(task, annotations);
    // push 确认卡上的整体返工没有逐行批注，也必须进入当前反馈批次。
    // rememberWorkspaceReview 还服务“意见并入正在运行的会话”，不能在
    // helper 内无条件改状态；这里旧会话已收口，明确切到 repairing 投影。
    if (task.summary.delivery?.loop) {
      task.summary.delivery.loop.state = "repairing";
      task.summary.delivery.loop.round = 0;
    }
    // 内核已在本函数入口进入 feedback_triage；此刻作废云侧旧 SHA 证据。
    if (task.summary.delivery) {
      delete task.summary.delivery.prepush;
      delete task.summary.delivery.pipeline;
      delete task.summary.delivery.checks;
      delete task.summary.delivery.sha;
      delete task.summary.delivery.git_push;
      delete task.summary.delivery.stalled;
      delete task.summary.delivery.stall_class;
      delete task.summary.delivery.evidence_gap;
      delete task.summary.delivery.verify_deadline;
      delete task.summary.delivery.skipped;
    }
    this.enqueueRepair(task, [
      "用户要求调整本次推送，按以下意见继续修复：",
      review,
      "文件勾选机制已取消，不读取历史清单来限制修复或要求扩大范围；用户明确的修改要求仍须遵守。",
      "完成后继续现有推送与流水线验证。",
      this.reviewReceiptInstructionsFor(task, annotations),
    ].filter(Boolean).join("\n"), "按检视意见继续修改");
  }

  /** 拍板类决定只认主责任人。受邀参与讨论的人(协作者、逐仓责任人)能回答
   * 分析期的澄清题,但"进不进分析""拆不拆""确认并生成任务"改的是任务
   * 的形状——讨论开放,拍板不开放(2026-09-04 用户拍板)。管理员替人拍板
   * 走 HTTP 层的 canOperate,这里只看提交者是不是责任人。 */
  private assertOwnerDecides(
    task: TaskState,
    actor: string | undefined,
    what: string,
  ): void {
    const owner = task.summary.luban_account;
    if (actor && owner && actor !== owner) {
      throw new TaskControlError(`只有主责任人 ${owner} 可以${what}`);
    }
  }

  /** 拍板类卡:只认责任人,受邀参与人只读、也不通知。 */
  private ownerOnlyWaiting(waiting: { step: string }): boolean {
    return waiting.step === CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP
      || waiting.step === CLOUD_SPLIT_PROPOSAL_STEP
      || waiting.step === ANALYSIS_REPOSITORY_STEP
      || waiting.step === MR_DESCRIPTION_STEP;
  }

  /** 分析期能回答问题卡的人:协作者 + 逐仓责任人,去掉责任人自己。
   * 与 server.ts 的 canCollaborate 同一口径——那边放行 HTTP,这边决定
   * 通知谁。分析确认后 stage 变了,自然没人了。 */
  private discussionParticipants(task: TaskState): string[] {
    const graph = task.summary.requirement_graph;
    if (graph?.stage !== "analysis") return [];
    const people = new Set<string>([
      ...(task.summary.collaborators ?? []),
      ...graph.repositories.flatMap((repository) =>
        repository.assignee ? [repository.assignee] : []),
    ]);
    if (task.summary.luban_account) people.delete(task.summary.luban_account);
    return [...people];
  }

  private continueAfterMrDescription(task: TaskState, detail: string): void {
    const pendingHost = new TaskHostLedger(task.summary).pending();
    task.summary.waiting = undefined;
    task.summary.status = this.isTsTaskFlow(task) && pendingHost?.input.action === "create_mr"
      && !pendingHost.repo_url && !this.atHostDeliveryWait(task) ? "running" : "verifying";
    task.summary.detail = detail;
    this.persist(task);
    const epoch = task.controlEpoch;
    this.bypass(task, "MR 描述卡后继续交付", Promise.allSettled([task.hostActionActive, task.deliveryActive]).then(() => {
      if (!this.current(task, epoch)) return;
      if (pendingHost?.input.action === "create_mr") return this.finishHostAction(task).then(() => undefined);
      return this.tryDeliver(task, epoch);
    }));
  }

  private async resumeResolvedDecision(
    task: TaskState,
    waiting: WaitingRecord,
  ): Promise<void> {
    this.rememberOwnerDecision(task, waiting);
    // 正常卡和 push 卡都可能死在 waiting.json 已落袋、批注投影尚未
    // markSent 的窗口。恢复动作首先对账，不能只让 Agent 收到正文却在
    // 页面继续显示“待提交”。失败会由 helper 记日志并保持流程可继续。
    if (waiting.step === MR_DESCRIPTION_STEP) {
      this.continueAfterMrDescription(task, "AR 描述已保存，继续创建 MR");
      return;
    }
    if (waiting.step === HOST_PUSH_CONFIRM_STEP) {
      this.finishHostPushDecision(task, waiting);
      return;
    }
    if (waiting.step === ANALYSIS_REPOSITORY_STEP) {
      await this.applyAnalysisRepositoryDecision(task, waiting);
      return;
    }
    this.projectResolvedReviewDecision(task, waiting);
    if (this.isRequirementGraphReviewWaiting(task, waiting) && [...Object.values(waiting.answers ?? {}), waiting.decision]
        .some(answer => confirmsRequirementGraph(answer ?? ""))) {
      this.createRepositoryDeliveries(task);
      if (task.driver && waiting.step !== CLOUD_REQUIREMENT_PLAN_REVIEW_STEP) {
        this.bypass(task, "分析确认恢复", task.driver.resumeWithDecision(waiting).then(() => undefined));
      }
      await this.finishRequirementAnalysis(task);
      return;
    }
    if (waiting.step === CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP) {
      this.finishRequirementAnalysisEntryDecision(task, waiting);
      return;
    }
    if (waiting.step === CLOUD_SPLIT_PROPOSAL_STEP) {
      await this.applySplitProposalDecision(task, waiting);
      return;
    }
    if (waiting.step === CLOUD_PUSH_CONFIRM_STEP) {
      try {
        this.finishResolvedPushConfirmation(task, waiting);
      } catch (error) {
        task.summary.waiting = undefined;
        task.summary.status = "failed";
        task.summary.detail = error instanceof Error ? error.message : String(error);
        this.persist(task);
      }
      return;
    }
    this.continueAgentAfterDecision(task, waiting, true);
  }

  private continueAgentAfterDecision(task: TaskState, waiting: WaitingRecord, recovered = false): void {
    task.summary.waiting = undefined;
    if (task.driver) {
      this.checkTaskGitOwnership(task);
      task.summary.status = "running";
      task.summary.detail = "决定已收到，Agent 正在继续处理";
      this.persist(task);
      this.bypass(task, recovered ? "已决待办自愈续跑" : "决定后续跑",
        this.settle(task, waiting.step === CLOUD_REQUIREMENT_PLAN_REVIEW_STEP
          ? task.driver.continueWith(renderDecision(waiting)) : task.driver.resumeWithDecision(waiting)));
      return;
    }
    // 没有活会话时先保存决定，重建会话后再补登记。
    task.pendingResume = waiting;
    task.resume = true;
    task.summary.status = "queued";
    task.summary.detail = recovered ? "检测到已完成的决定，等待重建会话续跑"
      : "决定已收到,等待重建会话续跑";
    this.persist(task);
    if (!this.queue.includes(task.summary.id)) this.queue.push(task.summary.id);
    this.bypass(undefined, "任务泵", this.pump());
  }

  private resolvedRequestMatches(
    waiting: WaitingRecord,
    input: DecisionSubmission,
    digest: string,
  ): boolean {
    if (waiting.request_digest) return waiting.request_digest === digest;
    // 兼容这次修复前已经落袋的决定：旧记录没有请求指纹，只能用结构
    // 化答案 + 补充说明对拍。不能仅看 state_version（每张卡都从 1
    // 开始），也不能把不同的后到决定误当重试吞掉。
    try {
      const normalized = normalizeDecisionSubmission(waiting, input);
      const answers = orderedRecord(normalized.answers) ?? {};
      const recorded = orderedRecord(waiting.answers) ?? {};
      if (normalized.decision !== waiting.decision
          || JSON.stringify(answers) !== JSON.stringify(recorded)) {
        return false;
      }
      return !normalized.notes || waiting.notes.includes(normalized.notes);
    } catch {
      return false;
    }
  }

  /** 所有入口的决定都在这里收口。异步读取 diff 发生在 HumanGate 落锁
   * 之前，所以需要一把逐任务锁；否则一次双击会启动两条相同请求，
   * 后一条只看到“先到决定完成”，把已经成功伪装成失败。 */
  async decide(
    id: string,
    input: DecisionSubmission,
    automatic?: "workspace_review" | "preauthorized",
  ): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const waitingId = input.waiting_id
      ?? task.summary.waiting?.waiting_id;
    if (!waitingId) {
      throw new NotFoundError(`任务 ${id} 当前没有待人工决定`);
    }
    const digest = decisionRequestDigest(waitingId, input);
    const active = this.activeDecisions.get(id);
    if (active) {
      if (active.waitingId === waitingId && active.digest === digest) {
        return active.promise;
      }
      throw new StateConflictError(
        `任务状态已变化:待办 ${waitingId} 已有另一份决定正在提交`);
    }
    // resolved 分叉自愈也必须进入同一把锁：若两个网络重试同时命中
    // waiting.json 已决、task.json 未推进的窗口，仍只能恢复一次。
    const promise = this.decideUnderLock(
      id, input, waitingId, digest, automatic);
    this.activeDecisions.set(id, { waitingId, digest, promise });
    try {
      return await promise;
    } finally {
      const latest = this.activeDecisions.get(id);
      if (latest?.promise === promise) this.activeDecisions.delete(id);
    }
  }

  private async decideUnderLock(
    id: string,
    input: DecisionSubmission,
    waitingId: string,
    digest: string,
    automatic?: "workspace_review" | "preauthorized",
  ): Promise<TaskSummary> {
    const task = this.tasks.get(id)!;
    const authoritative = task.humanGate.get(waitingId);
    if (authoritative?.status === "resolved") {
      if (!this.resolvedRequestMatches(authoritative, input, digest)) {
        throw new StateConflictError(
          `任务状态已变化:待办 ${waitingId} 已由先到决定完成`);
      }
      if (task.summary.waiting?.waiting_id === waitingId) {
        await this.resumeResolvedDecision(task, authoritative);
      }
      return { ...task.summary };
    }
    if (authoritative?.status === "superseded") {
      throw new StateConflictError(`任务状态已变化:待办 ${waitingId} 已失效`);
    }
    const current = task.summary.waiting;
    if (task.summary.status !== "waiting_for_human" || !current) {
      throw new NotFoundError(`任务 ${id} 当前没有待人工决定`);
    }
    if (current.waiting_id !== waitingId) {
      throw new StateConflictError(
        `任务状态已变化:当前待办是 ${current.waiting_id},不是 ${waitingId}`);
    }
    return this.decideOnce(id, input, waitingId, digest, automatic);
  }

  private async decideOnce(
    id: string,
    input: DecisionSubmission,
    waitingId: string,
    requestDigest: string,
    automatic?: "workspace_review" | "preauthorized",
  ): Promise<TaskSummary> {
    const task = this.tasks.get(id)!;
    let waiting = task.summary.waiting;
    if (task.summary.status !== "waiting_for_human" || !waiting) {
      throw new NotFoundError(`任务 ${id} 当前没有待人工决定`);
    }
    if (waiting.waiting_id !== waitingId) {
      throw new StateConflictError(
        `任务状态已变化:当前待办是 ${waiting.waiting_id},不是 ${waitingId}`);
    }
    const reviewContract = this.waitingReviewContract(task, waiting);
    waiting = { ...waiting, question: reviewContract.question };
    const normalized = normalizeDecisionSubmission(waiting, input);
    const { answers, decision } = normalized;
    const stageDecision = tsStageDecision(waiting, input);
    if (stageDecision === "approve" && (automatic || !this.isDevelopmentOwner(task, input.actor))) {
      throw new TaskControlError("只有任务责任人可以确认当前交付阶段");
    }
    if (waiting.step === MR_DESCRIPTION_STEP) {
      this.assertOwnerDecides(task, input.actor, "填写 AR 描述");
      const description = String(Object.values(answers)[0] ?? decision).trim();
      if (!description || /[\r\n]/.test(description)) {
        throw new TaskControlError("请填写 AR 单上的准确描述，使用一行文字作为 MR 标题");
      }
      const resolved = task.humanGate.resolve(waiting.waiting_id, {
        stateVersion: input.state_version, decision: description,
        answers: Object.keys(answers).length ? answers : undefined,
        notes: normalized.notes, requestDigest, decidedBy: input.actor,
      });
      await this.resumeResolvedDecision(task, resolved);
      return { ...task.summary };
    }
    if (waiting.step === CLOUD_SPLIT_PROPOSAL_STEP || waiting.step === ANALYSIS_REPOSITORY_STEP) {
      const supplement = waiting.step === ANALYSIS_REPOSITORY_STEP;
      this.assertOwnerDecides(task, input.actor, supplement ? "决定是否补充代码仓" : "决定拆不拆");
      const choices: readonly string[] = supplement ? ANALYSIS_REPOSITORY_CHOICES : [SPLIT_PROPOSAL_ACCEPT, SPLIT_PROPOSAL_DECLINE];
      const submitted = [...Object.values(answers), decision];
      if (!submitted.some(answer => choices.includes(answer))) {
        throw new TaskControlError(`请选择「${choices.join("」或「")}」`);
      }
      const resolved = task.humanGate.resolve(waiting.waiting_id, {
        stateVersion: input.state_version,
        decision,
        answers: Object.keys(answers).length ? answers : undefined,
        notes: normalized.notes,
        requestDigest,
        decidedBy: input.actor,
      });
      await this.resumeResolvedDecision(task, resolved);
      return { ...task.summary };
    }
    if (waiting.step === HOST_PUSH_CONFIRM_STEP) {
      this.assertOwnerDecides(task, input.actor, "确认本次推送");
      const resolved = task.humanGate.resolve(waiting.waiting_id, {
        stateVersion: input.state_version, decision,
        answers: Object.keys(answers).length ? answers : undefined,
        notes: normalized.notes, requestDigest, decidedBy: input.actor,
      });
      this.finishHostPushDecision(task, resolved);
      return { ...task.summary };
    }
    if (waiting.step === CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP) {
      this.assertOwnerDecides(task, input.actor, "确认进入需求分析");
      if (task.summary.requirement_revision?.state === "running") {
        throw new TaskControlError("Agent 正在修改需求文档，请完成后再确认");
      }
      // 普通交付不让路人草稿暗中锁单；需求确认则是已建立的多人共同
      // 检视现场，任何可见草稿或已提交意见都不能被责任人越过。
      const unresolved = distinctReviewNotes(this.annotations(task).list()).filter(unclosedReviewAnnotation);
      if (unresolved.length) {
        const drafts = unresolved.filter((item) => item.status === "draft").length;
        const submitted = unresolved.length - drafts;
        throw new TaskControlError([
          drafts ? `${drafts} 条意见尚未提交给 Agent` : "",
          submitted ? `${submitted} 条意见仍待责任人逐条处置` : "",
          "请先完成检视闭环，再进入需求分析",
        ].filter(Boolean).join("；"));
      }
      const submitted = [...Object.values(answers), decision];
      if (!submitted.includes(REQUIREMENT_ANALYSIS_ACCEPT)) {
        throw new TaskControlError("请使用“需求已确认，进入需求分析”按钮确认");
      }
      const resolved = task.humanGate.resolve(waiting.waiting_id, {
        stateVersion: input.state_version,
        decision,
        answers: Object.keys(answers).length ? answers : undefined,
        notes: normalized.notes,
        requestDigest,
        decidedBy: input.actor,
      });
      this.finishRequirementAnalysisEntryDecision(task, resolved);
      return { ...task.summary };
    }
    // 多仓确认的顺序纪律:图的体检放在决定落袋**之前**(图不完整就报
    // 错,决定不消费,agent 继续等,用户看得到原因);建任务放在落袋
    // **之后**(乐观锁 409 时不许先把子任务生出来)。举卡、展示与提交
    // 共用平台确认选项；不把备注或自由答复中提及确认当作授权。
    const confirmingGraph = this.isRequirementGraphReviewWaiting(task, waiting)
      && Object.values(answers).concat(decision).some((answer) =>
        confirmsRequirementGraph(answer));
    // 待修改批注与“确认关闭检视”是矛盾事实。结构化返工从内核
    // next → clear_hint/allow_source_edit 推导；Spec/Story 等原步修改则
    // 以 confirmation_answers 识别关闭答案。Cloud 不认识任何步骤名。
    const effects = reviewContract.effects;
    const closingEffects = effects.filter((effect) => effect.closesFeedback);
    const submitted = Object.keys(answers).length
      ? Object.values(answers) : [decision];
    const clarification = waiting.question?.purpose === "clarification";
    const closureChoices = clarification ? Object.values(input.selected_options ?? {}) : submitted;
    const closesFeedback = stageDecision ? stageDecision === "approve"
      : closureChoices.some(answer => closingEffects.some(effect => matchesStepChoice(effect, answer)));
    if (clarification && closesFeedback) throw new TaskControlError("补充信息不能代替验收，未闭环的检视意见由责任人单独处置。");
    const stageReview = !clarification && Array.isArray(waiting.question?.questions)
      && waiting.question.questions.length === 1 && closingEffects.length > 0;
    const adjusting = stageDecision ? stageDecision === "rework" : submitted.some(answer => explicitlyRequestsReviewFeedback(answer)
      || effects.some(effect => effect.handlesFeedback && matchesStepChoice(effect, answer)));
    if (!stageDecision && (closesFeedback || (stageReview && !adjusting))) {
      // 工作台返工轮内部可以接着修；这些意见仍保留到责任人逐条核对。
      const loop = task.summary.delivery?.loop;
      const repairing = automatic === "workspace_review" && loop?.review_source === "workspace" && loop.state === "repairing";
      const open = distinctReviewNotes(this.annotations(task).list()).filter(item =>
        unclosedReviewAnnotation(item) && !(repairing && item.sent_via === "review_repair"));
      if (open.length) throw new TaskControlError(`当前还有 ${open.length} 条检视意见未闭环，请先到检视意见中逐条处理。`);
    }
    if ((input.repository_assignees || input.repository_tickets) && !confirmingGraph) {
      throw new NotFoundError("模块责任人与 AR 单号只能随拆分方案确认提交");
    }
    if (confirmingGraph) {
      // 受邀参与人能答澄清题、能选"需要修改",但拆单这一下改的是任务的
      // 形状,谁下的单谁拍板。HTTP 层只挡到"是否参与讨论",这里是硬闸。
      this.assertOwnerDecides(task, input.actor, "确认拆分方案");
      this.sealRequirementGraphReview(task, waiting);
      this.requirementGraphPlan(task, input.repository_assignees,
        input.repository_tickets);
      if (input.repository_assignees || input.repository_tickets) {
        if (waiting.state_version !== input.state_version
            || waiting.status !== "waiting") {
          throw new StateConflictError(
            `任务状态已变化:待办 ${waiting.waiting_id} 版本不匹配`);
        }
        this.assignRequirementRepositories(id, input.repository_assignees,
          input.repository_tickets);
      }
    }
    const updatesRepositorySkills =
      input.repository_skill_catalog_token !== undefined
      || input.selected_repository_skill_ids !== undefined;
    if (updatesRepositorySkills) {
      if (!this.isRequirementAnalysis(task)) {
        throw new NotFoundError("只有跨仓方案检视可以在决定时调整仓内 Skill");
      }
      // 只允许在图已经可供检视、且 HumanGate 仍是当前版本时换选择。
      // 先验版本检查避免陈旧页面消费 catalog token、覆盖较新的选择；
      // 本方法到 humanGate.resolve 之间没有 await，单进程内不会被另一
      // 个决定插入。
      if (waiting.state_version !== input.state_version
          || waiting.status !== "waiting") {
        throw new StateConflictError(`任务状态已变化:待办 ${waiting.waiting_id} 版本不匹配`);
      }
      this.requirementGraphPlan(task);
      const resources = this.repositoryLaunch.selectedResourcesFromCatalog({
        catalogToken: input.repository_skill_catalog_token,
        selectedSkillIds: input.selected_repository_skill_ids,
        repositories: task.summary.repositories ?? [],
        baseline: task.summary.baseline,
        account: task.summary.luban_account,
        preserveSkillsForErroredRepositories:
          task.summary.repository_skills ?? [],
      });
      task.summary.repository_skills = resources.skills;
      // 必须先于 humanGate.resolve/createRepositoryDeliveries 落盘：确认
      // 后父会话会立刻收口，重启也只能从 task.json 恢复这份选择。
      this.persist(task);
    }
    // 推送决定只授权传输当前提交。内核检视步骤仍有自己的通过语义。
    const pushConfirmCard = waiting.step === CLOUD_PUSH_CONFIRM_STEP;
    const confirmingPush = pushConfirmCard
      && this.pushConfirmationAccepted({ ...waiting, answers, decision });
    if (closesFeedback && isFinalCodeReview(waiting) && !hasCurrentReviewReport(deliveryReportView(task.summary.workspace), waitingId)) {
      throw new TaskControlError("本次交付报告还未就绪，请在报告生成后检视");
    }
    if (pushConfirmCard || closesFeedback) this.assertOwnerDecides(task, input.actor, "决定最终提交或检视通过");
    const guestGraphAdjustment = this.isRequirementGraphReviewWaiting(task, waiting)
      && input.actor && input.actor !== (task.summary.luban_account ?? "本地用户");
    const handlesFeedback = !clarification && !guestGraphAdjustment && (adjusting
      // 云端 push 卡不在内核 effect 契约里；除明确确认外都意味着进入
      // 新修复会话。这里必须由服务端认定为“处理意见”，不能依赖网页
      // 携带 annotation_ids——小协作平台回复只有选项和说明。
      || (pushConfirmCard && !confirmingPush));
    if (handlesFeedback) this.assertOwnerDecides(task, input.actor, "随决定送出检视意见");
    // 工作台修改的答复可独立核对；内核中途的确认不裁决这些意见。
    const responsibilityDrafts = (input.actor ?? task.summary.luban_account)
        === (task.summary.luban_account ?? "本地用户")
      ? this.annotations(task).pendingReview().filter(item => pendingReviewAnnotation(item)
        && !(this.hasPublishedOverallStory(task)
          && item.artifact === OVERALL_STORY_ARTIFACT)) : [];
    const unresolved = [...new Map([
      ...this.unresolvedAnnotations(task).filter((item) =>
        pushConfirmCard || item.sent_via !== "review_repair"),
      ...responsibilityDrafts,
    ].map(item => [item.id, item])).values()];
    // 责任人明确选择按检视意见修复时，可统一转交待处理草稿。
    // 其他答复仍只携带自己的草稿与已由责任人排队的意见。
    // 无 actor 的旧回调按任务责任人收口；旧单也没有责任人时才保留
    // 原单用户兼容语义。
    const draftAuthor = input.actor ?? task.summary.luban_account;
    const allDrafts = this.annotations(task).pendingReview();
    const reviewDrafts = handlesFeedback && draftAuthor === (task.summary.luban_account ?? "本地用户")
      ? allDrafts.filter(item => pendingReviewAnnotation(item)
        && !(this.hasPublishedOverallStory(task) && item.artifact === OVERALL_STORY_ARTIFACT)) : [];
    const ownDrafts = draftAuthor
      ? allDrafts.filter((item) => item.author === draftAuthor) : allDrafts;
    const drafts = ownDrafts.filter(pendingReviewAnnotation);
    const deliverableUnresolved = unresolved.filter((item) =>
      !item.owner_reply && !item.resolution
      && (item.status !== "draft" || !draftAuthor || item.author === draftAuthor));
    // 等待期间经 queued_decision 提交的意见:状态是 sent,但正文还没
    // 送到过任何 Agent——随这次决定一并送达,送完转正常 decision 账。
    const queued = this.annotations(task).list().filter(queuedDecisionAnnotation);
    const picked = confirmingPush ? [] : handlesFeedback
      // 普通检视仍回到同一会话，sent 已经在上下文里，不重复送；push
      // 返工会开一只全新会话，必须把 draft + sent 的全部未闭环意见
      // 都带过去，否则“提前主动送达”的意见会断在上一只 Agent 里。
      ? [...new Map([...(pushConfirmCard ? deliverableUnresolved : [...queued, ...drafts]), ...reviewDrafts].map(item => [item.id, item])).values()]
        // 批量提交明确带了 ID 时，只发送这批新意见。此前已提交的意见仍
        // 随会话继续，不能把另一份材料尚未提交的草稿也悄悄送出。
        .filter(item => !input.annotation_ids || input.annotation_ids.includes(item.id)
          || (item.status === "sent" && item.sent_via !== "owner_pending"))
      : !clarification && input.annotation_ids?.length
        ? [...queued, ...this.pickDecisionDrafts(task, input.annotation_ids, draftAuthor)]
        : queued;
    // 批注与自由说明都进 notes，不污染内核用于 choice receipt 的选项。
    const notes = [
      normalized.notes,
      crossRepositoryUpdateContext(task),
      picked.length ? this.renderWorkspaceAnnotations(task, picked) : undefined,
      picked.length && !this.isTsTaskFlow(task)
        ? requirementAnnotationInstructions(picked, `.mae-flow-work/${task.summary.ticket ?? task.summary.id}/story.md`, this.isRequirementAnalysis(task)) : undefined,
      // push 返工的使命里已经带了同一份回执契约,不重复。
      picked.length && !pushConfirmCard && !this.isTsTaskFlow(task)
        ? this.reviewReceiptInstructionsFor(task, picked) : undefined,
      // 等待期间 @ 引用的知识随本次决定送达(版本在引用时已固定)。
      ...(task.pendingDecisionKnowledge ?? []),
    ].filter(Boolean).join("\n\n") || undefined;
    const ownerMessage = !automatic && !confirmingPush && this.isDevelopmentOwner(task, input.actor)
      && (clarification || handlesFeedback || normalized.notes
        || Object.values(input.free_responses ?? {}).some(answer => String(answer ?? "").trim()));
    const resolved = task.humanGate.resolve(waiting.waiting_id, {
      stateVersion: input.state_version,
      question: waiting.question,
      decision,
      answers: Object.keys(answers).length ? answers : undefined,
      notes,
      requestDigest,
      decidedBy: input.actor ?? (stageDecision ? "本地用户" : undefined),
      continuation: {
        ...(stageDecision ? { stage_decision: stageDecision } : {}),
        ...(ownerMessage ? { owner_message: true } : {}),
        ...(automatic ? { decision_source: "automatic" } : {}),
        ...(clarification ? { clarification_answer: renderDecision({ decision, answers, notes: normalized.notes }).trim() } : {}),
        ...(picked.length
          ? { annotation_ids: picked.map((item) => item.id),
              annotation_versions: picked.map((item) => ({
                id: item.id, revision: item.rework ?? 0, note: item.note,
              })) } : {}),
      },
    });
    this.rememberOwnerDecision(task, resolved);
    // 引用已随本次决定送达;不清会在下一张决定卡重复注入同一份正文。
    task.pendingDecisionKnowledge = undefined;
    // 状态从已保存的决定更新，重启后也按同一份决定恢复。
    this.projectResolvedReviewDecision(task, resolved);
    if (picked.length) this.ensureReviewsDir(task);
    this.refreshOwnerInputs(task);
    // 决定生效之后才生子任务(体检在落袋前做过,这里不会因图不齐半途
    // 而废)。建任务失败不回滚决定——决定是用户的事实;失败原因写进
    // detail,面板确认按钮随时可重试(可重入)。
    if (confirmingGraph) {
      try {
        this.createRepositoryDeliveries(task);
        // 拆单成功=父分析会话使命结束:确认即硬收口，不等模型自觉
        // 写完——省下并发槽给子任务，也彻底关掉
        // "确认后又举卡让人检视子任务"的窗口(预答兜底退居末防线)。
        // 会话直接终止；主任务转为 coordinating 汇总子任务，不在这里
        // 冒充整个跨仓需求已经完成。
        if (!isMainTaskDelivery(task.summary)) task.summary.waiting = undefined;
        // 决定必须先回注再掐会话:会话此刻停在 AskUserQuestion 工具里
        // 等这份决定,不解开它 abort 会一直等回合收束(实测挂死——
        // 等待必须带出路,不许无限等的红线在自己身上也成立)。回注是
        // 同步解扣,后续回合不等,收口里的 abort 负责掐断。
        if (task.driver && resolved.step !== CLOUD_REQUIREMENT_PLAN_REVIEW_STEP) {
          this.bypass(task, "分析收口回注",
            task.driver.resumeWithDecision(resolved).then(() => undefined));
        }
        await this.finishRequirementAnalysis(task);
        return { ...task.summary };
      } catch (cause) {
        task.summary.detail =
          `确认已收到，但后续交付未能启动：${String(cause)}。`
          + "可在需求图面板重试确认";
        this.options.log?.(`任务 ${id} 生成模块交付失败: ${String(cause)}`);
        if (isMainTaskDelivery(task.summary)) {
          task.summary.status = "failed";
          this.persist(task);
          return { ...task.summary };
        }
      }
    }
    // push 前确认卡:没有会话停在 AskUserQuestion 里等这份决定(卡由
    // 宿主在 push 路径上自己挂的),所以不回注会话、更不重建会话——
    // 确认就接着推,返工就将意见交回 Agent。
    if (pushConfirmCard) {
      this.finishResolvedPushConfirmation(
        task, resolved);
      return { ...task.summary };
    }
    this.continueAgentAfterDecision(task, resolved);
    return { ...task.summary };
  }

  /** 跑动中插话:发送即打断。模型把手头这一轮的工具调用做完就收到,
   * 不会在半截处被掐断。
   *
   * 两条边界:
   * - 等人决定时不许走这条路——那时该说的话就是决定本身,从决定卡走,
   *   否则同一件事有两个入口,内核台账上却只认一个。
   * - 正好撞在回合间隙的插话 pi 收下却永远不送(它的队列没人取),
   *   由 settle 在回合收口时取回来补发。人说过的话被系统吞掉,比慢
   *   一拍严重得多。
   */
  /** @ 引用单次注入预算:引用是"把正文塞进对话",不是挂载;超了要
   * 人拆小资产或减少项数,静默截断等于让人以为 Agent 读了全文。 */
  private static readonly STEER_KNOWLEDGE_BUDGET = 48_000;

  /** 只补充当前货架中新出现的技能名，已有任务版本不被热替换。 */
  async syncTaskSkills(id: string, actor: string): Promise<{ added: string[]; warnings: string[]; receipt: string }> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (actor !== (task.summary.luban_account ?? "本地用户")) throw new AnnotationPermissionError("只有当前任务责任人可以补充技能");
    if (["completed", "canceled"].includes(task.summary.status)) throw new TaskControlError("任务已结束，不能补充执行技能");
    const root = join(task.summary.workspace, "host-skill-snapshot");
    const existing = listHostSkillShelfRoot(root).skills;
    const names = new Set(existing.map((skill) => skill.name));
    const shelf = listHostSkillShelf(this.options.dataDir);
    const snapshot = materializeHostSkills({ moduleDataDir: this.options.dataDir,
      sourceRoot: join(this.options.dataDir, "skills"), workspaceRoot: task.summary.workspace,
      snapshotRoot: root, selectedSourcePaths: shelf.skills.filter((skill) => !names.has(skill.name)).map((skill) => skill.path),
      context: { repositories: task.summary.repositories ?? [],
        technologies: [...new Set((task.summary.repository_profiles ?? []).flatMap((profile) => profile.technologies))],
        businessModuleIds: (task.summary.business_modules ?? []).map((module) => module.id) },
    });
    task.summary.host_skills_pinned = true;
    task.summary.team_skills = listHostSkillShelfRoot(root).skills;
    const warnings = [...shelf.warnings, ...snapshot.warnings];
    const pendingFile = join(task.summary.workspace, "pending-skill-sync.json");
    let pending: string[] = [];
    if (existsSync(pendingFile)) {
      try {
        pending = JSON.parse(readFileSync(pendingFile, "utf-8"));
      } catch (error) {
        // 崩溃断写隔离(票 #162 同族):坏文件不炸接口也不再永 500——
        // 隔离改名保留现场供排查,本次按空清单继续(文件随后重写自愈)。
        const quarantined = `${pendingFile}.corrupt`;
        try {
          renameSync(pendingFile, quarantined);
        } catch { /* 隔离失败就原地忽略,别让旁路挡主链路 */ }
        this.options.log?.(`pending-skill-sync.json 损坏,已按空清单继续`
          + `(现场保留于 ${quarantined}): `
          + `${error instanceof Error ? error.message : error}`);
      }
    }
    const added = [...new Set([...pending, ...snapshot.names])];
    if (added.length) {
      writeFileSync(pendingFile, JSON.stringify(added));
      this.persist(task);
      const cwd = task.cwd ?? task.summary.workspace;
      const runtime = materializeHostSkills({ moduleDataDir: this.options.dataDir, sourceRoot: root, workspaceRoot: cwd,
        snapshotRoot: join(cwd, ".mae-flow-work", "host-skills") });
      warnings.push(...runtime.warnings);
      const entries = runtime.paths.map((path, index) => ({ path, name: runtime.names[index] })).filter((entry) => added.includes(entry.name));
      if (entries.length !== added.length) throw new TaskControlError(`技能已加入任务快照，但运行目录装载失败，可重试：${runtime.warnings.join("；") || "有技能未成功装载"}`);
      const message = "[补充团队技能] 责任人新增了以下可用技能。请按当前工作需要读取 SKILL.md 并使用，同目录中的脚本和资料也已就绪：\n"
        + entries.map(({ path, name }) => `- ${name}: ${relative(cwd, path).split(sep).join("/")}`).join("\n");
      if (task.summary.status === "waiting_for_human") {
        task.pendingDecisionKnowledge = [...(task.pendingDecisionKnowledge ?? []), message];
      } else task.pendingMainSteers = [...(task.pendingMainSteers ?? []), message];
      try {
        const trace = this.knowledgeTrace(task, cwd);
        for (const { path, name } of entries) trace.record("available", "host-skill-sync", {
          id: `host-skill-sync:${path}`, kind: "skill", name,
          path, scope: "team", description: "责任人中途补充的团队技能（尚未确认读取）",
        });
      } catch (error) { this.options.log?.(`补充技能足迹暂未记录: ${String(error)}`); }
      this.recordDeferredInterrupt(task, message, task.summary.status === "waiting_for_human" ? "decision" : "mission",
        { display: `补充团队技能：${added.join("、")}`, references: added });
      this.persist(task);
      rmSync(pendingFile, { force: true });
    }
    this.persist(task);
    // 先持久化再送入会话，发送失败时保留补充内容，重试或重建会话可继续。
    let delivered = false;
    if (task.summary.status === "running" && task.driver) {
      for (const message of (task.pendingMainSteers ?? []).filter((text) => text.startsWith("[补充团队技能]"))) {
        await task.driver.steer(message);
        task.pendingMainSteers = task.pendingMainSteers?.filter((text) => text !== message);
        this.persist(task);
        delivered = true;
      }
    }
    return { added, warnings,
      receipt: delivered ? "新技能已补充，Agent 将在当前工具执行结束后收到。"
        : added.length ? "新技能已加入任务，继续执行时会交给 Agent。" : "没有新的匹配技能；原有技能版本保持不变。" };
  }

  /** 解析 @ 引用并在发送时固定版本，失败当场报错，不静默丢项。 */
  private resolveSteerKnowledge(
    references: SteerKnowledgeReference[],
  ): { text: string; footprints: KnowledgeResourceRef[]; labels: string[] } {
    if (references.length > 4) {
      throw new TaskControlError("一次插话最多引用 4 项知识,请分批");
    }
    const dataDir = this.options.dataDir;
    const sections: string[] = [];
    const footprints: KnowledgeResourceRef[] = [];
    const labels: string[] = [];
    for (const reference of references) {
      if (reference.kind === "skill") {
        const doc = readHostSkillDocument(
          dataDir, String(reference.directory ?? ""));
        const version = doc.digest.slice(0, 8);
        labels.push(`${doc.directory}@${version}`);
        sections.push(`【团队 Skill · ${doc.directory}@${version}】\n`
          + doc.content.trim());
        footprints.push({
          id: `steer:skill:${doc.directory}@${version}`,
          kind: "skill",
          name: doc.directory,
          path: doc.path,
          digest: doc.digest,
          scope: "team",
          description: "插话 @ 引用注入(中途指定)",
        });
      } else if (reference.kind === "business") {
        const doc = readBusinessKnowledgeAsset(dataDir,
          String(reference.module_id ?? ""), String(reference.asset_id ?? ""));
        const label = `${doc.asset.title}@v${doc.asset.version}`;
        labels.push(label);
        sections.push(`【业务知识 · ${doc.module_name} / ${label}】\n`
          + doc.content.trim());
        footprints.push({
          id: `steer:module:${doc.module_id}:${doc.asset.id}`
            + `:v${doc.asset.version}`,
          kind: doc.asset.form === "skill" ? "skill" : "document",
          name: doc.asset.title,
          path: `business-modules/${doc.module_id}/${doc.asset.id}`,
          digest: doc.asset.digest,
          scope: "module",
          module_id: doc.module_id,
          module_name: doc.module_name,
          asset_version: doc.asset.version,
          description: "插话 @ 引用注入(中途指定)",
        });
      } else {
        throw new TaskControlError("未知的知识引用类型");
      }
    }
    const text = sections.join("\n\n");
    if (text.length > TaskService.STEER_KNOWLEDGE_BUDGET) {
      throw new TaskControlError(`引用的知识合计 ${text.length} 字,超出单次`
        + `注入预算 ${TaskService.STEER_KNOWLEDGE_BUDGET} 字;`
        + "请减少引用项或把大资产拆小");
    }
    return { text, footprints, labels };
  }

  /** 中途引用进足迹:观测旁路,失败只记日志绝不拦插话。 */
  private recordSteerKnowledge(
    task: TaskState,
    footprints: KnowledgeResourceRef[],
  ): void {
    try {
      const trace = this.knowledgeTrace(
        task, task.cwd ?? task.summary.workspace);
      for (const resource of footprints) {
        trace.record("loaded", "steer-reference", resource);
      }
    } catch (error) {
      this.options.log?.(
        `任务 ${task.summary.id} 中途引用足迹写入失败(不拦插话): ${
          String(error)}`);
    }
  }

  async interrupt(
    id: string,
    text: string,
    actor?: string,
    references?: SteerKnowledgeReference[],
    source: "user" | "review_batch" = "user",
  ): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (task.summary.delivery?.final_mr) throw new TaskControlError("已关联最终 MR，云端只跟踪合入结果");
    if (task.summary.delivery?.takeover_remote_end === "merged" || /^(?:已合入|merged)/.test(task.summary.delivery?.mr_state ?? "")) throw new TaskControlError("MR 已合入，请使用继续修改");
    const message = text.trim();
    if (!message && !references?.length) {
      throw new NotFoundError("插话内容不能为空");
    }
    // @ 引用在发送时解析并固定版本;解析不动当场报错,别让人以为送到了。
    const resolved = references?.length
      ? this.resolveSteerKnowledge(references) : undefined;
    const knowledgeBlock = resolved
      ? `[中途引用知识] 以下 ${resolved.labels.length} 项由人在插话中显式`
        + "指定(版本已在发送时固定),请阅读并应用到当前工作:\n\n"
        + resolved.text
      : undefined;
    const combined = [message, knowledgeBlock].filter(Boolean).join("\n\n");
    // 先核对入口是否接受；被拒绝的插话不能在恢复时冒充已送出的新决定。
    const ownerMayResume = (actor ?? "本地用户") === (task.summary.luban_account ?? "本地用户")
      && (task.prepushActive || ["verifying", "await_merge", "failed"].includes(task.summary.status));
    if (this.takeoverOwnsWorkspace(task, true)) throw new TaskControlError("开发助手仍掌握工作区，请先交回主任务");
    if (this.isTsTaskFlow(task) && task.summary.status !== "waiting_for_human") {
      if (!ownerMayResume && !["running", "queued"].includes(task.summary.status)) {
        throw new TaskControlError(`任务 ${id} 当前没有可插话的会话，请先恢复任务`);
      }
      return (await this.intervene(id, { text: message, references }, actor)).task;
    }
    if (task.summary.status === "waiting_for_human") {
      if (!resolved) throw new TaskControlError("这一单正等你的决定,请在决定卡里回答");
    } else if (!ownerMayResume && !["running", "queued"].includes(task.summary.status)) {
      throw new TaskControlError(`任务 ${id} 当前是 ${task.summary.status},没有在跑的会话可插话`);
    }
    // 前缀只标"谁在说话",不标"什么场景":这里是普通插话通道,单仓
    // 任务也走它。曾经无条件写"[跨仓协作 · x]",单仓插话被模型当成
    // 跨仓消息记进了交付件(spec 里出现"用户跨仓消息补充",MFC-021)。
    // 真正的跨仓同步走 /cross-repository-update,自带跨仓抬头。
    // 批注批次含平台生成的回执指令；其用户原文已在 annotations 账中，不能再冒充插话。
    const input = source === "user" ? recordTaskConversationInput(task.summary, combined, actor) : undefined;
    this.refreshOwnerInputs(task);
    const instructionRef = input ? `[${input.source === "message" ? "责任人指令编号" : "协作者消息编号"} ${input.id}]\n` : "";
    const delivered = actor
      ? (actor === task.summary.luban_account
          ? `${instructionRef}[责任人 ${actor} 插话] ${combined}`
          : `${instructionRef}[协作者 ${actor} 插话] ${combined}`)
      : `${instructionRef}${combined}`;
    if (input && task.summary.status !== "waiting_for_human" && this.isDevelopmentOwner(task, actor)) {
      const feedback = this.options.host?.continuousReview === true && this.hasDeliveryMr(task)
        && this.atHostDeliveryWait(task)
        && !task.pendingOwnerMessages?.some(message => message.feedback);
      rememberOwnerMessage(task, { id: input.id, text: delivered, ...(feedback ? { feedback: true } : {}) });
      this.writeTaskState(task, true);
    }
    // 「捎过去的话」只摆附言和引用名:送达用的正文里整份知识都注进去了,
    // 原样列出来是几万字的墙(用户 2026-09-02 拍板"只显示引用名")。
    const receipt = {
      display: source === "review_batch" ? "已交办检视意见" : message || "（只引用了知识，没有附言）",
      ...(source === "review_batch" ? { source } : {}),
      ...(resolved ? { references: resolved.labels } : {}),
    };
    if (task.retainedSession && (["running", "queued"].includes(task.summary.status) || (ownerMayResume && task.hostActionActive && !task.prepushActive))) {
      task.pendingMainSteers = [...(task.pendingMainSteers ?? []), delivered];
      if (input && ownerMayResume) task.summary.status = "queued";
      this.recordDeferredInterrupt(task, delivered, "mission", receipt);
      if (resolved) this.recordSteerKnowledge(task, resolved.footprints);
      this.persist(task);
      return this.project(task);
    }
    if (task.summary.status === "waiting_for_human") {
      // 决定窗口不开插话通道(同一件事不能有两个入口),但引用的知识
      // 版本已固定,压进决定的 continuation,决定提交时一并送达。
      task.pendingDecisionKnowledge = [
        ...(task.pendingDecisionKnowledge ?? []), delivered];
      this.recordSteerKnowledge(task, resolved!.footprints);
      this.persist(task);
      this.recordDeferredInterrupt(task, delivered, "decision", receipt);
      this.options.log?.(`任务 ${id} 引用了 ${resolved!.labels.join("、")}`
        + ",将随下一次决定送达");
      return { ...task.summary };
    }
    if (!ownerMayResume && (task.summary.status === "queued" || !task.driver)) {
      // 排队和启动期间共用待送消息；工作区尚无执行者也可以先收下要求。
      task.pendingMainSteers = [...(task.pendingMainSteers ?? []), delivered];
      if (resolved) this.recordSteerKnowledge(task, resolved.footprints);
      this.persist(task);
      this.recordDeferredInterrupt(task, delivered, "mission", receipt);
      return { ...task.summary };
    }
    if (ownerMayResume && (task.prepushActive || !task.driver || (task.driver.isIdle && task.settlingDriver !== task.driver))) {
      // 先撤回旧执行权，停净验证，再由原主会话读取原话并判断影响。
      // 旧回合不再推进，但补充要求仍应使用原编码环境。
      if (task.driver?.isIdle) retainIdleSession(task);
      task.controlEpoch += 1;
      const steerEpoch = task.controlEpoch;
      task.pendingMainSteers = [...(task.pendingMainSteers ?? []), delivered];
      if (input && ["await_merge", "verifying"].includes(task.summary.status)) {
        task.summary.status = "queued";
        task.summary.detail = "已收到责任人的新消息，正在接续原任务";
      }
      this.recordDeferredInterrupt(task, delivered, "mission", receipt);
      this.persist(task);
      if (task.summary.delivery?.pipeline?.startsWith("running")) {
        this.bypass(task, "处理消息期间观察原流水线", this.pollPipeline(task, steerEpoch, { background: true, immediately: true }));
      }
      try {
        if (task.prepushActive) await this.stopPrePush(id, actor, false);
        if (!this.current(task, steerEpoch)) return this.project(task);
        if ((task.driver && !task.driver.isIdle) || task.assistantActive) throw new Error("正在交接执行会话，请稍后重试");
        const failure = task.mergeContainerStop ? await task.mergeContainerStop
          : task.container && !this.mainContainerWorkspaces.has(task.container)
            ? await this.stopTaskContainer(task, "归还非主编码容器时") : undefined;
        if (!this.current(task, steerEpoch)) return this.project(task);
        if (failure) throw new Error(failure);
      } catch (error) {
        if (!this.current(task, steerEpoch)) return this.project(task);
        this.taskHostRuntime(task, steerEpoch).fail?.(String(error));
        throw new TaskControlError(`补充要求已保存，恢复失败：${String(error)}`);
      }
      try { this.openOwnerMessageFeedback(task); }
      catch { discardRetainedSession(task); } // 重建会话使用同一条已保存的消息。
      this.queueMainSession(task, "已收到责任人的新要求，继续当前任务");
      return this.project(task);
    }
    if (input && ownerMayResume && ["await_merge", "verifying"].includes(task.summary.status)) {
      task.summary.status = "running";
      task.summary.detail = "Agent 正在处理责任人的新消息";
      this.persist(task);
    }
    await task.driver!.steer(delivered, receipt);
    if (resolved) this.recordSteerKnowledge(task, resolved.footprints);
    this.options.log?.(`任务 ${id} 已插话(本轮工具调用结束后送达)`);
    return { ...task.summary };
  }

  async intervene(id: string, input: UnifiedInterventionRequest, actor?: string): Promise<UnifiedInterventionResult & { task: TaskSummary }> {
    const task = this.requireTask(id);
    return runTaskIntervention(task, input, actor, this.interventionHost(task));
  }

  private interventionHost(task: TaskState, waitForResume = false): TaskInterventionHost {
    return {
      annotations: () => this.annotations(task),
      workspaceOwnedByMain: () => !this.takeoverOwnsWorkspace(task, true),
      specialCardWaiting: () => !!task.summary.waiting
        && (task.summary.waiting.step.startsWith("cloud_") || [MR_DESCRIPTION_STEP, HOST_PUSH_CONFIRM_STEP].includes(task.summary.waiting.step)),
      canQueue: () => !(task.hostActionActive || task.deliveryActive || task.transportActive
        || (waitForResume && task.summary.status === "paused")),
      formatAnnotations: items => this.renderWorkspaceAnnotations(task, items),
      resolveKnowledge: references => this.resolveSteerKnowledge(references),
      recordKnowledge: footprints => this.recordSteerKnowledge(task, footprints),
      project: () => this.project(task), persist: () => { this.persist(task, true); },
      queueMainSession: detail => this.queueMainSession(task, detail),
      stopPrePush: sender => this.stopPrePush(task.summary.id, sender, false),
    };
  }

  async listTaskSkills(id: string): Promise<TaskSkillsResult> {
    return listTaskSkills(this.requireTask(id), this.options.dataDir);
  }

  listInterventionQueue(id: string): QueuedInterventionItem[] {
    return listInterventionQueue(this.requireTask(id));
  }

  cancelQueuedIntervention(id: string, queueId: string, actor?: string): QueuedInterventionItem[] {
    const task = this.requireTask(id);
    return cancelQueuedIntervention(task, queueId, actor, this.annotations(task), () => this.persist(task, true));
  }

  async promoteQueuedIntervention(id: string, queueId: string, actor?: string): Promise<QueuedInterventionItem[]> {
    const task = this.requireTask(id);
    return promoteQueuedIntervention(task, queueId, actor, this.interventionHost(task));
  }

  private requireTask(id: string, message = `任务 ${id} 不存在`): TaskState {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(message);
    return task;
  }

  private isDevelopmentOwner(task: TaskState, actor?: string): boolean {
    return !this.isRequirementAnalysis(task) && (actor ?? "本地用户") === (task.summary.luban_account ?? "本地用户");
  }

  private rememberOwnerDecision(task: TaskState, waiting: WaitingRecord): void {
    if (waiting.continuation?.owner_message === true) {
      rememberOwnerMessage(task, { id: waiting.waiting_id, text: renderDecision(waiting), decision: true });
    }
  }

  private restoreOwnerMessages(task: TaskState): void {
    const summary = task.summary;
    const hadLegacy = Object.hasOwn(summary, "requirement_change");
    const legacy = removeLegacyOwnerMessage(summary);
    if (!summary.delivery?.final_mr && !["completed", "canceled"].includes(summary.status)) {
      if (legacy) {
        const input = new TaskHostLedger(summary).read().instructions.find(row => row.id === legacy.id);
        const decision = !input ? task.humanGate.get(legacy.id) : undefined;
        if (input || decision?.status === "resolved") {
          const feedbackSource = `requirement:${legacy.version}`;
          const opened = new FeedbackStore(join(summary.workspace, "feedback", "index.jsonl")).list()
            .some(row => row.source === "scope" && row.source_id === feedbackSource);
          rememberOwnerMessage(task, { id: legacy.id, text: input?.text ?? renderDecision(decision!),
            ...(decision ? { decision: true } : {}), ...(this.hasDeliveryMr(task) ? { feedback: true } : {}),
            ...(opened ? { feedbackSource } : {}) });
        }
        if (legacy.obsoleteWaiting && summary.waiting?.waiting_id === legacy.obsoleteWaiting) {
          const card = task.humanGate.get(legacy.obsoleteWaiting);
          if (card?.status === "waiting") {
            task.humanGate.supersede(card.waiting_id, { stateVersion: card.state_version, notes: "原提交无需另行确认" });
            summary.waiting = undefined;
            if (summary.status === "waiting_for_human") summary.status = "queued";
          }
        }
      }
      if (task.pendingOwnerMessages?.length && !summary.delivery?.stalled && ["await_merge", "verifying", "running", "queued"].includes(summary.status)) {
        summary.status = "queued";
        summary.detail = "已恢复责任人的待处理消息，继续原任务";
        const decision = task.pendingOwnerMessages.findLast(message => message.decision);
        const record = decision && task.humanGate.get(decision.id);
        if (!task.pendingResume && record?.status === "resolved") task.pendingResume = record;
      }
      const messages = ownerMessagesForRecovery(task);
      task.pendingMainSteers = [...new Set([...messages, ...(task.pendingMainSteers ?? [])])];
    }
    if (hadLegacy || task.pendingOwnerMessages?.length) this.writeTaskState(task, true);
  }

  /** 延后送达的插话也要立刻落一条账。等人决定/排队时的 @ 引用不经
   * steer 队列,而「捎过去的话」只重放事件账里的 via=interrupt——不落账,
   * 页面就永远停在"已捎过去,待读取状态会在下方更新"(用户 2026-09-02
   * 实测)。等人决定时主会话通常还活着(卡在人工闸里),必须借它的
   * emit 记账共用编号;没有会话(排队)才另开实例。记账是旁路,
   * 失败只记日志,不能挡住引用本身的送达。 */
  private recordDeferredInterrupt(
    task: TaskState,
    text: string,
    deferred: "decision" | "mission",
    receipt: { display: string; references?: string[] },
  ): void {
    try {
      const driver = task.driver ?? task.retainedSession?.driver;
      if (driver) {
        driver.noteUserMessage(text, { deferred, ...receipt });
        return;
      }
      const log = new EventLog(
        join(task.summary.workspace, "events.jsonl"),
        (event) => this.bypass(
          task, "投影事件", this.options.projection?.appendEvent(event)));
      log.append({
        eventId: log.lastEventId() + 1,
        taskId: task.summary.id,
        sessionId: "host",
        ts: new Date().toISOString(),
        kind: "user_message",
        payload: { text, via: "interrupt", deferred, ...receipt },
      });
    } catch (error) {
      this.options.log?.(
        `任务 ${task.summary.id} 延后插话记账失败: ${String(error)}`);
    }
  }

  /** 旁路开发助手的读侧：回复来自助手快照，命令/文件工具结果来自
   * 任务 SSE 正本。服务重启后没有活会话却仍写 running 时如实改中断。 */
  developerAssistant(id: string, preparedEvents?: SemanticEvent[]): DeveloperAssistantView {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    let snapshot = readDeveloperAssistant(task.summary.workspace);
    if (["working", "running"].includes(snapshot.state)
        && !task.assistantActive) {
      snapshot = interruptDeveloperAssistant(task.summary.workspace);
    }
    const events = preparedEvents ?? readActivityEvents(this.eventLogPath(id)) as SemanticEvent[];
    return {
      ...snapshot,
      messages: developerAssistantConversation(snapshot, events),
      tools: developerAssistantTools(events),
      availability: this.developerAssistantAvailability(task),
    };
  }

  private recoverDeveloperAssistantHandoff(task: TaskState) {
    const workspace = task.summary.workspace;
    const snapshot = readDeveloperAssistant(workspace);
    if (task.summary.status === "failed") return snapshot;
    if (["pausing", "paused"].includes(task.summary.status) && snapshot.state === "acquiring") return snapshot;
    if (task.summary.status === "paused" && ["working", "running", "returning"].includes(snapshot.state)) {
      return writeDeveloperAssistant(workspace, {
        ...snapshot, state: "ready", error: "服务重启中断了上次操作，代码现场已保留，可以继续操作或交回。",
      });
    }
    if (task.summary.status !== "paused" && snapshot.state === "ready"
        && (snapshot.handoff?.state === "returned" || (!snapshot.handoff && task.summary.control?.last_action === "resume"))) {
      return writeDeveloperAssistant(workspace, { ...snapshot, state: "idle", error: undefined });
    }
    if (["acquiring", "working", "running", "returning"].includes(snapshot.state)) {
      return interruptDeveloperAssistant(workspace);
    }
    return snapshot;
  }

  private developerAssistantAvailability(
    task: TaskState,
  ): DeveloperAssistantAvailability {
    if (task.summary.delivery?.final_mr) {
      return { available: false, code: "not_editable", mode: "unavailable", reason: FINAL_MR_ASSISTANT_READ_ONLY };
    }
    if (!this.options.isolation) {
      return {
        available: false,
        code: "core_unavailable",
        mode: "unavailable",
        reason: "当前部署未启用任务隔离容器，开发接管不可用",
      };
    }
    if (this.isRequirementAnalysis(task)) {
      return {
        available: false,
        code: "not_editable",
        mode: "unavailable",
        reason: "需求理解阶段请继续使用检视与批注；开发接管只处理具体代码仓任务",
      };
    }
    if (!task.cwd || task.summary.workspace_reclaimed_at) {
      return {
        available: false,
        code: "core_unavailable",
        mode: "unavailable",
        reason: "代码现场尚未就绪或已回收，暂不能接管",
      };
    }
    if (["completed", "await_merge", "canceled", "failed"]
        .includes(task.summary.status)) {
      return {
        available: false,
        code: "not_editable",
        mode: "unavailable",
        reason: `任务当前是 ${task.summary.status}，没有可接管的活动代码现场`,
      };
    }
    return inspectDeveloperAssistantAvailability(
      task.cwd,
      this.options.host?.kernelRoot,
    );
  }

  /**
   * 用户发给开发接管会话的每条消息都先持久化。首次消息由服务端负责
   * 安全暂停主任务，后续消息复用同一 Pi 会话；working 期间的新消息走
   * steer，和本地 CLI 一样在当前工具结束后送达。
   */
  startDeveloperAssistant(
    id: string,
    text: string,
    actor: string,
  ): DeveloperAssistantView {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const message = text.trim();
    if (!message) throw new TaskControlError("请告诉开发助手要检查或处理什么");
    if (message.length > 12_000) {
      throw new TaskControlError("开发助手单条要求不能超过 12000 字");
    }
    const availability = this.developerAssistantAvailability(task);
    if (!availability.available) {
      throw new TaskControlError(availability.reason);
    }
    const workspace = task.summary.workspace;
    let previous = readDeveloperAssistant(workspace);
    if (["working", "running"].includes(previous.state)
        && !task.assistantActive) {
      previous = interruptDeveloperAssistant(
        workspace, "上一轮开发会话已不在运行，本条指令将重建会话");
    }
    if (previous.state === "returning" || this.developerAssistantReturns.has(task)) {
      throw new TaskControlError("开发现场正在交还主任务，请等待交还完成");
    }

    if (["working", "running"].includes(previous.state)) {
      appendDeveloperAssistantMessage(workspace, "user", message, "working");
      recordTaskHostInstruction(task.summary, message, actor);
      this.refreshOwnerInputs(task);
      // 首轮容器/会话还在启动时先落盘；mission 会在会话
      // 真正就绪后读到它。会话已就绪则直接 steer。
      if (task.assistantActive && !task.driver) {
        return this.developerAssistant(id);
      }
      if (!task.driver || !task.assistantActive) {
        throw new TaskControlError("开发会话正在恢复，请稍后重试本条指令");
      }
      const epoch = task.assistantEpoch;
      void task.driver.steer(message).catch((error) => {
        if (task.assistantEpoch !== epoch || task.summary.delivery?.final_mr) return;
        const current = readDeveloperAssistant(workspace);
        const state = task.assistantActive
          && ["working", "running"].includes(current.state)
          ? "working" : current.state;
        appendDeveloperAssistantMessage(
          workspace, "assistant", `追加指令未能送达：${String(error)}`,
          state, String(error));
      });
      return this.developerAssistant(id);
    }

    if (previous.state === "acquiring") {
      appendDeveloperAssistantMessage(workspace, "user", message, "acquiring");
      recordTaskHostInstruction(task.summary, message, actor);
      this.refreshOwnerInputs(task);
      return this.developerAssistant(id);
    }

    // 首次接管时，running / waiting_for_human 本来就可能占有主
    // 会话和容器。它们由 pause 立即中止并释放，
    // 不能当成开发助手残留而拒绝。
    if (task.summary.status !== "paused") {
      appendDeveloperAssistantMessage(workspace, "user", message, "acquiring");
      recordTaskHostInstruction(task.summary, message, actor);
      this.refreshOwnerInputs(task);
      this.options.log?.(`任务 ${id} 开发现场由 ${actor} 请求接管`);
      const epoch = task.assistantEpoch;
      void this.pause(id, actor).then(() => {
        this.activatePendingDeveloperAssistant(task);
      }).catch((error) => {
        if (task.assistantEpoch !== epoch || task.summary.delivery?.final_mr) return;
        appendDeveloperAssistantMessage(
          workspace, "assistant", `未能接管主现场：${String(error)}`,
          "failed", String(error));
      });
      return this.developerAssistant(id);
    }

    if (previous.state === "failed" && (task.driver || task.container)) {
      throw new TaskControlError("上一次接管操作尚未确认释放资源，请重试停止当前动作或交回给 Agent");
    }
    if (task.driver && task.container) {
      appendDeveloperAssistantMessage(workspace, "user", message, "working");
      recordTaskHostInstruction(task.summary, message, actor);
      this.refreshOwnerInputs(task);
      this.launchDeveloperAssistantTurn(task, message, true);
      return this.developerAssistant(id);
    }

    if (task.driver || task.container) {
      throw new TaskControlError("主任务的会话或容器尚未释放，请稍后重试");
    }

    appendDeveloperAssistantMessage(workspace, "user", message, "acquiring");
    recordTaskHostInstruction(task.summary, message, actor);
    this.refreshOwnerInputs(task);
    this.options.log?.(`任务 ${id} 开发现场由 ${actor} 请求接管`);
    this.activatePendingDeveloperAssistant(task);
    return this.developerAssistant(id);
  }

  private activatePendingDeveloperAssistant(task: TaskState): void {
    const workspace = task.summary.workspace;
    const previous = readDeveloperAssistant(workspace);
    if (task.summary.status !== "paused" || previous.state !== "acquiring"
        || task.assistantActive || task.driver || task.container) return;
    const availability = this.developerAssistantAvailability(task);
    if (!availability.available || !task.cwd) {
      appendDeveloperAssistantMessage(
        workspace, "assistant", availability.reason, "failed",
        availability.reason);
      return;
    }
    this.observeDuringTakeover(task);
    let handoff: DeveloperAssistantHandoff | undefined;
    if (this.options.host && task.cwd) {
      let initial;
      try {
        initial = captureDeveloperAssistantWorktree(task.cwd);
      } catch (error) {
        // 现场摘要只用于帮助主 Agent 少做一次扫描，不是运行门禁。
        // Git/哈希读取偶发失败时仍允许助手工作，恢复后由主 Agent
        // 重新读取 current 与工作区，避免把任务永久留在暂停态。
        this.options.log?.(
          `任务 ${task.summary.id} 开发助手起点摘要不可用，将在交还时刷新: ${String(error)}`,
        );
        initial = {
          sha: "unavailable",
          fingerprint: "unavailable",
          paths: [],
          path_fingerprints: {},
        };
      }
      handoff = beginDeveloperAssistantHandoff(
        previous.handoff,
        availability,
        initial,
      );
    }
    beginDeveloperAssistantWork(workspace, previous, handoff);
    const latest = [...previous.messages].reverse()
      .find((item) => item.role === "user")?.text ?? "继续检查当前现场";
    this.launchDeveloperAssistantTurn(task, latest, false);
  }

  private launchDeveloperAssistantTurn(
    task: TaskState,
    message: string,
    continued: boolean,
  ): void {
    if (task.assistantActive) {
      throw new TaskControlError("开发助手仍在处理上一轮输入");
    }
    const epoch = (task.assistantEpoch ?? 0) + 1;
    task.assistantEpoch = epoch;
    const work = this.runDeveloperAssistant(task, epoch, message, continued);
    task.assistantStartedAt = Date.now();
    task.assistantActive = work;
    void work.catch((error) => {
      this.options.log?.(
        `任务 ${task.summary.id} 开发助手异常: ${String(error)}`);
    }).finally(() => {
      if (task.assistantActive === work) {
        task.assistantActive = undefined;
        task.assistantStartedAt = undefined;
      }
    });
  }

  private async runDeveloperAssistant(
    task: TaskState,
    epoch: number,
    message: string,
    continued: boolean,
  ): Promise<void> {
    const workspace = task.summary.workspace;
    let driver: CloudSession | undefined;
    let container: TaskCommandContainer | undefined;
    let keepSession = false;
    let businessModuleKnowledge: MaterializedBusinessModuleKnowledge = {
      entries: [], skill_paths: [], warnings: [],
    };
    try {
      if (!task.cwd) throw new Error("开发助手缺少代码工作区");
      if (continued) {
        if (!task.driver || !task.container) {
          throw new Error("开发会话资源已经释放，将在下一条指令时重建");
        }
        driver = task.driver;
        container = task.container;
        const outcome = await driver.continueWith(message);
        await this.settleDeveloperAssistantTurn(task, epoch, driver, outcome);
        keepSession = true;
        return;
      }
      // 必须在容器 start 之前物化：root 宿主会在 start 前把整棵 bind
      // 工作区交给非 root 容器用户。若反过来，0440 的模块正文会在容器
      // 启动后由 root 新建，Agent 的 Read/Grep 反而读不到。
      businessModuleKnowledge = materializeBusinessModuleKnowledge({
        selected: task.summary.business_modules,
        taskWorkspace: workspace,
        runtimeWorkspace: task.cwd,
      });
      for (const warning of businessModuleKnowledge.warnings) {
        this.options.log?.(
          `[developer-assistant-business-module] 任务 ${task.summary.id}: ${warning}`);
      }
      task.containerWorkspace = task.cwd;
      container = await this.startCodingContainer(task, {
        gitReadOnly: true,
        // 开发助手只处理代码现场，不参与流水线修复；任务级 pipeline
        // 材料不应因它复用 Coding 容器实现而越过角色边界。
        pipelineArtifacts: false,
        reviewMaterials: false,
      });
      if (!this.developerAssistantCurrent(task, epoch)) {
        // 停止可能与容器启动同时发生。保留句柄直到 stop 成功，才能在失败时重试。
        if (task.summary.status === "paused" && !task.container) task.container = container;
        throw new Error("开发助手启动期间任务状态已变化");
      }
      task.container = container;

      const agentDir = join(workspace, "pi-agent");
      mkdirSync(agentDir, { recursive: true });
      this.hardenAgentGitBoundary(agentDir, task.cwd, task);
      const modelBundle = this.sessionModels(task);
      writeFileSync(join(agentDir, "models.json"),
        JSON.stringify(modelBundle.json), {
          mode: 0o600,
        });

      let repositorySkillPaths: string[] = [];
      let repositorySkillResources: Array<KnowledgeResourceRef & {
        actual_path: string;
      }> = [];
      const repository = task.summary.repo_url ?? this.effectiveDefaultRepo();
      if (repository) {
        const materialized = materializeRepositorySkills({
          selected: task.summary.repository_skills,
          bindings: [{ repository, workspace: task.cwd }],
          snapshotRoot: join(task.cwd, ".mae-flow-work", "repository-skills"),
          reservedNames: hostSkillNames(this.options.dataDir),
          blockedPaths: readResourceBlocks(this.options.dataDir),
        });
        this.freezeRepositoryNativeSkills(task, materialized);
        repositorySkillPaths = materialized.paths;
        repositorySkillResources = materialized.entries.map(({ path, skill }) => ({
          id: skill.id,
          kind: "skill" as const,
          name: skill.name,
          path: skill.relative_path,
          repository: skill.repository,
          description: skill.description,
          digest: skill.digest,
          selected: true,
          actual_path: path,
        }));
        for (const warning of materialized.warnings) {
          this.options.log?.(
            `[developer-assistant-skill] 任务 ${task.summary.id}: ${warning}`);
        }
      }
      const eventLog = new EventLog(
        join(workspace, "events.jsonl"),
        (event) => this.bypass(
          task, "投影开发助手事件", this.options.projection?.appendEvent(event)),
      );
      const transcriptRoot = join(workspace, "developer-assistant");
      mkdirSync(transcriptRoot, { recursive: true });
      driver = await CloudSession.create({
        taskId: task.summary.id,
        thinkingLevel: () => this.taskThinkingLevel(task),
        workspace: task.cwd,
        agentDir,
        agentEngine: this.taskAgentEngine(task),
        repositoryResourceBlocks: () =>
          readResourceBlocks(this.options.dataDir),
        humanFacing: true,
        // 开发助手也能查记忆(§8:所有会话同有);不挂首改目录提醒——
        // 人在接管,提醒是给自动跑的主 Agent 的。
        extraTools: this.memoryTools(task),
        componentKnowledge: this.componentKnowledge(task),
        componentAnalysisContext: () => this.componentAnalysisContext(task),
        memoryContext: () => this.taskMemoryContext(task),
        hostSkillsDir: taskHostSkillsDir(this.options.dataDir, task.summary),
        knowledgeModuleDataDir: this.options.dataDir,
        knowledgeContext: task.summary.host_skills_pinned ? undefined : {
          repositories: task.summary.repositories ?? [],
          technologies: [...new Set((task.summary.repository_profiles ?? [])
            .flatMap((profile) => profile.technologies))],
          businessModuleIds: (task.summary.business_modules ?? [])
            .map((module) => module.id),
        },
        repositorySkillPaths,
        repositorySkillResources,
        businessModuleKnowledge,
        knowledgeTrace: this.knowledgeTrace(task, task.cwd),
        provider: modelBundle.choice?.provider ?? this.options.provider,
        model: modelBundle.choice?.model ?? this.options.model,
        eventLog,
        transcript: new TranscriptStore(
          join(transcriptRoot, "transcript.jsonl"),
          DEVELOPER_ASSISTANT_SESSION,
        ),
        gate: new GateService({
          contract: developerAssistantGateContract(this.options.contract),
          // 文件工具只够得着代码仓；任务台账、流水线材料和助手快照
          // 位于仓外，旁路会话没有读取或改写它们的理由。
          workspace: task.cwd,
          cwd: task.cwd,
          log: this.options.log,
          failClosed: true,
        }),
        humanGate: task.humanGate,
        allowHumanQuestions: false,
        allowSubagents: false,
        sessionId: DEVELOPER_ASSISTANT_SESSION,
        currentStep: () => this.currentStepLabel(task),
        compactAnchor: () => `开发助手只处理当前代码现场：${requirementContext(
          task.summary.requirement,
          task.summary.requirement_document,
          AGENT_REQUIREMENT_DOCUMENT,
        )}`,
        onTokenUsage: (sample) => this.recordTaskTokenUsage(task, sample),
        vision: this.taskVision(task),
        bashOperations: {
          exec: (command, dir, execOptions) =>
            container!.exec(command, dir, execOptions),
        },
        afterFileMutation: this.options.isolation
          ? (path) => {
            repairContainerMutationOwnership({
              workspace: task.cwd!,
              path,
              user: this.options.isolation?.user,
            });
          }
          : undefined,
        log: this.options.log,
      });
      if (!this.developerAssistantCurrent(task, epoch)) {
        throw new Error("开发助手会话就绪前任务状态已变化");
      }
      task.driver = driver;
      const snapshot = readDeveloperAssistant(workspace);
      const outcome = await driver.start(developerAssistantMission(
        requirementContext(
          task.summary.requirement,
          task.summary.requirement_document,
          AGENT_REQUIREMENT_DOCUMENT,
        ),
        snapshot.messages,
        this.developerAssistantAvailability(task),
      ));
      await this.settleDeveloperAssistantTurn(task, epoch, driver, outcome);
      keepSession = true;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      if (this.developerAssistantCurrent(task, epoch)) {
        appendDeveloperAssistantMessage(
          workspace,
          "assistant",
          `本轮未能完成：${detail}`,
          "failed",
          detail,
        );
      }
    } finally {
      if (keepSession) return;
      if (driver && task.driver === driver) task.driver = undefined;
      driver?.dispose();
      if (container) {
        try {
          await container.stop();
          if (task.container === container) task.container = undefined;
        } catch (error) {
          const detail = `开发助手容器未能确认释放：${String(error)}`;
          if (!this.developerAssistantCurrent(task, epoch)) {
            this.options.log?.(detail);
            return;
          }
          appendDeveloperAssistantMessage(
            workspace, "assistant", detail, "failed", detail);
        }
      }
    }
  }

  private developerAssistantCurrent(task: TaskState, epoch: number): boolean {
    return this.tasks.get(task.summary.id) === task
      && task.assistantEpoch === epoch
      && task.summary.status === "paused";
  }

  private async settleDeveloperAssistantTurn(
    task: TaskState,
    epoch: number,
    driver: CloudSession,
    first: Awaited<ReturnType<CloudSession["continueWith"]>>,
  ): Promise<void> {
    let outcome = first;
    while (true) {
      if (!this.developerAssistantCurrent(task, epoch)) return;
      if (outcome.status !== "turn_finished") {
        throw new Error(outcome.detail ?? outcome.reason
          ?? "开发助手会话异常结束");
      }
      const late = driver.takeUndeliveredSteers();
      if (late.length) {
        outcome = await driver.continueWith(late.join("\n\n"));
        continue;
      }
      const reply = driver.finalReply().trim();
      if (!reply) throw new Error("开发助手没有返回可展示的处理结果");
      appendDeveloperAssistantMessage(
        task.summary.workspace, "assistant", reply, "ready");
      return;
    }
  }

  private assertDeveloperAssistantControl(task: TaskState, epoch = task.assistantEpoch ?? 0): void {
    if (task.summary.delivery?.final_mr) throw new TaskControlError(FINAL_MR_ASSISTANT_READ_ONLY);
    if ((task.assistantEpoch ?? 0) !== epoch || this.tasks.get(task.summary.id) !== task)
      throw new TaskControlError("开发助手状态已变化，请刷新任务详情");
  }

  private async releaseDeveloperAssistantWriter(task: TaskState, epoch: number): Promise<string[]> {
    const driver = task.driver;
    const container = task.container;
    const cleanup = await Promise.allSettled([
      driver?.abort() ?? Promise.resolve(),
      container?.stop() ?? Promise.resolve(),
    ]);
    if (cleanup[0].status === "fulfilled" && task.driver === driver) {
      task.driver = undefined;
      driver?.dispose();
    }
    if (cleanup[1].status === "fulfilled" && task.container === container) {
      task.container = undefined;
    }
    this.assertDeveloperAssistantControl(task, epoch);
    return cleanup.flatMap((result, index) =>
      result.status === "rejected"
        ? [`${index === 0 ? "会话中止" : "容器回收"}: ${String(result.reason)}`]
        : []);
  }

  /** 停止当前开发动作但不交还主现场。下一条消息会在同一接管上下文里
   * 懒重建会话，避免 Pi abort 后复用一个不确定的 session。 */
  async stopDeveloperAssistant(
    id: string,
    actor: string,
  ): Promise<DeveloperAssistantView> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    this.assertDeveloperAssistantControl(task);
    const snapshot = readDeveloperAssistant(task.summary.workspace);
    if (snapshot.state === "acquiring") {
      appendDeveloperAssistantMessage(
        task.summary.workspace, "assistant",
        `已由 ${actor} 停止本次接管启动；主任务保持暂停，可以继续输入或交还。`,
        "ready");
      return this.developerAssistant(id);
    }
    if (!["working", "running"].includes(snapshot.state) && !(snapshot.state === "failed" && (task.driver || task.container))) {
      return this.developerAssistant(id);
    }
    const epoch = (task.assistantEpoch ?? 0) + 1;
    task.assistantEpoch = epoch;
    const activeTurn = task.assistantActive;
    let failures = await this.releaseDeveloperAssistantWriter(task, epoch);
    if (!failures.length && activeTurn) {
      await activeTurn;
      this.assertDeveloperAssistantControl(task, epoch);
      if (task.driver || task.container) failures = await this.releaseDeveloperAssistantWriter(task, epoch);
    }
    if (failures.length) {
      const detail = `停止当前开发动作时资源未能确认释放：${failures.join("；")}`;
      appendDeveloperAssistantMessage(
        task.summary.workspace, "assistant", detail, "failed", detail);
      throw new TaskControlError(detail);
    }
    appendDeveloperAssistantMessage(
      task.summary.workspace, "assistant",
      `当前动作已由 ${actor} 停止。代码现场仍由你接管，可以继续输入下一条指令。`,
      "ready");
    return this.developerAssistant(id);
  }

  private readonly developerAssistantReturns = new WeakMap<TaskState, Promise<TaskSummary>>();

  /** 显式退出 vibe-coding 接管：先停净旁路会话/容器，再冻结一次工作区
   * 差异并走既有内核 reconcile，最后才允许主任务重建。 */
  async returnDeveloperAssistant(
    id: string,
    actor: string,
  ): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const pending = this.developerAssistantReturns.get(task);
    if (pending) return pending;
    const work = this.returnDeveloperAssistantOnce(task, actor);
    this.developerAssistantReturns.set(task, work);
    try { return await work; }
    finally { this.developerAssistantReturns.delete(task); }
  }

  private async returnDeveloperAssistantOnce(task: TaskState, actor: string): Promise<TaskSummary> {
    this.assertDeveloperAssistantControl(task);
    if (task.summary.status !== "paused") {
      throw new TaskControlError("只有已接管并暂停的主现场可以交还");
    }
    const snapshot = readDeveloperAssistant(task.summary.workspace);
    if (["acquiring", "working", "running"].includes(snapshot.state)) {
      throw new TaskControlError("开发助手仍在工作；请先停止当前动作再交还");
    }
    if (task.assistantActive) {
      const previous = task.assistantEpoch ?? 0;
      await task.assistantActive;
      this.assertDeveloperAssistantControl(task, previous);
    }
    writeDeveloperAssistant(task.summary.workspace, {
      ...readDeveloperAssistant(task.summary.workspace),
      state: "returning",
      error: undefined,
    });
    const epoch = (task.assistantEpoch ?? 0) + 1;
    task.assistantEpoch = epoch;
    const failures = await this.releaseDeveloperAssistantWriter(task, epoch);
    if (failures.length) {
      const detail = `交还前资源未能确认释放：${failures.join("；")}`;
      writeDeveloperAssistant(task.summary.workspace, {
        ...readDeveloperAssistant(task.summary.workspace),
        state: "failed",
        error: detail,
      });
      throw new TaskControlError(detail);
    }
    this.finishDeveloperAssistantHandoff(task);
    return this.resume(task.summary.id, actor);
  }

  private finishDeveloperAssistantHandoff(task: TaskState): void {
    const snapshot = readDeveloperAssistant(task.summary.workspace);
    const prior = snapshot.handoff;
    let handoff = prior;
    if (prior && task.cwd && prior.state !== "returned") {
      let finished = prior;
      // 重试同一笔交还可复用已落盘的现场，再次接手会清除结束标记。
      if (!prior.finished_at || (prior.state !== "changed" && prior.state !== "unchanged")) {
        try {
          finished = finishDeveloperAssistantHandoff(prior, captureDeveloperAssistantWorktree(task.cwd));
        } catch (error) {
          finished = {
            ...prior, state: "changed", finished_at: new Date().toISOString(),
            paths_truncated: true, derived_only: false,
            message: `现场摘要暂时不可读，主任务恢复后会自行重新扫描：${String(error)}`,
          };
        }
      }
      handoff = { ...finished, previous_publication: prior.previous_publication ?? publicationAtHandoff(task.summary.delivery) };
    }
    writeDeveloperAssistant(task.summary.workspace, { ...snapshot, state: "ready", handoff }, true);
  }

  private async finishHostAction(task: TaskState, epoch = task.controlEpoch): Promise<boolean> {
    if (task.hostActionActive) return task.hostActionActive;
    const work = finishTaskHostOperation(this.taskHostRuntime(task, epoch));
    task.hostActionActive = work;
    try { return await work; }
    finally {
      if (task.hostActionActive === work) task.hostActionActive = undefined;
      if (this.current(task, epoch) && (task.pendingMainSteers?.length || hasSendableIntervention(task)) && !task.driver
          && ["verifying", "await_merge"].includes(task.summary.status)) {
        this.queueMainSession(task, "已收到补充要求，继续当前任务");
      }
      // 长时间等待流水线或异常退出不常驻会话；短操作及人工推送决定复用。
      if (!["queued", "running", "waiting_for_human"].includes(task.summary.status)) discardRetainedSession(task);
      setImmediate(() => this.bypass(undefined, "宿主操作后续跑", this.pump()));
    }
  }

  private async createDeliveryMr(task: TaskState, input: Parameters<typeof createMergeRequest>[0]): ReturnType<typeof createMergeRequest> {
    if (task.mrCreateActive) return task.mrCreateActive;
    const previous = task.summary.delivery;
    const work = createMergeRequest({ ...input,
      participants: this.taskMrParticipants(task, input.repo) });
    task.mrCreateActive = work;
    try {
      const result = await work;
      if (previous?.mr_participants && previous.mr_url === result.url) result.participants = previous.mr_participants;
      return result;
    }
    finally { if (task.mrCreateActive === work) task.mrCreateActive = undefined; }
  }

  private taskMrParticipants(task: TaskState, repository = task.summary.repo_url) {
    const module = task.summary.business_module
      ?? this.tasks.get(task.summary.parent_task_id ?? "")?.summary.business_module;
    return resolveModuleMrParticipants(this.options.dataDir, module?.id, repository);
  }

  /** 用户主动纠正 AR：一次程序化迁移，不调用模型、不追加检视或验证。 */
  correctTicket(id: string, input: { ticket: string; title: string }, actor: string): TaskSummary {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (task.summary.delivery?.final_mr) throw new TaskControlError("已关联最终 MR，云端只跟踪合入结果");
    const ticket = input.ticket.trim(), title = input.title.trim();
    validateCorrectionTicket(ticket, title);
    if (task.summary.ticket_correction?.state === "running" && this.ticketCorrections.has(id)) return { ...task.summary };
    const retry = task.summary.ticket_correction?.state !== "completed" ? task.summary.ticket_correction : undefined;
    if (retry && (retry.ticket !== ticket || retry.title !== title)) throw new TaskControlError("请先重试完成当前单号纠正");
    if (!retry && ["completed", "canceled", "coordinating"].includes(task.summary.status)) throw new TaskControlError("请在尚未合入的具体交付任务中纠正单号");
    if (!retry && task.summary.ticket?.toLowerCase() === ticket.toLowerCase()) throw new TaskControlError("新单号与当前单号相同");
    if (task.assistantActive || task.mergeSettlement) throw new TaskControlError("当前正在接管或收口，请完成后再纠正单号");
    const correction: TicketCorrection = retry ?? { id: randomUUID(), old_ticket: task.summary.ticket ?? task.summary.id,
      ticket, title, actor, state: "running", can_cancel: true, message: "正在停止当前写入并保留现场", at: new Date().toISOString() };
    assertSafeTicketSegment(correction.old_ticket);
    if (task.cwd && !correction.cleanup_only) validateTicketCorrectionArtifacts(task.cwd, correction.old_ticket, correction.ticket);
    const path = correctionJournal(task.summary.workspace, correction.id);
    if (!existsSync(path)) writeCorrectionJson(path, { before: structuredClone(task.summary) });
    correction.state = "running";
    task.summary.ticket_correction = correction;
    if (!correction.cleanup_only) {
      task.controlEpoch += 1;
      this.removeFromQueue(id);
      task.summary.status = "paused";
      task.summary.detail = "正在纠正 AR 单号";
    }
    this.persist(task);
    const work = this.performTicketCorrection(task, path).catch(error => {
      correction.state = "failed";
      correction.message = String(error instanceof Error ? error.message : error);
      const saved = JSON.parse(readFileSync(path, "utf8"));
      if (saved.projected) {
        const resume = !correction.cleanup_only;
        correction.cleanup_only = true;
        correction.message = `新交付已生效，旧交付清理待重试：${correction.message}`;
        this.persist(task);
        if (resume) this.resumeAfterTicketCorrection(task, saved.before);
      } else {
        task.summary.status = "paused";
        task.summary.detail = `单号纠正未完成：${correction.message}；在任务详情中重试`;
        this.persist(task);
      }
    }).finally(() => this.ticketCorrections.delete(id));
    this.ticketCorrections.set(id, work);
    return { ...task.summary };
  }

  cancelTicketCorrection(id: string): TaskSummary {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const correction = task.summary.ticket_correction;
    if (!correction || correction.state !== "failed" || !correction.can_cancel || this.ticketCorrections.has(id)) {
      throw new TaskControlError("纠正已开始修改交付，请继续重试完成，不能撤回一半的交付");
    }
    const path = correctionJournal(task.summary.workspace, correction.id);
    const journal = JSON.parse(readFileSync(path, "utf8"));
    if (journal.local || journal.pushed || journal.projected) throw new TaskControlError("已有交付变化，请继续完成纠正");
    journal.canceled_at = new Date().toISOString(); writeCorrectionJson(path, journal);
    task.summary.ticket_correction = undefined;
    task.summary.control = { last_action: "pause", actor: correction.actor, at: new Date().toISOString(), paused_from: journal.before.status };
    task.summary.detail = "已撤销尚未执行的单号纠正，原交付未变；可继续原任务";
    this.persist(task);
    return { ...task.summary };
  }

  private ticketCorrections = new Map<string, Promise<void>>();

  private async performTicketCorrection(task: TaskState, path: string): Promise<void> {
    const correction = task.summary.ticket_correction!;
    const journal = JSON.parse(readFileSync(path, "utf8")) as TicketCorrectionJournal;
    const save = (message: string) => { correction.message = message; writeCorrectionJson(path, journal); this.persist(task); };
    if (!correction.cleanup_only) {
      await this.finishPause(task, journal.before.status);
      if (task.summary.status !== "paused") throw new Error("当前写入尚未安全结束，未修改单号");
      await task.prepushActive;
      await Promise.allSettled([task.transportActive, task.hostActionActive, task.mrCreateActive]);
      await task.reviewOutboxFlush;
      // 已发送的远端请求不能撤回；收尾后的实际收据优先于点击瞬间的快照。
      if (!journal.plan && !journal.projected) {
        journal.before.delivery = structuredClone(task.summary.delivery);
        save("正在核对已完成的远端操作");
      }
    }
    const cwd = task.cwd;
    const repo = task.summary.repo_url ?? this.effectiveDefaultRepo() ?? "";
    const platformUrl = this.effectivePlatformUrl();
    const credential = this.options.gitCredential?.(task.summary.luban_account);
    let oldDelivery = journal.before.delivery;
    let oldMr = oldDelivery?.mr_id ?? oldDelivery?.mr_url?.match(/(?:merge_requests|merge-requests)\/(\d+)/)?.[1];
    if (cwd && !journal.projected) validateTicketCorrectionArtifacts(cwd, correction.old_ticket, correction.ticket);
    let configuredBranch = "";
    if (cwd && existsSync(join(cwd, ".mae-flow.json"))) configuredBranch = JSON.parse(readFileSync(join(cwd, ".mae-flow.json"), "utf8")).config?.["分支名"] ?? "";
    if (cwd && existsSync(join(cwd, ".git")) && configuredBranch && !journal.plan) {
      const baseline = await frozenTaskBaseline(cwd)
        ?? (await deliveryChangeSnapshot(cwd))?.baseline;
      if (!baseline) throw new Error("未找到任务代码基线，未改写提交");
      const currentBranch = await runSafeWorktreeGitAsync(cwd, ["symbolic-ref", "--short", "HEAD"]);
      if (currentBranch.stdout.trim() !== configuredBranch) throw new Error("当前分支与任务分支不一致，未修改交付");
      journal.plan = await prepareTicketRewrite(cwd, correction.old_ticket, correction.ticket, baseline);
      save("已生成单号与提交映射，正在核对远端");
    }
    const plan = journal.plan;
    if (plan && !journal.remote_checked) {
      const shared = [...this.tasks.values()].find(other => other !== task && other.summary.repo_url === repo
        && !["completed", "canceled"].includes(other.summary.status)
        && (other.summary.delivery?.source_branch === plan.old_branch
          || (oldMr !== undefined && other.summary.delivery?.mr_id === oldMr)));
      if (shared) throw new Error(`旧分支仍被 ${shared.summary.id} 使用，不能删除其他任务的交付；请先解除共用分支`);
      const observed = await this.remoteDeliveryHost(task, task.controlEpoch).observe(plan.old_branch);
      journal.old_remote = observed.sha;
      if (observed.sha) {
        const includes = await runSafeWorktreeGitAsync(cwd!, ["merge-base", "--is-ancestor", observed.sha, plan.old_head]);
        if (includes.status !== 0) throw new Error("旧远端分支有本地尚未包含的提交，请先同步分支后再纠正，避免遗漏他人的代码");
      }
      if (journal.old_remote && oldMr === undefined && !oldDelivery?.mr_url && platformUrl) {
        const query = new URLSearchParams({ repo, source_branch: plan.old_branch, target_branch: oldDelivery?.target_branch ?? journal.before.baseline ?? "master" });
        const response = await fetch(`${platformUrl.replace(/\/+$/, "")}/mr/discover?${query}`, { headers: this.platformIdentity(task), signal: AbortSignal.timeout(15_000) });
        if (!response.ok) throw new Error(`无法核对旧分支是否已有 MR（HTTP ${response.status}），未改动远端`);
        const body = await response.json() as { mrs?: Array<{ id: string | number; url: string; source_branch: string; target_branch: string }> };
        if (!Array.isArray(body.mrs)) throw new Error("MR 查找结果不完整，未改动远端");
        const opened: NonNullable<typeof body.mrs> = [];
        for (const mr of body.mrs.filter(mr => mr.source_branch === plan.old_branch && mr.target_branch === query.get("target_branch"))) {
          const view = await this.remoteDeliveryHost(task, task.controlEpoch).gates(mr);
          if (view?.mrState === "opened") opened.push(mr);
        }
        if (opened.length > 1) throw new Error("旧分支关联多个开放 MR，请先确认对应交付");
        if (opened[0]) {
          oldMr = opened[0].id;
          oldDelivery = journal.before.delivery = { ...oldDelivery, mr_id: oldMr, mr_url: opened[0].url };
          save("已找回旧分支的 MR");
        }
      }
      if (oldMr !== undefined || oldDelivery?.mr_url) {
        const view = await fetchMrGates({ platformUrl, delivery: oldDelivery, repo, headers: this.platformIdentity(task), requireExisting: true });
        if (!view) throw new Error("暂时无法确认旧 MR 状态，未修改远端");
        if (view.mrState === "merged") throw new Error("旧 MR 已合入，不能按未合入任务更换单号");
        if (oldMr === undefined) throw new Error("旧 MR 缺少可操作的标识，未修改远端");
      }
      journal.remote_checked = true;
      save("远端已核对，正在切换本地单号与分支");
    }
    if (cwd && plan && !journal.local) {
      correction.can_cancel = false;
      save("正在切换本地分支");
      await applyTicketRewrite(cwd, plan, this.options.log);
      journal.local = true;
      save("本地分支已切换，代码和未提交内容保持不变");
    }
    // 远端先完成新的交付，再切换平台投影和清理旧资源。
    if (plan && journal.old_remote && !journal.pushed) {
      const publicationSha = plan.sha_map[journal.old_remote] ?? journal.old_remote;
      const observed = await this.remoteDeliveryHost(task, task.controlEpoch).observe(plan.branch);
      if (observed.sha && observed.sha !== publicationSha) throw new Error("新单号分支已被其他提交占用，未覆盖远端");
      const receipt = observed.sha === publicationSha
        ? { sha: publicationSha, ref: `refs/heads/${plan.branch}`, remote: "origin", url: repo }
        : await this.pushFromHostTransport(task, plan.branch, undefined, publicationSha);
      journal.pushed = { git_push: receipt };
      save("新分支已推送");
    }
    if (oldMr !== undefined && !journal.mr) {
      if (!platformUrl || !plan || !journal.pushed) throw new Error("缺少创建新 MR 的平台配置或推送记录");
      journal.mr = await createMergeRequest({ platformUrl, repo, sourceBranch: plan.branch,
        targetBranch: oldDelivery?.target_branch ?? journal.before.baseline ?? "master", title: correction.title,
        dtsNo: correction.ticket, credential, participants: this.taskMrParticipants(task, repo) });
      save("新 MR 已创建，正在同步任务与内核引用");
    }
    if (!journal.projected) {
      correction.can_cancel = false;
      save("正在同步任务记录");
      if (cwd) {
        if (existsSync(join(cwd, ".mae-flow.json"))) {
          if (!this.options.host) throw new Error("内核不可用，无法同步单号");
          correctKernelTicket({ host: { ...this.options.host, flowEngine: task.summary.flow_engine }, cwd, workspace: task.summary.workspace, taskId: task.summary.id,
            correction: { ...correction, ...plan, old_mr_id: oldMr, old_mr_url: oldDelivery?.mr_url,
              mr_id: journal.mr?.id, mr_url: journal.mr?.url } });
        }
        const orderPath = join(cwd, ".mae-flow-order.json");
        if (existsSync(orderPath)) {
          const order = JSON.parse(readFileSync(orderPath, "utf8"));
          order["单号"] = correction.ticket;
          if (plan) order["分支名"] = plan.branch;
          writeCorrectionJson(orderPath, order);
        }
        migrateTicketArtifacts(cwd, correction.old_ticket, correction.ticket);
        this.annotations(task).relocateTicketArtifacts(correction.old_ticket, correction.ticket, correction.actor);
      }
      const replacements = { ...plan?.sha_map, ...(plan ? { [plan.old_branch]: plan.branch,
        [`refs/heads/${plan.old_branch}`]: `refs/heads/${plan.branch}` } : {}) };
      task.summary.ticket = correction.ticket;
      task.summary.delivery = mapCorrectionReferences(journal.before.delivery, replacements);
      if (plan) task.summary.delivery = { ...task.summary.delivery, source_branch: plan.branch };
      if (journal.pushed?.git_push) task.summary.delivery = { ...task.summary.delivery,
        git_push: journal.pushed.git_push, sha: journal.pushed.git_push.sha };
      if (journal.mr) task.summary.delivery = { ...task.summary.delivery, mr_url: journal.mr.url,
        initial_mr: { url: journal.mr.url, head: journal.pushed?.git_push?.sha },
        mr_id: journal.mr.id, mr_participants: journal.mr.participants, mr_state: "opened", merged_sha: undefined };
      const oldPrepush = journal.before.delivery?.prepush;
      if (oldPrepush?.sha && plan?.sha_map[oldPrepush.sha]) {
        const previous = { sha: oldPrepush.sha, workspace_fingerprint: oldPrepush.workspace_fingerprint };
        const sha = plan.sha_map[oldPrepush.sha];
        const next = { sha, workspace_fingerprint: createHash("sha256").update(sha).digest("hex") };
        if (oldPrepush.state === "user_skipped" || getReusablePushReceipt(oldPrepush, previous)) {
          task.summary.delivery!.prepush = rebindEquivalentPrePushRevision(oldPrepush, previous, next, new Date().toISOString());
        }
      }
      task.summary.delivery_selection = mapCorrectionReferences(journal.before.delivery_selection, replacements);
      // 状态投影换 SHA，原始流水线日志和旧收据留在原处供追溯。
      const ledger = new TaskHostLedger(task.summary), data = ledger.read();
      for (const op of data.operations) if (["queued", "running"].includes(op.state)) {
        Object.assign(op, mapCorrectionReferences(op, replacements));
        if (journal.mr && op.mr_receipt && op.mr_receipt.url === oldDelivery?.mr_url) op.mr_receipt = journal.mr;
      }
      ledger.write(data);
      const priorDescription = journal.before.waiting;
      if (priorDescription?.step === MR_DESCRIPTION_STEP) {
        const prior = task.humanGate.all().find(row => row.waiting_id === priorDescription.waiting_id);
        if (prior?.status === "waiting") task.humanGate.supersede(prior.waiting_id, {
          stateVersion: prior.state_version, notes: "AR 单号已纠正，准确描述由本次纠正提供" });
        task.summary.waiting = undefined;
        if (task.pendingResume?.waiting_id === priorDescription.waiting_id) task.pendingResume = undefined;
      }
      const description = askMrDescription(task.humanGate, task.summary.id, correction.ticket);
      if (description.status === "waiting") task.humanGate.resolve(description.waiting_id, {
        stateVersion: description.state_version, decision: correction.title, decidedBy: correction.actor });
      const parent = task.summary.parent_task_id ? this.tasks.get(task.summary.parent_task_id) : undefined;
      if (parent?.summary.requirement_graph) {
        for (const unit of parent.summary.requirement_graph.repositories) {
          if (unit.task_id === task.summary.id) unit.ticket = correction.ticket;
        }
        this.persist(parent);
      }
      const instruction = `责任人已纠正 AR：${correction.old_ticket} → ${correction.ticket}。当前分支 ${plan?.branch ?? "按新单号生成"}；准确描述：${correction.title}。后续提交与交付使用新单号。代码未变，沿用已完成的编译、UT、检视和授权，不要重做。`;
      recordTaskHostInstruction(task.summary, instruction, task.summary.luban_account);
      task.pendingAssistantHandoff = [task.pendingAssistantHandoff, instruction].filter(Boolean).join("\n");
      this.persist(task);
      journal.projected = true;
      save("单号及验证引用已同步，正在清理旧交付");
    }
    if (oldMr !== undefined && journal.mr && !journal.closed) {
      await closeMergeRequest({ platformUrl: platformUrl!, repo, mr: oldMr, credential });
      journal.closed = true;
      correction.closed_mr_url = oldDelivery?.mr_url;
      save("旧 MR 已关闭");
    }
    if (plan && journal.old_remote && !journal.deleted) {
      const sandbox = this.prepareHostGitSandbox(credential);
      try {
        const remoteUrl = /^(https?|file):\/\//i.test(repo) ? repo : resolve(repo);
        const ref = `refs/heads/${plan.old_branch}`;
        const staging = join(sandbox.dir, "delete.git");
        const initialized = await runGitProcess([...sandbox.args, "init", "--bare", staging], { env: sandbox.env, timeoutMs: 30_000 });
        if (initialized.status !== 0) throw new Error("无法准备旧分支清理");
        const result = await runGitProcess([...sandbox.args, `--git-dir=${staging}`, "push", "--no-verify",
          `--force-with-lease=${ref}:${journal.old_remote}`, remoteUrl, `:${ref}`], { env: sandbox.env, cwd: sandbox.dir, timeoutMs: GIT_TRANSFER_TIMEOUT_MS });
        if (result.status !== 0) {
          const observed = await this.remoteDeliveryHost(task, task.controlEpoch).observe(plan.old_branch);
          if (observed.sha) throw new Error("新交付已保留，但旧分支清理失败（可能有其他人追加推送），请核对后重试");
        }
      } finally { this.cleanupHostGitCredential(sandbox); }
      journal.deleted = true;
      save("旧远端分支已清理");
    }
    correction.state = "completed";
    correction.message = "AR 单号已纠正，已有验证与检视结论保留";
    this.persist(task);
    if (!correction.cleanup_only) this.resumeAfterTicketCorrection(task, journal.before);
  }

  private resumeAfterTicketCorrection(task: TaskState, before: TaskSummary): void {
    task.summary.status = before.status;
    task.summary.detail = before.detail;
    task.summary.control = before.control;
    this.persist(task);
    this.ensureMergeWatch(task);
    if (before.status === "waiting_for_human" && before.waiting?.step === MR_DESCRIPTION_STEP) {
      this.continueAfterMrDescription(task, "AR 单号与描述已纠正，继续交付");
      return;
    }
    if (before.status === "verifying") this.bypass(task, "纠正后恢复监听", this.pollPipeline(task, task.controlEpoch, { immediately: true }));
    else if (["running", "queued", "pausing"].includes(before.status)) {
      task.summary.status = "queued"; task.resume = true;
      this.persist(task); this.queue.push(task.summary.id); this.bypass(undefined, "任务泵", this.pump());
    }
  }

  /** 暂停立即撤销当前会话的执行权并中止会话、释放容器；
   * 正在执行的任务先返回 pausing，后台确认资源释放后进入 paused。 */
  async pause(id: string, actor: string): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (task.summary.delivery?.final_mr) throw new TaskControlError("已关联最终 MR，云端只跟踪合入结果");
    const status = task.summary.status;
    if (status === "coordinating") {
      throw new TaskControlError(
        `任务 ${id} 正在汇总子任务，主任务本身没有可暂停的执行会话`,
      );
    }
    if (status === "paused" || status === "pausing") {
      return { ...task.summary };
    }
    if (["completed", "await_merge", "failed", "canceled"].includes(status)) {
      throw new TaskControlError(`任务 ${id} 当前是 ${status}，不能暂停`);
    }
    task.summary.control = {
      last_action: "pause",
      actor,
      at: new Date().toISOString(),
      paused_from: status,
    };
    if (status === "running") {
      task.controlEpoch += 1;
      this.removePrePushBuildWaiter(task);
      this.removeFromQueue(id);
      task.summary.status = "pausing";
      const prepushRunning = Boolean(
        task.summary.delivery?.prepush?.active_attempt,
      );
      task.summary.detail = prepushRunning
        ? "正在终止 Build-Fix 容器，随后可从本轮验证恢复"
        : "正在停止当前会话，随后暂停";
      this.persist(task);
      // 会话可能长时间不结束，清理也可能等待 Docker 超时；先确认
      // 控制请求，再由后台中止会话和容器，页面轮询最终状态。
      void this.finishPause(task, "running").catch((error) => {
        this.options.log?.(
          `任务 ${task.summary.id} 后台暂停清理异常: ${String(error)}`);
        // cancel/其他控制动作已经换走状态时，旧暂停没有最终解释权。
        if (task.summary.status !== "pausing") return;
        task.summary.status = "failed";
        task.summary.detail = `暂停失败，后台清理未能完成：${String(error)}`;
        this.persist(task);
        this.notifyOutcome(task);
      });
      return { ...task.summary };
    }
    task.controlEpoch += 1;
    task.summary.status = "pausing";
    this.persist(task);
    this.removeFromQueue(id);
    await this.finishPause(task, status);
    return { ...task.summary };
  }

  /** 只允许 paused 恢复。等待人工回到决定卡，验证中回到流水线轮询，
   * 其余状态重建会话并从已有工作区/内核 current 续跑。 */
  resume(id: string, actor: string): TaskSummary {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    if (task.summary.delivery?.final_mr) throw new TaskControlError("已关联最终 MR，云端只跟踪合入结果");
    if (task.summary.status !== "paused") {
      throw new TaskControlError(
        `任务 ${id} 当前是 ${task.summary.status}，只有已暂停任务可以恢复`);
    }
    const assistantSnapshot = readDeveloperAssistant(task.summary.workspace);
    if (task.assistantActive || task.driver || task.container
        || ["acquiring", "working", "returning", "running"]
          .includes(assistantSnapshot.state)
        || assistantSnapshot.handoff?.state === "running") {
      throw new TaskControlError(
        "开发接管会话仍占有主现场，请在右栏输入框的「我来接手」档点“交回给 Agent”");
    }
    const before = {
      summary: structuredClone(task.summary),
      pendingAssistantHandoff: task.pendingAssistantHandoff,
      lastPersistedStatus: task.lastPersistedStatus,
      appliedDeveloperInterventionId: task.appliedDeveloperInterventionId,
      obsoleteDeveloperWaiting: task.obsoleteDeveloperWaiting,
      controlEpoch: task.controlEpoch, resume: task.resume, pendingResume: task.pendingResume,
    };
    let intervention: UserInterventionReconciliation | undefined;
    try {
      intervention = this.prepareDeveloperAssistantReturn(task, actor);
    } catch (error) {
      Object.assign(task, before);
      throw error;
    }
    const persistReturn = (): void => {
      try {
        this.persist(task, Boolean(intervention || task.summary.delivery?.takeover_remote_end));
      } catch (error) {
        Object.assign(task, before);
        throw error;
      }
    };
    const markReturned = (): void =>
      this.markPreparedDeveloperAssistantReturned(task);
    const from = task.summary.control?.paused_from ?? "running";
    task.controlEpoch += 1;
    task.summary.control = {
      last_action: "resume",
      actor,
      at: new Date().toISOString(),
      paused_from: from,
    };
    const remoteEnd = task.summary.delivery?.takeover_remote_end;
    if (remoteEnd) {
      const obsolete = task.summary.waiting;
      if (obsolete) {
        task.summary.waiting = undefined;
        task.obsoleteDeveloperWaiting = { waitingId: obsolete.waiting_id, stateVersion: obsolete.state_version };
      }
      task.summary.status = remoteEnd === "merged" ? "verifying" : "await_merge";
      task.summary.detail = remoteEnd === "merged" ? "MR 已合入，正在核对交回的代码现场" : "MR 已关闭，等待重新打开";
      persistReturn();
      if (obsolete) this.supersedeWaitingForUserIntervention(task, obsolete);
      markReturned();
      this.bypass(task, "核对交回的工作区和 MR", this.settleAfterTakeover(task, remoteEnd));
      return { ...task.summary };
    }
    if (from === "waiting_for_human" && !intervention?.changed
        && this.continueRetiredPushWaiting(task, persistReturn)) {
      markReturned();
      return { ...task.summary };
    }
    const queuedNotes = this.currentAnnotationInputs(task, this.annotations(task).list()
      .filter(item => item.status === "sent" && item.sent_via === "queued_decision" && !item.response));
    if (resumeQueuedAnnotationSubmission({ task, notes: queuedNotes, from, changed: !!intervention?.changed,
      persist: persistReturn, markReturned, run: work => this.bypass(task, "恢复修改意见", work),
      submitDecision: () => this.submitAnnotationReviewDecision(task, queuedNotes, actor),
      deliver: () => this.deliverAgentAnnotations(task, queuedNotes, undefined, false, actor),
      enqueue: async () => { if (!this.queue.includes(id)) { this.queue.push(id); await this.pump(); } },
    })) return { ...task.summary };
    if (from === "waiting_for_human" && task.summary.waiting) {
      if (intervention?.changed) {
        const obsoleteWaiting = { ...task.summary.waiting };
        task.summary.waiting = undefined;
        task.obsoleteDeveloperWaiting = {
          waitingId: obsoleteWaiting.waiting_id,
          stateVersion: obsoleteWaiting.state_version,
        };
        task.summary.status = "queued";
        task.summary.detail = "用户介入已接纳，等待主任务承接当前代码现场";
        task.resume = true;
        task.pendingResume = undefined;
        persistReturn();
        this.supersedeWaitingForUserIntervention(task, obsoleteWaiting);
        markReturned();
        this.queue.push(id);
        this.bypass(undefined, "任务泵", this.pump());
        return { ...task.summary };
      }
      task.summary.status = "waiting_for_human";
      task.summary.detail = "已恢复，等待你的决定";
      persistReturn();
      markReturned();
      return { ...task.summary };
    }
    if (from === "verifying" && task.summary.delivery?.sha
        && !intervention?.changed) {
      task.summary.status = "verifying";
      task.summary.detail = "已恢复流水线状态跟踪";
      persistReturn();
      markReturned();
      this.bypass(task, "流水线轮询",
        this.pollPipeline(task, task.controlEpoch, { immediately: true }));
      return { ...task.summary };
    }
    if (task.summary.delivery?.prepush?.active_attempt && task.cwd) {
      // 暂停杀掉的是一次可重建的构建 attempt，不是编码上下文。恢复时
      // 直接回交付入口，restorePrePushVerification 会清理旧 attempt
      // 并对同一 SHA 重跑；绝不再起一轮普通编码 Agent。
      task.summary.status = "verifying";
      task.summary.detail = "已恢复，等待重新执行 Build-Fix";
      this.markBuildFixResuming(task);
      persistReturn();
      markReturned();
      this.bypass(task, "Build-Fix 恢复",
        this.resumePrePushVerification(task, task.controlEpoch));
      return { ...task.summary };
    }
    task.summary.status = "queued";
    task.summary.detail = intervention?.changed
      ? `用户介入已接纳，内核将从「${intervention.target}」重新读取现场`
      : "已恢复，等待续跑";
    task.resume = from !== "queued";
    persistReturn();
    markReturned();
    this.queue.push(id);
    this.bypass(undefined, "任务泵", this.pump());
    return { ...task.summary };
  }

  private prepareDeveloperAssistantReturn(
    task: TaskState,
    actor: string,
  ): UserInterventionReconciliation | undefined {
    const snapshot = readDeveloperAssistant(task.summary.workspace);
    const handoff = snapshot.handoff;
    if (!handoff) return undefined;
    if (handoff.state === "returned") return undefined;
    if (handoff.state === "running") {
      throw new TaskControlError("开发助手现场仍在收口，请稍后再交还主任务");
    }
    // revision / HEAD / 摘要哈希只帮助诊断，绝不作为恢复门禁。
    // 恢复时主 Agent 沿用宿主给出的最新步骤，核对受影响的文件；
    // 旧助手结论不会被当成批准或证据。
    let reconciled = handoff.state === "blocked"
      ? {
          ...handoff,
          state: "changed" as const,
          message: "旧版现场核对曾失败；已改为交由主任务重新读取，不再阻塞恢复",
        }
      : handoff;
    const pathSummary = summarizeDeveloperAssistantChangedPaths(
      reconciled.changed_paths ?? [],
    );
    if (reconciled.state === "changed" && !reconciled.paths_truncated
        && reconciled.initial.sha === reconciled.current?.sha
        && (reconciled.derived_only || pathSummary.derivedOnly)) {
      reconciled = {
        ...reconciled,
        state: "unchanged" as const,
        message: "本轮只产生了可识别的构建/依赖产物，没有业务代码变化",
      };
    }
    const events = new EventLog(
      join(task.summary.workspace, "events.jsonl"),
    ).replay();
    const tools = developerAssistantTools(events);
    const changed = reconciled.state === "changed";
    let coreReconciliation: UserInterventionReconciliation | undefined;
    if (changed && task.cwd && this.options.host) {
      // MR 已合入时按实际提交核对是否已交付，无需先把已结束的开发步骤退回去。
      if (task.summary.delivery?.takeover_remote_end !== "merged") {
        coreReconciliation = this.reconcileDeveloperAssistantWithCore(
          task, actor, { ...snapshot, handoff: reconciled }, tools,
        );
      }
      if ((coreReconciliation?.changed ?? changed) && task.summary.delivery) {
        task.summary.delivery = deliveryAfterWorkspaceChange(task.summary.delivery);
      }
    }
    const prompt = developerAssistantHandoffPrompt(
      { ...snapshot, handoff: reconciled }, tools,
    );
    if (prompt) {
      task.pendingAssistantHandoff = [task.pendingAssistantHandoff, prompt]
        .filter(Boolean).join("\n\n---\n\n");
    }
    const id = reconciled.id ?? reconciled.started_at;
    task.appliedDeveloperInterventionId = id;
    return coreReconciliation ?? {
      id,
      changed,
      from: reconciled.core?.step ?? "",
      target: reconciled.core?.step ?? "",
    };
  }

  private supersedeWaitingForUserIntervention(
    task: TaskState,
    waiting: Pick<WaitingRecord, "waiting_id" | "state_version">,
  ): void {
    try {
      task.humanGate.supersede(waiting.waiting_id, {
        stateVersion: waiting.state_version,
        notes: "用户主动接管代码现场，旧问题绑定的内容已经失效。",
      });
    } catch (error) {
      // task.json 已先原子落成 queued 且不再引用这张卡；这里失败最多
      // 留下一条不可见审计孤儿，不能让主任务重新卡回旧 waiting。
      this.options.log?.(
        `任务 ${task.summary.id} 关闭旧开发助手待办失败(不阻塞恢复): ${String(error)}`,
      );
    }
  }

  private markPreparedDeveloperAssistantReturned(task: TaskState): void {
    try {
      const snapshot = readDeveloperAssistant(task.summary.workspace);
      if (snapshot.handoff?.state === "running" || (snapshot.handoff?.state === "returned" && snapshot.state === "idle")) return;
      if (!snapshot.handoff && snapshot.state !== "ready") return;
      writeDeveloperAssistant(task.summary.workspace, {
        ...snapshot, state: "idle", error: undefined,
        handoff: snapshot.handoff && snapshot.handoff.state !== "returned"
          ? markDeveloperAssistantReturned(snapshot.handoff) : snapshot.handoff,
      });
    } catch (error) {
      // task.json 与内核已经安全落盘。标记仅用于展示，恢复时会补做。
      this.options.log?.(
        `任务 ${task.summary.id} 开发助手交还标记待恢复补写: ${String(error)}`,
      );
    }
  }

  /** 把用户要求、助手结论、真实工具结果和变更文件交给内核的正式入口。
   * 内核只允许保持/回退步骤并作废旧证据，不会把这些内容判成 PASS。 */
  private reconcileDeveloperAssistantWithCore(
    task: TaskState,
    actor: string,
    snapshot: ReturnType<typeof readDeveloperAssistant>,
    tools: ReturnType<typeof developerAssistantTools>,
  ): UserInterventionReconciliation {
    if (!task.cwd || !this.options.host) {
      throw new TaskControlError("用户介入现场缺少内核工作区，暂不能交还");
    }
    const user = [...snapshot.messages].reverse()
      .find((message) => message.role === "user")?.text ?? "";
    const assistant = [...snapshot.messages].reverse()
      .find((message) => message.role === "assistant")?.text ?? "";
    const changedPaths = summarizeDeveloperAssistantChangedPaths(
      snapshot.handoff?.changed_paths ?? [],
    );
    const interventionId = snapshot.handoff?.id
      ?? snapshot.handoff?.started_at ?? randomUUID();
    const factsPath = join(task.summary.workspace, "user-intervention.json");
    const facts = {
      schema: "mae-flow-user-intervention/1",
      intervention_id: interventionId,
      actor: actor.slice(0, 100),
      request: user.slice(0, 2_000),
      assistant_summary: assistant.slice(0, 4_000),
      changed: true,
      changed_paths: changedPaths.paths,
      changed_paths_total: changedPaths.total,
      paths_truncated: Boolean(
        snapshot.handoff?.paths_truncated || changedPaths.truncated),
      // 只产生构建产物的交回已恢复原状态；此处的变更需要内核重新核对。
      derived_only: false,
      executions: tools.filter((tool) => tool.state !== "running")
        .slice(-8).map((tool) => ({
          name: tool.name.slice(0, 80),
          state: tool.state.slice(0, 24),
          result: (tool.result ?? "").slice(0, 800),
        })),
    };
    writeFileSync(factsPath, JSON.stringify(facts, null, 2), { mode: 0o600 });
    chmodSync(factsPath, 0o600);
    const proof = this.continuousReviewTask(task)
      ? createKernelHostProof({
          cwd: task.cwd,
          workspace: task.summary.workspace,
          taskId: task.summary.id,
          action: "intervention-reconcile",
          payload: facts,
        })
      : undefined;
    const gitView = createSafeGitView(task.cwd);
    try {
      const result = spawnSync(
        this.options.host.python ?? "python3",
        [join(this.options.host.kernelRoot, "scripts", "mae-flow.py"),
         "intervention", "reconcile", "--file", factsPath,
         ...(proof ? ["--host-proof", proof.path] : [])],
        {
          cwd: task.cwd,
          encoding: "utf-8",
          env: gitView.environment(),
          maxBuffer: 2 * 1024 * 1024,
        },
      );
      const line = String(result.stdout ?? "").trim().split("\n").at(-1) ?? "";
      let record: Partial<UserInterventionReconciliation> = {};
      try { record = JSON.parse(line); } catch { /* 下面统一报人话 */ }
      if (result.status !== 0 || typeof record.target !== "string"
          || typeof record.from !== "string") {
        throw new Error(
          String(result.stderr ?? result.stdout ?? "内核没有返回接管位置").trim(),
        );
      }
      return {
        id: interventionId,
        changed: record.changed === true,
        from: record.from,
        target: record.target,
      };
    } catch (error) {
      throw new TaskControlError(
        `内核暂未接纳用户介入现场，可直接重试“交还主任务”：${String(error)}`,
      );
    } finally {
      gitView.cleanup();
      proof?.cleanup();
    }
  }

  /** 取消是不可恢复终态。先换代并落盘，再中止会话/容器；因此即使
   * 清理期间旧请求返回，读侧也会立即看到 canceled，旧回调也无权改写。 */
  async cancel(id: string, actor: string): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    let status = task.summary.status;
    if (status === "coordinating") {
      throw new TaskControlError(
        `任务 ${id} 的子任务仍在推进，请先分别处理未完成的子任务`,
      );
    }
    if (status === "canceled" && !task.driver && !task.container && !hasAuxiliarySessions(task) && !this.deliveryImprovements.isRunning(id)) {
      return { ...task.summary };
    }
    if (status === "completed") {
      throw new TaskControlError(`任务 ${id} 已经结束，不能再停止`);
    }
    // 人点停止与平台刚合入可能竞态。能查到已合入就先按平台事实收口，
    // 不能把一单已经合入的交付反写成“用户取消”。查询不可得时仍允许
    // 用户停止，符合明确控制指令。
    if (task.summary.delivery?.final_mr) {
      const final = task.summary.delivery.final_mr;
      try { await this.refreshFinalMr(task, final); } catch { /* 平台不可用时仍可取消。 */ }
      if (task.summary.delivery.final_mr?.state === "merged") throw new TaskControlError("最终 MR 已合入，不能取消");
      status = task.summary.status;
    } else if (task.summary.delivery?.mr_url
        && ["await_merge", "verifying"].includes(status)) {
      const view = await this.fetchGates(task);
      if (view?.mrState === "merged") {
        await this.settleMergeState(task, "merged", view.sourceSha);
        throw new TaskControlError(`任务 ${id} 的 MR 已合入，任务已经结束`);
      }
      status = task.summary.status;
    }
    task.controlEpoch += 1;
    task.connectingDriverCancel?.();
    this.removeFromQueue(id);
    this.removePrePushBuildWaiter(task);
    task.summary.status = "canceled";
    task.summary.detail = `已由 ${actor} 取消`;
    task.summary.control = {
      last_action: "cancel",
      actor,
      at: new Date().toISOString(),
      paused_from: status === "paused"
        ? task.summary.control?.paused_from : status,
    };
    task.summary.waiting = undefined;
    task.mission = undefined;
    task.pendingAssistantHandoff = undefined;
    task.pendingMainSteers = undefined;
    interruptDeveloperAssistant(
      task.summary.workspace,
      `任务已由 ${actor} 取消，开发助手同时终止`,
    );
    interruptWarmupReceipt(task.summary.baseline_build);
    interruptRequirementReviews(task, this.annotations(task));
    this.persist(task);
    const driver = task.driver;
    const container = task.container;
    const prepushAbort = task.prepushAbort;
    prepushAbort?.abort();
    const cleanup = await Promise.allSettled([
      Promise.all([driver?.abort(), abortAuxiliarySessions(task), this.deliveryImprovements.stopTask(id),
        Promise.allSettled([...(task.inFlightHostToolOps ?? [])])]),
      container?.stop() ?? Promise.resolve(),
    ]);
    if (cleanup[0].status === "fulfilled") {
      if (task.driver === driver) {
        task.driver = undefined;
        driver?.dispose();
      }
    }
    if (cleanup[1].status === "fulfilled" && task.container === container) {
      task.container = undefined;
    }
    if (task.prepushAbort === prepushAbort) task.prepushAbort = undefined;
    const failures = cleanup.flatMap((result, index) =>
      result.status === "rejected"
        ? [`${index === 0 ? "会话中止" : "容器回收"}: ${String(result.reason)}`]
        : []);
    if (failures.length) {
      task.summary.detail = `已由 ${actor} 取消，但执行资源未能确认释放：`
        + failures.join("；")
        + "。同任务禁止重跑；服务重启会按 ownership 再清扫";
      this.persist(task);
      this.options.log?.(`任务 ${id} 取消清理不完整: ${failures.join(" | ")}`);
    }
    // 等它的任务不许无限等(取消是终态):立刻跑一遍泵,把 blocked_by
    // 指向本单的排队任务如实清账,而不是等下一次碰巧有人触发泵。
    this.bypass(undefined, "任务泵", this.pump());
    return { ...task.summary };
  }

  private removeFromQueue(id: string): void {
    this.queue = this.queue.filter((queued) => queued !== id);
  }

  private resumePrePushVerification(task: TaskState, epoch: number): Promise<void> {
    return resumePrePushVerification({
      interrupted: task.prepushActive, cwd: task.cwd,
      current: () => this.current(task, epoch) && !["paused", "pausing"].includes(task.summary.status),
      fail: reason => this.failPendingPrePush(task, reason),
      prepare: (branch, baseline) => this.preparePush(task, branch, baseline, epoch),
      deliver: () => this.tryDeliver(task, epoch),
    });
  }

  private current(task: TaskState, epoch: number): boolean {
    return !this.shuttingDown
      && this.tasks.get(task.summary.id) === task
      && !continuationPending(task.summary)
      && !task.summary.delivery?.final_mr
      && task.controlEpoch === epoch
      && !ticketCorrectionBlocks(task.summary.ticket_correction)
      && task.summary.status !== "canceled";
  }

  private repairBudget(task: TaskState): number {
    return task.summary.repair_rounds
      ?? this.options.settings?.runtime().repair_rounds
      ?? this.options.delivery?.repairRounds
      ?? DEFAULT_REPAIR_ROUNDS;
  }

  /**
   * completed/await_merge/blocked_by 共用的内核终态证明。
   *
   * 多仓分析单是 Cloud 自己的前置会话，本来就没有 mae-flow 状态；纯
   * 会话演练同理。除此之外一律不能拿 task.json.status 自证完成。
   */
  /** 这一单是不是在"外部验证契约"存在之前就已经收口的。
   *
   * 踩过的坑(读代码逮住,第一次重启就会发生):恢复时对每个落盘为
   * completed/await_merge 的任务重做终态对账,而老单的现场里根本没有
   * execution_contract——判据于是按"云端默认三项交流水线"取,老单永远
   * 拿不出流水线逐项 PASS,被一律判成伪终态:状态翻回验证中,接着
   * tryDeliver 真的执行 git push。已合入、远端分支早删掉的老单会被
   * **重新推回去**,任务列表里一堆历史单变"验证中"。
   *
   * 老单是按当时的规矩收的口,不该用后来的尺子重新量。判据取两条
   * 机械事实:现场没有 execution_contract(新单必然有,内核从下单事实
   * 写入),且从来没有过外部验证记录;或者交付账本已经记了合入。 */
  private settledBeforeContract(task: TaskState): boolean {
    const delivery = task.summary.delivery;
    if (delivery?.mr_state === "已合入") return true;
    if (!task.cwd) return false;
    try {
      const statePath = join(task.cwd, ".mae-flow.json");
      if (!existsSync(statePath)) return false;
      const state = JSON.parse(readFileSync(statePath, "utf-8"));
      return !state?.execution_contract
        && !state?.quality?.external_verification;
    } catch {
      // 读不出来就不敢断言"老单",走原有对账(宁可多查一次)。
      return false;
    }
  }

  private continuousReviewTask(task: TaskState): boolean {
    if (!task.cwd) return false;
    if (this.isTsTaskFlow(task)) return true;
    // 只认 Agent 工作区外的宿主 capability。状态文件里的开关可被 Agent
    // 写坏，只能用于展示，绝不能把一张受保护任务降级回旧终态语义。
    return kernelHostCapabilityPresent({
      workspace: task.summary.workspace,
      taskId: task.summary.id,
      cwd: task.cwd,
    });
  }

  private isTsTaskFlow(task: TaskState): boolean {
    return task.summary.flow_engine === "ts";
  }

  private taskAgentEngine(task: TaskState): "icode" | "pi" {
    return restoreTaskAgentEngine(task.summary, task.cwd);
  }

  private checkStageConfirmation(task: TaskState, step: "open" | "story", generation: number) {
    return checkTsStageConfirmation(task.humanGate.all(), step, generation, actor => this.isDevelopmentOwner(task, actor));
  }

  private requirementStageGuidance(task: TaskState, state: NonNullable<ReturnType<typeof readTsFlowState>>): string {
    const step = state.current;
    return renderStageGuidance(state, (step === "open" || step === "story")
      && this.checkStageConfirmation(task, step, state.rework_history?.length ?? 0).ok);
  }

  private activeKernelFeedback(task: TaskState): {
    batchId: string;
    current: string;
    items: Array<{ id: string; summary?: string; source?: string; source_id?: string }>;
  } | undefined {
    if (!task.cwd) return undefined;
    try {
      const state = JSON.parse(readFileSync(
        join(task.cwd, ".mae-flow.json"), "utf-8"));
      const batch = this.activeFlowFeedbackBatch(state);
      if (!batch || !Array.isArray(batch.items)) return undefined;
      if (!this.options.host || !trustedKernelHostFeedback({
        host: { ...this.options.host, flowEngine: task.summary.flow_engine },
        cwd: task.cwd,
        state,
      })) return undefined;
      const deferred = this.feedbackBatchDeferrals(state);
      return {
        batchId: batch.batch_id,
        current: String(state?.current ?? ""),
        items: batch.items.filter((item: any) => !deferred[item.id]).map((item: any) => ({
          id: String(item?.id ?? ""),
          source_id: String(item?.source_id ?? ""),
          ...(item?.summary ? { summary: String(item.summary) } : {}),
          ...(item?.source ? { source: String(item.source) } : {}),
        })).filter((item: { id: string }) => item.id),
      };
    } catch {
      return undefined;
    }
  }

  /** verifiedState 仅复用同一同步调用内已核验反馈事实的快照，不接受仅活动批次的核验代替。 */
  private syncFeedbackStoreFromKernel(task: TaskState, projectionOnly = false, verifiedState?: Record<string, any>): void {
    // Legacy/local-plugin tasks never opted into the Cloud delivery-loop
    // contract.  They have no host receipts or FeedbackStore to rebuild; the
    // shared pipeline path must preserve their original terminal semantics.
    if (!task.cwd || !this.options.host || !this.continuousReviewTask(task)) return;
    if (projectionOnly && (task.summary.status === "canceled"
      || !existsSync(join(task.cwd, ".mae-flow.json")))) return;
    try {
      const state = verifiedState ?? JSON.parse(readFileSync(
        join(task.cwd, ".mae-flow.json"), "utf-8"));
      if (projectionOnly && !kernelFeedbackBatches(state).length) return;
      // 历史手动完成但内核仍在反馈阶段的任务不启动收据核验，避免重启
      // 为无效终态反复等待 Python。真正已有 close 事件的任务仍须核验
      // 反馈事实后补齐索引；不能把合入时遗漏的“处理中”永久封存。
      if (projectionOnly && task.summary.status === "completed"
          && (state.current !== "end" || !state.delivery_loop?.close_events?.length)) return;
      if (!verifiedState && !trustedKernelHostFeedback({
        host: { ...this.options.host, flowEngine: task.summary.flow_engine },
        cwd: task.cwd,
        state,
      })) {
        throw new Error("内核反馈事实缺少 Cloud 宿主权威收据");
      }
      const indexPath = join(
        task.summary.workspace, "feedback", "index.jsonl");
      let store = new FeedbackStore(indexPath);
      let existing: FeedbackRecord[];
      try {
        existing = store.list();
      } catch (error) {
        if (!(error instanceof FeedbackStoreCorruptionError)) throw error;
        const quarantined = `${indexPath}.corrupt-${Date.now()}-${randomUUID()}`;
        renameSync(indexPath, quarantined);
        this.options.log?.(
          `任务 ${task.summary.id} 已隔离损坏反馈索引 ${basename(quarantined)}，`
          + "从内核权威批次重建");
        store = new FeedbackStore(indexPath);
        existing = [];
      }
      projectKernelFeedback(state, store, existing);
      this.reconcileWorkspaceFeedbackAuthority(task, store);
      if (projectionOnly) return;
      const stalled = task.summary.delivery?.stalled;
      if (stalled?.startsWith("持续检视索引损坏或不可写")) {
        delete task.summary.delivery!.stalled;
        delete task.summary.delivery!.stall_class;
        if (task.summary.delivery?.waiting_on === stalled) {
          task.summary.delivery.waiting_on = undefined;
        }
        task.summary.detail = task.summary.status === "await_merge"
          ? "持续检视索引已从内核恢复，继续等待检视与合入"
          : "持续检视索引已从内核恢复，继续自动闭环";
        this.persist(task);
      }
    } catch (error) {
      // 发布、合入、恢复只补展示索引，失败不能倒退已经成立的交付事实。
      if (projectionOnly) { this.options.log?.(`任务 ${task.summary.id} 反馈状态同步未完成：${String(error)}`); return; }
      // 内核根本没答(起不来且重试用尽)不是索引损坏:交给调用方按
      // 基础设施故障挂起重试。原来这里一把抓,一次抖动就被判成"索引
      // 损坏"停摆叫人,而且下面 pipelineVerdict 的对账兜底永远跑不到。
      if (error instanceof KernelUnavailableError) throw error;
      const detail = `持续检视索引损坏或不可写，已停止自动闭环，不能静默隐藏反馈：${
        String(error).slice(0, 800)}`;
      this.options.log?.(`任务 ${task.summary.id} ${detail}`);
      this.markVerificationStalled(task, detail, "infrastructure");
    }
  }

  /** Cloud 只在来源方的权威事件发生时关闭人工反馈。append-only 索引
   * 已关闭后永不降级；重复回调只读不写，因此网络重放也是幂等的。 */
  private resolveFeedbackRecords(
    task: TaskState,
    matches: (record: FeedbackRecord) => boolean,
    status: FeedbackRecord["status"],
    resolution: string | ((record: FeedbackRecord) => string),
  ): void {
    const store = new FeedbackStore(
      join(task.summary.workspace, "feedback", "index.jsonl"));
    for (const record of store.list()) {
      if (record.status !== "closed" && matches(record)) {
        store.resolve(record.id, status,
          typeof resolution === "function" ? resolution(record) : resolution);
      }
    }
  }

  /** 工作台批注账对 FeedbackStore 的单向权威校正。内核只能证明 Agent
   * 是否处理过，不能代替任务责任人逐条处置；所以 fixed/not_fixed 只到
   * awaiting_verification，只有批注的 verified/dropped 能最终 closed。
   * 这也修复“重启后从内核重建索引，又把已撤回意见复活”的窗口。 */
  private reconcileWorkspaceFeedbackAuthority(
    task: TaskState,
    existingStore?: FeedbackStore,
  ): void {
    const annotations = new Map(this.annotations(task).list()
      .map((item) => [item.id, item]));
    const store = existingStore ?? new FeedbackStore(
      join(task.summary.workspace, "feedback", "index.jsonl"));
    const records = store.list("observed");
    const latest = new Map<string, number>();
    const seen = new Set<string>();
    for (const row of records) {
      if (row.source !== "mr_discussion") continue;
      const version = JSON.stringify([row.source_id, row.source_revision]);
      if (seen.has(version)) continue;
      seen.add(version);
      latest.set(row.source_id, row.source_revision);
    }
    const mrNotes = distinctReviewNotes([...annotations.values()].filter(note => note.external_review || note.anchor.startsWith("MR 讨论 #")));
    for (const record of records) {
      if (record.source === "mr_discussion") {
        if (endedMrFeedback(record)) continue;
        if (latest.get(record.source_id) !== record.source_revision) {
          store.resolve(record.id, "superseded", "同一 MR 讨论已有新版本");
          continue;
        }
        const note = mrFeedbackNote(record, mrNotes, task.summary.delivery?.mr_url);
        const resolution = resolvedWorkspaceFeedback(record, note);
        if (resolution) store.resolve(record.id, "closed", resolution.summary);
        continue;
      }
      if (record.source !== "workspace" || record.status === "closed") continue;
      const annotation = annotations.get(record.source_id);
      if (!annotation) continue; // 找不到权威原件时 fail-closed，不猜已处理。
      const revision = annotation.rework ?? 0;
      if (annotation.status === "verified" || annotation.status === "dropped"
          || revision > record.source_revision
          || (annotation.status === "draft"
            && revision === record.source_revision)) {
        const reason = annotation.status === "verified"
          ? annotation.resolution ? `责任人逐条处置：${annotation.resolution.outcome}；${annotation.resolution.reason}` : "历史批注作者已确认通过"
          : annotation.status === "dropped"
            ? "批注作者已撤回"
            : annotation.status === "draft"
              ? "批注已修改，等待重新提交"
              : "批注已进入新一轮返工";
        store.resolve(record.id, "closed", reason);
        continue;
      }
      if (record.status === "deferred" || revision !== record.source_revision
          || annotation.status !== "sent"
          || annotation.response?.revision !== revision) continue;
      const status = annotation.response.outcome === "needs_clarification"
        ? "needs_human" as const : "awaiting_verification" as const;
      if (record.status !== status) {
        store.resolve(record.id, status,
          annotation.response.outcome === "needs_clarification"
            ? `Agent 需要提出人补充说明：${annotation.response.summary}`
            : "Agent 已处理，等待任务责任人逐条处置");
      }
    }
  }

  /** 权威 PASS 可能在关闭上一批时原子提升了排队反馈。Cloud 必须马上
   * 把同一个 writer 接到新批次；否则内核已在 feedback_triage，而
   * Cloud 只会继续轮询同一张绿灯，形成没有 owner 的活锁。 */
  private dispatchPromotedFeedback(task: TaskState): boolean {
    if (task.summary.status !== "verifying" || verificationIsObservationOnly(task)) return false;
    const active = this.activeKernelFeedback(task);
    if (active?.current !== "feedback_triage") return false;
    const items = active.items.filter(item => !historicalPipelineFeedback(task.summary, item));
    if (!items.length) return false;
    const store = new FeedbackStore(
      join(task.summary.workspace, "feedback", "index.jsonl"));
    const records = new Map(store.list().map((item) => [item.id, item]));
    for (const item of items) {
      if (records.get(item.id)?.status === "open") {
        store.resolve(item.id, "repairing", "前一批已核验，开始处理本批");
      }
    }
    const summaries = items.slice(0, 8)
      .map((item) => `- ${item.summary || item.id}`);
    this.enqueueRepair(task, [
      `持续检视还有 ${items.length} 条已登记反馈需要接续处理。`,
      ...summaries,
      "沿用当前现场和本批步骤指引逐条处理；尚未收到本批指引时再查 current。",
      "每条都要给出处理结果；确实存在多种理解时明确停下说明歧义。",
    ].join("\n"), `上一批已核验，继续处理 ${items.length} 条反馈`);
    return true;
  }

  private deliveryReadyAttestation(
    task: TaskState,
  ): KernelCompletionAttestation | undefined {
    if (!this.options.host || this.isRequirementAnalysis(task)) return undefined;
    return (this.isTsTaskFlow(task) || this.continuousReviewTask(task))
      ? inspectKernelDeliveryReady(task.cwd, this.options.host.kernelRoot, true,
          { workspace: task.summary.workspace, taskId: task.summary.id, flowEngine: task.summary.flow_engine,
          expectedMr: task.summary.delivery?.final_mr ?? { url: task.summary.delivery?.mr_url, id: task.summary.delivery?.mr_id }, python: this.options.host.python })
      : inspectKernelTaskCompletion(task.cwd, this.options.host.kernelRoot, true, { flowEngine: task.summary.flow_engine });
  }

  /** 新版本已经推到 MR，回合结束或服务重启时直接续查这个版本。 */
  private waitForPublishedPipeline(task: TaskState, ready: KernelCompletionAttestation | undefined): boolean {
    const delivery = task.summary.delivery;
    if (!ready || ready.complete || (ready.kind !== "delivery_watch" && ready.kind !== "external_verify") || !ready.external_required
        || !validPushReceipt(delivery?.git_push) || ready.head !== delivery.git_push.sha
        || !this.hasDeliveryMr(task) || !this.effectivePlatformUrl()
        || !(this.continuousReviewTask(task) || this.isTsTaskFlow(task))
        || task.pendingOwnerMessages?.length
        || delivery.stalled || delivery.mr_state === CLOSED_MR_WRITE.mr_state
        || task.pendingMainSteers?.length || task.mission || task.driver || task.assistantActive) return false;
    task.summary.status = "verifying";
    task.summary.detail = `已推送 ${ready.head.slice(0, 12)}，正在查询该提交的流水线结果`;
    if (delivery.sha !== ready.head) projectPushReceipt(task.summary, delivery.git_push);
    task.summary.delivery!.mr_state = "验证中";
    return true;
  }

  private latestKernelCloseEvent(task: TaskState): Record<string, any> | undefined {
    if (!task.cwd) return undefined;
    try {
      const state = JSON.parse(readFileSync(
        join(task.cwd, ".mae-flow.json"), "utf-8"));
      const events = state?.delivery_loop?.close_events;
      return Array.isArray(events) && events.length
        ? events[events.length - 1] as Record<string, any> : undefined;
    } catch { return undefined; }
  }

  private taskCompletionAttestation(
    task: TaskState,
  ): KernelCompletionAttestation | undefined {
    if (!this.options.host || this.isRequirementAnalysis(task)) return undefined;
    if (task.summary.delivery?.final_mr?.state === "merged" && !this.continuousReviewTask(task)) return undefined;
    return inspectKernelTaskCompletion(
      task.cwd,
      this.options.host.kernelRoot,
      true,
      this.continuousReviewTask(task)
        ? { workspace: task.summary.workspace, taskId: task.summary.id, flowEngine: task.summary.flow_engine,
          expectedMr: task.summary.delivery?.final_mr ?? { url: task.summary.delivery?.mr_url, id: task.summary.delivery?.mr_id }, python: this.options.host.python }
        : { flowEngine: task.summary.flow_engine },
    );
  }

  private dependencyCompleted(task: TaskState | undefined): boolean {
    if (!task || task.summary.status !== "completed") return false;
    return this.taskCompletionAttestation(task)?.complete ?? true;
  }

  /** 终止/失败分支也必须串行确认容器删除。失败时保留 task.container，
   * retry 会据此拒绝覆盖句柄，cancel/shutdown 仍可重试回收。 */
  private async stopTaskContainer(
    task: TaskState,
    context: string,
  ): Promise<string | undefined> {
    const container = task.container;
    if (!container) return undefined;
    try {
      await container.stop();
      if (task.container === container) task.container = undefined;
      return undefined;
    } catch (error) {
      const detail = `${context}容器未能确认释放: ${String(error)}`;
      this.options.log?.(`任务 ${task.summary.id} ${detail}`);
      return detail;
    }
  }

  private async finishPause(
    task: TaskState,
    from: TaskStatus,
  ): Promise<void> {
    const epoch = task.controlEpoch;
    task.connectingDriverCancel?.();
    const driver = task.driver;
    const container = task.container;
    const prepushAbort = task.prepushAbort;
    const undelivered = (driver as CloudSession | undefined)
      ?.takeUndeliveredSteers?.() ?? [];
    if (undelivered.length) {
      task.pendingMainSteers = [...new Set([
        ...(task.pendingMainSteers ?? []), ...undelivered,
      ])];
      this.options.log?.(
        `任务 ${task.summary.id} 暂停前保全 ${undelivered.length} 条未送达补充`);
    }
    prepushAbort?.abort();
    const cleanup = await Promise.allSettled([
      Promise.all([driver?.abort(), abortAuxiliarySessions(task),
        // 命令可以因暂停而失败；等它们退出后，工作区才能交给下一位使用者。
        Promise.allSettled([task.pipelineEvidenceWrite, task.transportActive, task.hostActionActive,
          task.deliveryActive, task.prepushActive, task.branchWriteActive, task.kernelBootstrap, ...(task.inFlightHostToolOps ?? [])])]),
      container?.stop() ?? Promise.resolve(),
    ]);
    if (cleanup[0].status === "fulfilled") {
      if (task.driver === driver) {
        task.driver = undefined;
        driver?.dispose();
      }
    }
    if (cleanup[1].status === "fulfilled" && task.container === container) {
      task.container = undefined;
    }
    if (task.prepushAbort === prepushAbort) task.prepushAbort = undefined;
    // pause 等待资源清理期间可能又收到 cancel。后者换了 epoch 并拥有
    // 最终状态解释权；旧 pause 绝不能把 canceled 覆盖回 paused。
    if (task.controlEpoch !== epoch || task.summary.status === "canceled") return;
    const failures = cleanup.flatMap((result, index) =>
      result.status === "rejected"
        ? [`${index === 0 ? "会话中止" : "容器回收"}: ${String(result.reason)}`]
        : []);
    if (failures.length) {
      task.summary.status = "failed";
      task.summary.detail = "暂停失败，执行资源未能确认释放："
        + failures.join("；")
        + "。同任务禁止重跑；可取消后重试清理或重启服务";
      this.persist(task);
      this.notifyOutcome(task);
      this.options.log?.(`任务 ${task.summary.id} 暂停清理失败: `
        + failures.join(" | "));
      return;
    }
    task.summary.status = "paused";
    interruptWarmupReceipt(task.summary.baseline_build);
    interruptRequirementReviews(task, this.annotations(task));
    task.summary.detail = from === "waiting_for_human"
      ? "已暂停，恢复后继续等待决定"
      : from === "verifying"
        ? "已暂停状态跟踪，外部流水线不会被中止"
        : "已安全暂停，可从当前进度恢复";
    task.summary.control = {
      ...(task.summary.control ?? {
        last_action: "pause",
        actor: "系统",
        at: new Date().toISOString(),
      }),
      last_action: "pause",
      paused_from: from,
    };
    this.persist(task);
    this.activatePendingDeveloperAssistant(task);
  }

  private dependencyHost(projectionOnly = false) {
    // 列表/排队展示不能启动 Python 收据核验；真正出队继续走原有权威裁决。
    const checked = new Map<TaskState, boolean>();
    return { tasks: this.tasks,
      completed: (task: TaskState | undefined) => {
        if (!task || task.summary.status !== "completed") return false;
        if (projectionOnly) return true;
        if (!checked.has(task)) checked.set(task, this.dependencyCompleted(task));
        return checked.get(task)!;
      },
      persist: (task: TaskState, strict = true) => this.persist(task, strict, false),
      wake: (task: TaskState) => {
        if (task.summary.status === "queued" && !this.queue.includes(task.summary.id)) this.queue.push(task.summary.id);
        this.bypass(undefined, "提前开始任务", this.pump());
      },
    };
  }

  previewEarlyStart(id: string, actor: string, input: EarlyStartInput = {}) {
    // 预览会被任务列表批量请求，只读取已持久化的完成投影；不能为每个
    // 祖先任务同步启动 Python 内核验签。用户真正确认时 startTaskEarly
    // 仍使用权威 dependencyHost() 重新核验，投影过期也会由 revision 拒绝。
    return previewEarlyStart(this.dependencyHost(true), id, actor, input);
  }

  startTaskEarly(id: string, actor: string, input: EarlyStartInput): TaskSummary {
    applyEarlyStart(this.dependencyHost(), id, actor, input);
    return this.get(id)!;
  }

  private async pump(): Promise<void> {
    if (this.shuttingDown) return;
    // 问题流专用部署:需求任务一律不拉起。恢复的单子留在队列里
    // (状态如实显示排队中),用完整部署重启同一数据目录即自动续跑。
    if (this.options.requirementDisabled) return;
    const max = this.options.settings?.runtime().max_concurrent
      ?? this.options.maxConcurrent ?? 2;
    refreshDependencyQueue(this.dependencyHost(), this.queue);
    while (this.runningCount < max && this.queue.length) {
      const scheduling = this.dependencyHost(); // 不跨 await 沿用上一轮收据裁决。
      const conflictFor = createTicketConflictLookup(scheduling, this.queue);
      const readyIndex = this.queue.findIndex((queued) => {
        const candidate = this.tasks.get(queued);
        if (!candidate) return true;
        if (candidate.hostActionActive) return false;
        return !conflictFor(candidate)
          && (candidate.summary.blocked_by ?? []).every((dependency) =>
            scheduling.completed(this.tasks.get(dependency)));
      });
      if (readyIndex < 0) {
        break;
      }
      const [id] = this.queue.splice(readyIndex, 1);
      const task = this.tasks.get(id);
      // 控制动作可能已经把重复/陈旧队列项暂停或取消。
      if (!task || task.summary.status !== "queued" || task.summary.delivery?.final_mr) continue;
      this.runningCount += 1;
      const wasManualRetry = task.summary.detail?.includes("人工重跑") === true;
      task.summary.status = "running";
      task.summary.detail = wasManualRetry
        ? "人工重跑已开始，Agent 正在继续处理"
        : task.resume
          ? "Agent 已恢复并继续处理"
          : "Agent 正在处理";
      this.persist(task);
      const epoch = task.controlEpoch;
      this.bypass(task, "任务启动", continueRetainedSession(task, epoch, {
        launch: () => this.launch(task, epoch), persist: () => this.persist(task),
        settle: turn => this.settle(task, turn, epoch),
      }).finally(() => {
        this.runningCount -= 1;
        this.bypass(undefined, "任务泵", this.pump());
      }));
    }
  }

  private finishHostPushDecision(task: TaskState, waiting: WaitingRecord): void {
    const ledger = new TaskHostLedger(task.summary);
    const operation = this.legacyHostPushOperation(ledger, waiting);
    if (!operation || operation.input.action !== "push") throw new TaskControlError("未找到待确认的推送");
    if (operation.state === "succeeded") return;
    const review = this.legacyPushReviewText(task, waiting);
    if (this.legacyPushDeferred(task, waiting, review)) {
      this.pauseLegacyPush(task, waiting);
      return;
    }
    if (operation.state === "failed") return;
    // 按明确选项裁决；备注可能是审批渠道信息，不能将其当作“先调整”。
    const selections = [...Object.values(waiting.answers ?? {}), waiting.decision];
    const accepted = selections.includes("确认推送") && !selections.includes("先调整");
    task.summary.waiting = undefined;
    if (accepted) {
      this.releasePushDecisionAnnotations(task);
      operation.push_confirmed = true;
      ledger.update(operation);
      task.summary.status = "running";
      task.summary.detail = "已确认，正在推送";
      this.persist(task);
      this.bypass(task, "确认后推送", this.finishHostAction(task));
    } else {
      operation.state = "failed";
      operation.result = "用户要求调整本次推送";
      ledger.update(operation);
      this.enqueueRepair(task, `${LEGACY_HOST_PUSH_REPAIR}\n${review}`, "按用户要求调整推送");
    }
  }

  private taskHostRuntime(task: TaskState, epoch = task.controlEpoch): TaskHostRuntime {
    let actionEpoch = epoch;
    const tsFlow = this.isTsTaskFlow(task);
    const assertActive = () => {
      if (["paused", "pausing"].includes(task.summary.status)) {
        throw new TaskControlError(task.summary.status === "pausing"
          ? "任务正在暂停，当前会话已停止执行宿主操作"
          : "任务已暂停，请恢复任务后继续执行宿主操作");
      }
      if (!this.current(task, actionEpoch) || task.summary.status === "completed") {
        throw new TaskControlError("任务执行权已变化或任务已结束；旧会话不能继续执行宿主操作");
      }
    };
    const requireIdleWorkspace = () => {
      assertActive();
      if (task.driver || task.containerReopen || task.mergeContainerStop
          || task.container?.hasActiveProcesses || hasAuxiliarySessions(task)) {
        throw new TaskControlError("工作区还有正在执行的操作，结束后再试");
      }
    };
    return {
      summary: task.summary, cwd: task.cwd, dataDir: this.options.dataDir, analysisOnly: this.isRequirementAnalysis(task), tsFlow,
      kernel: this.options.host && { ...this.options.host, flowEngine: task.summary.flow_engine }, platformUrl: this.effectivePlatformUrl(),
      credential: this.options.gitCredential?.(task.summary.luban_account),
      primaryRepository: task.summary.repo_url ?? this.effectiveDefaultRepo(),
      mrParticipants: repo => this.taskMrParticipants(task, repo),
      assertActive,
      annotations: () => this.annotations(task).list(),
      reviewWork: {
        takeReview: async (id, revision) => {
          const eligible = agentReviewAnnotations(this.annotations(task).list()).filter(item => !item.resolution && !item.response);
          const item = eligible.find(row => row.id === id && (row.rework ?? 0) === revision);
          if (!item) throw new TaskControlError("这条意见当前版本没有交给本会话处理，请核对编号和版本");
          await this.reviewRoundArchive(task).begin([item], eligible);
        },
        takeMessage: id => this.reviewRoundArchive(task).takeInstruction(id),
        resume: () => this.reviewRoundArchive(task).resumeWork(),
      },
      decisions: () => task.humanGate.all(),
      related: () => this.list().filter(item => relatedHostTask(task.summary, item))
        .map(item => ({ id: item.id, title: item.title, status: item.status, detail: item.detail })),
      gates: () => this.fetchGates(task),
      pipelineArtifacts: async signal => {
        signal?.throwIfAborted();
        const source = this.pipelineMaterialSource(task);
        const delivery = task.summary.delivery;
        if (!source.sha || (delivery?.sha && delivery.sha !== source.sha)) throw new TaskControlError("正在切换已推送版本，请稍后查询材料");
        const directory = resolve(task.summary.workspace, "pipeline");
        const refreshUnnumberedRun = !source.run_id && !delivery?.evidence_gap && !task.pipelineArtifactRead;
        const generation = scopePipelineArtifacts(directory, source.sha, refreshUnnumberedRun, source);
        // 人工重跑已受理、平台仍展示旧运行时，不把旧日志挂到新运行下面。
        if (!source.run_id && previousPublicationRunId(task.summary)) {
          return { ...source, directory, files: [], message: "平台尚未确认新流水线的编号" };
        }
        const read = this.mirrorPipelineArtifacts(task, 120_000, undefined, generation);
        const files = await withRemoteReadTimeout(() => read, 120_000, signal);
        assertActive();
        if (!this.isCurrentPipelineMaterial(task, source) || !currentPipelineArtifactScope(directory, generation)) {
          throw new TaskControlError("流水线或已推送版本已变化，请重新查询当前材料");
        }
        return { ...source, directory, files: files.slice(0, 60), total: files.length,
          ...(!files.length ? { message: "平台暂未返回可确认属于本次流水线的材料" }
            : files.length > 60 ? { message: "可在目录中列出其余文件，再按需读取" } : {}) };
      },
      reviews: () => this.fetchDiscussions(task),
      activeFeedback: () => this.activeFeedbackResult(task),
      diagnostics: () => collectAgentDiagnostics({ workspace: task.summary.workspace, cwd: task.cwd,
        task: { id: task.summary.id, status: task.summary.status, detail: task.summary.detail },
        execution: { verification: Boolean(task.prepushActive), assistant: Boolean(task.assistantActive), prepush: task.summary.delivery?.prepush },
        container: task.container?.metadata }),
      document: async (id, artifact) => {
        const related = this.tasks.get(id);
        if (!related || !relatedHostTask(task.summary, related.summary)) throw new TaskControlError("只能读取当前任务及关联模块的设计材料");
        return this.readAgentDocument(related, artifact);
      },
      diagramDocument: artifact => this.readAgentDocument(task, artifact),
      reply: async (id, revision, outcome, summary, evidence) => {
        const store = this.annotations(task);
        const active = tsFlow ? this.activeFeedbackResult(task) : undefined;
        const mrUrl = task.summary.delivery?.mr_url;
        const target = tsFlow ? resolveTsFeedbackReply(id, revision, store.list(), active, mrUrl) : undefined;
        const project = () => {
          if (target) {
            projectTsFeedbackReply({ ...target, active, task: task.summary, mrUrl, outcome, summary, evidence });
            if (target.discussionId) this.writeTaskState(task, true);
          }
        };
        const item = target ? target.annotation : agentReviewAnnotations(store.list()).find(row => row.id === id);
        if (!item) {
          if (!target) throw new TaskControlError("这条意见当前未交给本会话处理");
          project();
          return;
        }
        id = item.id;
        const nativeTurn = task.driver instanceof ICodeCloudSession && tsFlow
          ? (task.driver as unknown as ICodeCloudSession).currentNativeTurnRef : undefined;
        const effectiveRevision = target?.revision ?? revision ?? (item.rework ?? 0);
        const parsed = parseWorkspaceReviewReceipts([{ annotation_id: id, revision: effectiveRevision, outcome, summary, evidence }], [item]);
        if (parsed.errors.length) throw new TaskControlError(parsed.errors.join("；"));
        const receipt = parsed.receipts[0];
        if (!receipt) throw new TaskControlError("未能登记指定意见");
        if (answeredClarificationReceipt(item, receipt)) throw new TaskControlError("这条追问已经答复，请按已有答复继续处理");
        if (fixedDocumentReceipt(item, receipt)) {
          await this.verifyReviewDiagrams(task, [item], [receipt]);
          assertActive();
          const latest = agentReviewAnnotations(store.list()).find(row => row.id === id);
          if (!latest || (latest.rework ?? 0) !== effectiveRevision) throw new TaskControlError("意见版本已变化，请核对当前意见");
        }
        // 防止旧文件中同一条的内容在下一次读取时覆盖工具答复。
        this.pruneReviewReceipts(task, [id]);
        store.respond(id, { ...receipt, evidence: receipt.evidence ?? [], ...(nativeTurn ? { fixing_native_turn: nativeTurn } : {}) });
        project();
        this.reconcileWorkspaceFeedbackAuthority(task);
      },
      release: async (action) => {
        // 普通操作沿用当前执行代次；暂停、取消、明确重启才撤销会话执行权。
        if (!this.current(task, actionEpoch)) throw new TaskControlError("执行权已交接");
        if (task.prepushActive || task.assistantActive) throw new TaskControlError("验证或接手会话仍占用现场，暂不能执行宿主操作");
        const replaceSession = action === "restart_session" || actionEpoch !== epoch;
        handoffSession(task, replaceSession);
        actionEpoch = task.controlEpoch;
        if (replaceSession) {
          const failure = await this.stopTaskContainer(task, "宿主操作交接");
          if (failure) throw new TaskControlError(failure);
        }
      },
      persist: () => this.persist(task, true),
      deliverMainMr: tsFlow && this.atHostDeliveryWait(task)
        ? async () => { await (task.deliveryActive || this.tryDeliver(task, actionEpoch)); } : undefined,
      createMainMr: tsFlow ? input => { requireIdleWorkspace(); return this.createDeliveryMr(task, input); } : undefined,
      mrTitle: (operation) => {
        const state = JSON.parse(readFileSync(join(task.cwd!, ".mae-flow.json"), "utf8"));
        const ticket = String(task.summary.ticket ?? state.config?.["单号"] ?? operation.branch).trim();
        const title = savedMrDescription(task.humanGate, task.summary.id, ticket);
        if (title) return title;
        task.summary.waiting = askMrDescription(task.humanGate, task.summary.id, ticket);
        task.summary.status = "waiting_for_human";
        task.summary.detail = "创建 MR 前，请填写 AR 单对应的准确描述";
        this.persist(task); this.notifyWaiting(task);
        return undefined;
      },
      fail: message => { task.controlEpoch += 1; actionEpoch = task.controlEpoch; task.summary.status = "failed"; task.summary.detail = message; this.persist(task); this.notifyOutcome(task); },
      stopVerification: async () => {
        if (task.prepushActive) { task.controlEpoch += 1; actionEpoch = task.controlEpoch; await this.stopPrePush(task.summary.id, task.summary.luban_account, false); }
      },
      recordPublishedPush: receipt => this.recordPublishedPush(task, receipt),
      resume: (message, target, operation) => {
        if (task.summary.delivery?.final_mr) return;
        task.mission = goalAfterHostOperation(task.mission, target, operation);
        task.pendingMainSteers = [...(task.pendingMainSteers ?? []), message];
        this.queueMainSession(task, "宿主操作已返回，继续当前目标");
      },
      allowPush: () => this.existingMergeRequestAllowsDelivery(task, actionEpoch),
      preparePush: operation => prepareHostPush({ cwd: task.cwd, summary: task.summary,
        assertActive },
        operation, branch => {
          requireIdleWorkspace();
          return this.absorbForeignRemoteCommits(task, branch, false, actionEpoch);
        }, async () => {
          await this.syncTargetBeforePush(task, operation.target_branch!, actionEpoch);
          await this.checkCodecheckBeforePush(task, actionEpoch, operation.target_branch);
          assertActive();
          if (await this.reconcileDeliveryPlatformBoundary(task) === "blocked") {
            throw new TaskControlError(task.summary.detail ?? "无法清理平台本地目录");
          }
        }),
      push: async (branch, sha, auxiliary) => {
        requireIdleWorkspace();
        const cwd = auxiliary ? taskRepositoryPath(task.cwd!, auxiliary.url, "auxiliary") : task.cwd!;
        await assertNoCodecheckCommits(cwd, auxiliary?.base_sha ?? await frozenTaskBaseline(cwd));
        assertActive();
        return this.pushFromHost(task, branch, sha, auxiliary);
      },
      verify: async () => {
        if (!this.options.prepush?.enabled) throw new TaskControlError("未配置宿主验证；可在任务容器内直接运行编译和 UT");
        requireIdleWorkspace();
        const state = JSON.parse(readFileSync(join(task.cwd!, ".mae-flow.json"), "utf8"));
        return { ready: await this.preparePush(task, state.config?.["分支名"], state.config?.["基线分支"], actionEpoch, false), prepush: task.summary.delivery?.prepush };
      },
      watch: createdMr => {
        this.ensureMergeWatch(task, createdMr);
        if (tsFlow && !this.atHostDeliveryWait(task) && task.summary.delivery?.git_push) {
          task.summary.delivery.pipeline_background = true;
          this.persist(task);
          this.bypass(task, "提前建 MR 后观察流水线", this.pollPipeline(task, actionEpoch, { background: true, immediately: true }));
        }
      },
      watchPush: () => {
        if (!this.effectivePlatformUrl()) return;
        if (this.needsDeliveryBeforePipeline(task)) {
          task.summary.status = "verifying";
          task.summary.detail = "代码已推送，正在接续创建 MR";
          this.persist(task);
          this.markPublishedRequirementHandoff(task, actionEpoch, task.summary.delivery?.sha);
          setImmediate(() => this.bypass(task, "推送后创建 MR",
            this.tryDeliver(task, actionEpoch)));
          return true;
        }
        task.summary.delivery = { ...task.summary.delivery, pipeline: task.summary.delivery?.pipeline ?? "待查询", pipeline_background: true };
        this.persist(task); this.ensureMergeWatch(task);
        this.bypass(task, "提前推送验证监听", this.pollPipeline(task, actionEpoch, { background: true }));
      },
      acceptPipeline: (sha, run, mode = "tool") => this.acceptPipelineRun(task, sha, run, actionEpoch, mode),
      syncFeedback: () => this.syncFeedbackStoreFromKernel(task),
      deferAnnotation: (id, revision, actor, reason) => { this.verifyAnnotation(task.summary.id, id, actor, false, { revision, outcome: "deferred", reason }); },
      syncBranch: async (branch, target) => {
        assertActive();
        const cwd = task.cwd!;
        const currentBranch = String(runSafeWorktreeGit(cwd, ["branch", "--show-current"]).stdout).trim();
        if (currentBranch !== branch || branch === target) throw new TaskControlError("当前分支与任务绑定不符");
        const unresolved = String(runSafeWorktreeGit(cwd, ["diff", "--name-only", "--diff-filter=U"],
          { configs: [["diff.autoRefreshIndex", "false"]] }).stdout).trim();
        if (unresolved) return `以下文件仍有合并冲突：\n${unresolved}\n请保留双方必要改动，解决后 git add、git commit。业务取舍不明确时询问责任人。`;
        const staged = runSafeWorktreeGit(cwd, ["diff", "--cached", "--quiet"]);
        if (staged.status !== 0) throw new TaskControlError("请先核对暂存区并提交或取消暂存，再同步分支");
        requireIdleWorkspace();
        let result = "";
        for (const ref of [branch, target]) {
          let prepared = false;
          const sha = String(runSafeWorktreeGit(cwd, ["rev-parse", "HEAD"]).stdout).trim();
          await this.dispatchConflictRepair(task, sha, undefined, actionEpoch, {
            target: ref, allowMissing: ref === branch,
            ready: (message) => { prepared = true; result = message; },
          });
          if (!prepared) throw new TaskControlError(task.summary.detail || "分支同步未完成");
          if (String(runSafeWorktreeGit(cwd, ["ls-files", "--unmerged"]).stdout).trim()) return result;
        }
        return `${result}\n已同步远端任务分支与目标分支。继续原目标，按同步影响选择编译与 UT；需要发布时请求 push 更新原 MR。新提交的流水线结果按实际运行记录核对。`;
      },
      pullRepository: async (url, mode, signal) => {
        if (!task.cwd) throw new TaskControlError("任务没有代码工作区");
        const identity = this.options.gitCredential?.(task.summary.luban_account);
        return prepareTaskRepository({
          url, mode, signal, assertActive, cwd: task.cwd, summary: task.summary,
          main: task.summary.repo_url ?? this.effectiveDefaultRepo(),
          sandbox: new HostGitSandbox(this.options.dataDir, this.options.log), identity,
          clone: sandbox => this.cloneRepo(sandbox.dir, sandbox, mode === "auxiliary" ? identity : undefined,
            url, undefined, "checkout", true, false, { signal }),
          repairOwnership: target => repairContainerCloneOwnership({ workspace: task.cwd!, dir: target, user: this.options.isolation?.user }),
          persist: () => this.persist(task, true),
        });
      },
      collaborate: text => this.publishCrossRepositoryUpdate(task.summary.id, task.summary.luban_account ?? "本地用户", text),
    };
  }

  private async prepareAnalysisCheckouts(task: TaskState, epoch: number, root: string,
    repositories: string[], offset = 0, commit?: () => void): Promise<boolean> {
    const identity = this.options.gitCredential?.(task.summary.luban_account);
    const sandbox = identity ? this.prepareHostGitSandbox(identity) : undefined;
    try {
      const options = { root, agentDir: join(task.summary.workspace, "pi-agent"), log: this.options.log,
        entries: repositories.map((url, index) => ({ url, name: analysisRepositoryName(url, offset + index) })),
        active: () => this.current(task, epoch),
        clone: (staging: string, entry: { url: string; name: string }) =>
          this.cloneRepo(staging, sandbox, identity, entry.url, task.summary.baseline, entry.name, true),
      };
      if (!commit) return await prepareAnalysisRepositories(options, task.summary.ticket ?? task.summary.id);
      await appendAnalysisRepositories(options, commit);
      return true;
    } finally { this.cleanupHostGitCredential(sandbox); }
  }

  private async applyAnalysisRepositoryDecision(task: TaskState, waiting: WaitingRecord): Promise<void> {
    const epoch = task.controlEpoch;
    const current = task.summary.repositories ?? [];
    const additions = pendingAnalysisRepositories(current, analysisRepositoryDecision(waiting));
    if (additions.length) {
      if (this.options.host?.repoPinned) throw new TaskControlError("本部署使用固定代码仓");
      if (!this.isRequirementAnalysis(task) || !task.cwd || task.summary.requirement_graph?.stage === "confirmed") {
        throw new TaskControlError("当前任务已离开需求分析，不能补充候选仓");
      }
      // 新仓需要新的只读挂载；保持 Pi 会话，下次 Bash 再创建容器。
      if (task.containerReopen) await task.containerReopen;
      const stopFailure = await this.stopTaskContainer(task, "补充代码仓时");
      if (stopFailure) throw new TaskControlError(stopFailure);
      const graph = task.summary.requirement_graph;
      await this.prepareAnalysisCheckouts(task, epoch, task.cwd, additions, current.length, () => {
        task.summary.repositories = [...current, ...additions];
        if (graph) task.summary.requirement_graph = { ...graph, projection_state: "pending", projection_error: undefined };
        try { this.persist(task, true); }
        catch (error) { task.summary.repositories = current; task.summary.requirement_graph = graph; throw error; }
      });
    }
    if (this.current(task, epoch)) this.continueAgentAfterDecision(task, waiting);
  }

  private async launch(task: TaskState, epoch: number): Promise<void> {
    const { workspace } = task.summary;
    const incoming = () => [...new Set([...ownerMessagesForRecovery(task), ...(task.pendingMainSteers ?? [])])];
    const unsaid = task.resume ? undeliveredInterrupts(workspace, incoming()) : [];
    try {
      const agentDir = join(workspace, "pi-agent");
      mkdirSync(agentDir, { recursive: true });
      // 兼容旧版本现场：明文凭据/helper 曾落在 agentDir。任何模型文件
      // 与 CloudSession 创建之前先机械清掉，避免恢复任务把旧秘密重新
      // 暴露给 Agent。
      this.hardenAgentGitBoundary(agentDir);
      // 模型网关热改边界:在这里生效——每个新会话起时现读设置,
      // 在跑的会话不换血(管理页如实写明了这一条)。
      const modelBundle = this.sessionModels(task);
      if (task.summary.model_lane !== modelBundle.lane) {
        // 网关标记记主会话的解析结果(ADR-0039/0068);下次 persist 随
        // task.json 落盘,排障与网关侧账目对拍的依据。
        task.summary.model_lane = modelBundle.lane;
      }
      writeFileSync(
        join(agentDir, "models.json"),
        JSON.stringify(modelBundle.json));
      // 个人 Git 身份每次启动现读。用户名/邮箱只用于 commit 署名；
      // token 仅在宿主 clone/push 的同步窗口进入 0700 临时目录，绝不
      // 进入 agentDir、仓库配置或 Agent 会话。
      const gitIdentity =
        this.options.gitCredential?.(task.summary.luban_account);
      const transcriptPath = join(workspace, "transcript.jsonl");
      // 恢复=工作区(仓库克隆)还在;克隆丢了就只能从头来。
      // savedCwd 必须先恢复；后续准备失败也要保留仓库路径，
      // 不能把重建会话跑进任务根目录(实测:内核找不到
      // 状态文件,messages 报"未初始化")。
      const savedCwd = this.options.host ? recoverTaskCwd(task.summary, workspace, task.cwd) : task.cwd;
      const analysisOnly = this.isRequirementAnalysis(task);
      // 仓库复用取决于实际现场，queued 恢复的会话标志不能触发重复 clone。
      const resuming = !!savedCwd && savedCwd !== workspace && existsSync(savedCwd);
      let cwd = workspace;
      let requirementPath = task.summary.requirement_document?.context_mode === "file"
        ? STORED_REQUIREMENT_DOCUMENT : undefined;
      let prompt = requirementContext(
        task.summary.requirement,
        task.summary.requirement_document,
        requirementPath,
      );
      let hostHooks;
      let guardNativeRead = false;
      let useTsFlow = false;
      let repositorySkillPaths: string[] = [];
      let loadedRepositorySkillNames: string[] = [];
      let repositorySkillResources: Array<KnowledgeResourceRef & {
        actual_path: string;
      }> = [];
      let businessModuleKnowledge: MaterializedBusinessModuleKnowledge = {
        entries: [], skill_paths: [], warnings: [],
      };
      let hasDependencyHandoff = false;
      let knowledgeMaterialized = false;
      let activeWorkflowProfile = task.summary.workflow_profile;
      let workflowProfileMaterialized = !activeWorkflowProfile;
      task.cwd = savedCwd ?? cwd;
      if (this.options.host && analysisOnly) {
        const analysisRoot = resuming ? savedCwd! : join(workspace, "repositories");
        const repositories = task.summary.repositories ?? [];
        const repositoryNames = repositories.map(analysisRepositoryName);
        const incomplete = "候选仓未准备完整，已保留原目录，尚未启动分析";
        if (resuming && !existsSync(join(analysisRoot, ".mae-flow-work"))
            && repositoryNames.some(name => !existsSync(join(analysisRoot, name)))) {
          throw new Error(incomplete);
        }
        if (!resuming && !await this.prepareAnalysisCheckouts(task, epoch, analysisRoot, repositories)) return;
        cwd = analysisRoot;
        task.cwd = cwd;
        materializeRequirementAssets(
          workspace, cwd, task.summary.requirement_document);
        materializeRequirementSources(
          workspace, cwd, task.summary.requirement_document);
        // 批注附图与需求图片同命:现场重建后 Agent 工作区里得有(旁路)。
        materializeTaskAttachments(workspace, cwd);
        try { materializeReviewAssets(workspace, cwd); } catch { /* 图缺了页面仍能提示 */ }
        requirementPath = materializeRequirementDocument(
          cwd, task.summary.requirement, task.summary.requirement_document);
        // 恢复旧分析现场时也清除曾经持久化的 helper；每个仓仍可正常
        // fetch/read，但 pushurl 固定为不可写地址。
        for (const name of repositoryNames) this.hardenAgentGitBoundary(agentDir, join(analysisRoot, name), task);
        const bindings = repositories.map((repository, index) => ({
          repository, workspace: join(analysisRoot, repositoryNames[index]),
        }));
        const materialized = materializeRepositorySkills({
          selected: task.summary.repository_skills,
          bindings,
          snapshotRoot: join(analysisRoot, ".mae-flow-work", "repository-skills"),
          reservedNames: hostSkillNames(this.options.dataDir),
          blockedPaths: readResourceBlocks(this.options.dataDir),
        });
        this.freezeRepositoryNativeSkills(task, materialized);
        repositorySkillPaths = materialized.paths;
        loadedRepositorySkillNames = materialized.names;
        repositorySkillResources = materialized.entries.map(({ path, skill }) => ({
          id: skill.id,
          kind: "skill" as const,
          name: skill.name,
          path: skill.relative_path,
          repository: skill.repository,
          description: skill.description,
          digest: skill.digest,
          selected: true,
          actual_path: path,
        }));
        for (const warning of materialized.warnings) {
          this.options.log?.(
            `[repository-resource] 任务 ${task.summary.id}: ${warning}`);
        }
        prompt = this.requirementAnalysisPrompt(task, cwd, requirementPath);
        if (resuming) {
          prompt = [
            prompt,
            "服务重启后继续需求理解；已有分析产物和代码现场都在，"
              + "先读取已有澄清记录和方案，沿用已确认的结论。",
            task.pendingResume
              ? "用户对上一个检视问题的答复如下，连同批注一起处理：\n\n"
                + renderDecision(task.pendingResume)
              : "",
            unsaid.length
              ? "重启前用户还补充了：\n\n"
                + unsaid.join("\n\n")
              : "",
          ].filter(Boolean).join("\n\n");
        }
      } else if (this.options.host) {
        if (resuming) {
          cwd = savedCwd!;
          try { await applyGitCommitIdentity(cwd, gitIdentity); }
          finally { this.repairTaskGitOwnership(task, cwd, true); }
        } else {
          const prepared = gitIdentity
            ? this.prepareHostGitSandbox(gitIdentity) : undefined;
          try {
            cwd = await this.cloneRepo(workspace, prepared, gitIdentity,
              task.summary.repo_url, task.summary.baseline);
          } finally {
            this.cleanupHostGitCredential(prepared);
          }
        }
        if (!this.current(task, epoch)) return;
        task.cwd = cwd;
        materializeRequirementAssets(
          workspace, cwd, task.summary.requirement_document);
        materializeRequirementSources(
          workspace, cwd, task.summary.requirement_document);
        // 批注附图与需求图片同命:现场重建后 Agent 工作区里得有(旁路)。
        materializeTaskAttachments(workspace, cwd);
        try { materializeReviewAssets(workspace, cwd); } catch { /* 图缺了页面仍能提示 */ }
        requirementPath = materializeRequirementDocument(
          cwd, task.summary.requirement, task.summary.requirement_document,
          Boolean(task.summary.parent_task_id) || isMainTaskDelivery(task.summary));
        this.hardenAgentGitBoundary(agentDir, cwd, task);
        let deliveryUnitReady = false;
        let missingDeliveryDocuments: string[] = [];
        const parent = task.summary.parent_task_id ? this.tasks.get(task.summary.parent_task_id) : undefined;
        const storyOwner = parent ?? (!this.isTsTaskFlow(task) && isMainTaskDelivery(task.summary) ? task : undefined);
        if (storyOwner?.summary.requirement_graph?.source_document === "story.md") {
          try {
            const published = readCurrentStory(storyOwner.summary.workspace);
            if (published) publishDeliveryDocument(workspace, DELIVERY_CHAIN, published, cwd);
          } catch (error) {
            this.options.log?.(`任务 ${task.summary.id} 未能同步最新发布的设计，保留当前工作稿：${error}`);
          }
        }
        try {
          hasDependencyHandoff = await this.materializeDependencyHandoff(task, cwd);
        } catch (cause) {
          this.options.log?.(
            `[cross-repo-handoff] 任务 ${task.summary.id} 交接生成失败(fail-open): ${cause}`);
        }
        if (!this.current(task, epoch)) return;
        const activeRepository = task.summary.repo_url
          ?? this.effectiveDefaultRepo();
        if (activeRepository) {
          const materialized = materializeRepositorySkills({
            selected: task.summary.repository_skills,
            bindings: [{ repository: activeRepository, workspace: cwd }],
            snapshotRoot: join(cwd, ".mae-flow-work", "repository-skills"),
            reservedNames: hostSkillNames(this.options.dataDir),
            blockedPaths: readResourceBlocks(this.options.dataDir),
          });
          this.freezeRepositoryNativeSkills(task, materialized);
          repositorySkillPaths = materialized.paths;
          loadedRepositorySkillNames = materialized.names;
          repositorySkillResources = materialized.entries.map(({ path, skill }) => ({
            id: skill.id,
            kind: "skill" as const,
            name: skill.name,
            path: skill.relative_path,
            repository: skill.repository,
            description: skill.description,
            digest: skill.digest,
            selected: true,
            actual_path: path,
          }));
          for (const warning of materialized.warnings) {
            this.options.log?.(`[repository-skill] 任务 ${task.summary.id}: ${warning}`);
          }
        }
        // 先把任务固定知识投影到代码现场，再让内核 current 展示最终
        // 方案。否则 current 会点名一个尚不存在、甚至已损坏的路径。
        businessModuleKnowledge = materializeBusinessModuleKnowledge({
          selected: task.summary.business_modules,
          taskWorkspace: workspace,
          runtimeWorkspace: cwd,
        });
        for (const warning of businessModuleKnowledge.warnings) {
          this.options.log?.(
            `[business-module-knowledge] 任务 ${task.summary.id}: ${warning}`);
        }
        knowledgeMaterialized = true;
        // 仓库可在受版本控制的 .mae-flow-defaults.json 里声明一条
        // 「执行补充」。只在首次 clone 后读取一次,作为 repository 层
        // supplement 固定进 workflow_profile 并回写 task.json;之后
        // 恢复/重跑都沿用快照,不随仓库或管理设置漂移。坏配置只明确
        // 降级,不阻塞任务。必须先于 reconcile:两者都改 profile,
        // 后写会覆盖前写。(v1 独立文件通道已退役。)
        if (!task.summary.repository_supplement_resolved) {
          const resolved = resolveRepositorySupplement({
            workspace: cwd,
            repositoryId: activeRepository ?? task.summary.id,
          });
          if (resolved.supplement) {
            const others = (task.summary.workflow_profile?.supplements ?? [])
              .filter((item) => item.scope !== "repository");
            task.summary.workflow_profile = withWorkflowSupplements(
              task.summary.workflow_profile,
              [...others, resolved.supplement]);
          }
          task.summary.repository_supplement_resolved = true;
          if (resolved.warning) {
            task.summary.workflow_profile_warning = [
              task.summary.workflow_profile_warning, resolved.warning,
            ].filter(Boolean).join("；");
            this.options.log?.(
              `[workflow-profile] 任务 ${task.summary.id}: `
              + resolved.warning);
          }
          this.persist(task);
        }
        activeWorkflowProfile = reconcileWorkflowProfileAssets(
          task.summary.workflow_profile,
          businessModuleKnowledge.entries.map((item) => item.relative_path),
        );
        // 定格方案必须先于 bootstrapManaged 落地：bootstrap 会机械执行
        // init/current，内核要在第一条阶段指令里就读到它。文件是下单时
        // 固定的快照，不依赖 Cloud DB；失败不假装生效，后面会把同一份
        // 内容作为显式 prompt 兜底并留下日志。
        try {
          materializeWorkflowProfile(cwd, activeWorkflowProfile);
          workflowProfileMaterialized = true;
        } catch (cause) {
          this.options.log?.(
            `[workflow-profile] 任务 ${task.summary.id} 最终方案投影失败，`
            + `已退回显式 prompt（不影响开工）：${cause}`);
        }
        // 下单事实(.mae-flow-order.json,内核契约):表单收齐的单号/
        // 基线分支/工号/交付方式机械交给内核——config-review 拿它补
        // 缺省、确认卡不再问交付方式、workflow_select 免卡直接 done。
        // 光写进 prompt 靠模型转述不够:弱模型会漏、会把交付方式折成
        // 是/否卡再问一遍(车道实战教训)。交付方式写选项原文(label),
        // 内核认代号或原文全等。每次启动都重写(含重建会话):值来自
        // summary,幂等;fail-open——写不进去只记日志,流程退回转述
        // 老路,绝不拦启动。
        try {
          const loadedSkillNames = [
            ...(task.summary.team_skills ?? []).map((skill) => skill.name),
            ...loadedRepositorySkillNames,
          ];
          const utGenerationMethod = availableUtGenerationMethod(loadedSkillNames);
          // 镜像到任务台账:让"UT skill 有没有被指向"在界面可查,
          // 不用翻工作区内核文件。回退仓内写法且货架非空时点名说破
          // ——skill 上架了但命名没命中 UT 模式,是最隐蔽的一种失配。
          task.summary.ut_generation_method = utGenerationMethod;
          if (utGenerationMethod === "仓内既有写法") {
            if (loadedSkillNames.length) {
              this.options.log?.(
                `[ut-skill] 任务 ${task.summary.id}:本任务已装载 Skill`
                + `(${loadedSkillNames.join("、")})但没有命中 UT 命名模式,`
                + "「UT生成方式」回退为仓内既有写法;若这里面有 UT skill,"
                + "请改名为形如 java-autout/autout/xx-ut 的名字再上架");
            }
          }
          const order: Record<string, unknown> = {
            execution_contract: {
              ...CLOUD_EXECUTION_CONTRACT,
              continuous_review:
                this.options.host?.continuousReview === true,
              ...(this.options.host?.continuousReview === true ? {
                host_authority: ensureKernelHostCapability({
                  workspace,
                  taskId: task.summary.id,
                  cwd,
                }),
              } : {}),
            },
            "UT生成方式": utGenerationMethod,
          };
          if (requirementPath) order["需求文档"] = requirementPath;
          if (task.summary.ticket) order["单号"] = task.summary.ticket;
          if (task.summary.baseline) {
            order["基线分支"] = task.summary.baseline;
          }
          const badge = gitIdentity?.username ?? task.summary.luban_account;
          if (badge) order["工号"] = badge;
          // 下单事实只写首次配置。持续检视轮由 feedback-open 接续当前
          // 状态，不改交付方式、不生成第二张单。
          const lane = task.summary.lane;
          if (lane) order["交付方式"] = lane;
          // 子任务的任务书是执行入口；整体方案负责依赖上下文，原始需求
          // 只负责按需补充业务背景与验收语义。
          const plan = prepareDeliveryDocument(workspace, cwd, DELIVERY_CHAIN);
          const unit = prepareDeliveryDocument(workspace, cwd, DELIVERY_UNIT);
          if (unit || plan) order["需求文档"] = unit?.name ?? plan?.name;
          deliveryUnitReady = Boolean(unit && plan && requirementPath);
          missingDeliveryDocuments = [unit, plan].flatMap(document => document?.missing ? [document.name] : []);
          writeFileSync(join(cwd, ".mae-flow-order.json"),
            JSON.stringify(order, null, 2) + "\n");
          // 平台的现场文件不该混进交付提交:登记进 .git/info/exclude
          // (不动仓里的 .gitignore——那是用户的文件)。
          const infoDir = join(cwd, ".git", "info");
          if (existsSync(infoDir)) {
            const excludePath = join(infoDir, "exclude");
            const current = existsSync(excludePath)
              ? readFileSync(excludePath, "utf-8") : "";
            // 内核会话产物也在此登记——不能指望业务仓的 .gitignore 认识
            // mae-flow(run9 实测:openspec/config.yaml 不在忽略里,prepush
            // 修复 Agent 为了收干净工作区,把它提交进了**用户的 .gitignore**
            // 并随 MR 推走,平台关切污染了用户仓)。
            const missing = [
              ".mae-flow-order.json", ...DELIVERY_DOCUMENTS.flatMap(doc => [doc.working, `${doc.working}.*.tmp`]),
              ".mae-flow-dependencies.md", ".mae-flow-issue.md",
              AGENT_REQUIREMENT_DOCUMENT,
              ...FLOW_RUNTIME_LOCAL_EXCLUDES,
              "openspec/config.yaml",
            ]
              .filter((entry) => !current.includes(entry));
            if (missing.length) {
              writeFileSync(excludePath,
                `${current}${current && !current.endsWith("\n") ? "\n" : ""}`
                + missing.join("\n") + "\n");
            }
          }
        } catch (cause) {
          this.options.log?.(
            `[order] 下单事实写入失败(fail-open,退回 prompt 转述): ${cause}`);
        }
        useTsFlow = this.isTsTaskFlow(task);
        const originalRequirementContext = requirementContext(
          task.summary.requirement,
          task.summary.requirement_document,
          requirementPath,
        );
        const inheritedRequirement = deliveryUnitReady ? [
          mainTaskDeliveryContext(task.summary, cwd),
          `【开发任务说明 · 阅读顺序】先完整读取 ${DELIVERY_UNIT.working}。`
            + "它说明本任务的职责和范围；然后读取"
            + ` ${DELIVERY_CHAIN.working} 阅读需求设计、了解上下游，最后按需查阅`
            + " .mae-flow-requirement.md 核对用户原始需求。"
            + "后两份是背景与约束参考，不得据此擅自扩大本任务范围。"
            + "三者冲突或开发任务说明不足以落地时，明确指出冲突并停下来询问，"
            + "不要猜。",
          "也可用 task_document 按相同工作文件名读取任务书和需求设计。",
          parent && this.hasPublishedOverallStory(parent)
            ? `要核对父任务最新发布的设计，可用 task_document 读取任务 ${parent.summary.id} 的 ${OVERALL_STORY_ARTIFACT}。` : "",
          originalRequirementContext,
        ].filter(Boolean).join("\n\n") : [
          mainTaskDeliveryContext(task.summary, cwd),
          originalRequirementContext,
        ].filter(Boolean).join("\n\n");
        const requirementForAgent = [
          missingDeliveryDocuments.length
            ? `工作区缺少曾经派发的 ${missingDeliveryDocuments.join("、")}。请核对当前要求和已有修改，补齐仍需使用的文档。` : "",
          continuationInstructions(task.summary)
            ? `${continuationInstructions(task.summary)}\n\n以下是历史背景材料：\n${inheritedRequirement}`
            : inheritedRequirement,
        ].filter(Boolean).join("\n\n");
        const repairKernelOwnership = () => {
          if (!this.options.isolation) return;
          repairContainerKernelOwnership({
            workspace: cwd,
            user: this.options.isolation.user,
          });
        };
        // Cloud 已经明确创建了交付任务：宿主先机械 init/current，再让
        // 模型入场。检视/流水线/冲突返工必须在此之前由可信宿主执行
        // feedback-open；bootstrap 永远不从 terminal 重开配置单。
        this.syncWorkspaceReviewResolutions(task);
        this.openOwnerMessageFeedback(task);
        let guidance: string;
        if (useTsFlow) {
          const tsUtMethod = task.summary.ut_generation_method
            || availableUtGenerationMethod([
              ...(task.summary.team_skills ?? []).map((skill) => skill.name),
              ...loadedRepositorySkillNames,
            ]);
          const tsBoot = await trackTaskHostToolWrite(task, () => bootstrapTsRequirementFlow({
            gitCheckout: this.options.isolation ? async (branch, create) => {
              task.containerWorkspace = cwd;
              const container = await this.activeTaskContainer(task);
              if (!this.current(task, epoch)) throw new TaskControlError("任务已暂停，停止切换工作分支");
              const args = tsBranchCheckoutArgs(branch, create).map(arg => "'" + arg.replaceAll("'", "'\\''") + "'").join(" ");
              const result = await container.exec(`git -c core.hooksPath=/dev/null -c core.fsmonitor=false ${args}`, cwd,
                { onData: () => {}, timeout: 60 });
              if (result.exitCode !== 0) throw new TaskControlError("任务容器未能切换到工作分支");
              if (!this.current(task, epoch)) throw new TaskControlError("任务已暂停，停止准备交付");
            } : undefined,
            cwd,
            taskId: task.summary.id,
            afterGitWrite: this.taskGitWorktreeHandoff(task, cwd),
            ticket: task.summary.ticket,
            badge: gitIdentity?.username ?? task.summary.luban_account ?? "dev",
            baseline: task.summary.baseline ?? "main",
            requirementDoc: requirementPath ?? AGENT_REQUIREMENT_DOCUMENT,
            utGenerationMethod: tsUtMethod,
            executionContract: {
              ...CLOUD_EXECUTION_CONTRACT,
              continuous_review: this.options.host?.continuousReview === true,
            },
          }));
          this.options.log?.(
            `[ts-flow] 任务 ${task.summary.id} 已就绪（step=${tsBoot.state.current}，${tsBoot.branchNote}）`,
          );
          task.progressPulse = undefined;
          guidance = this.requirementStageGuidance(task, tsBoot.state);
          repairKernelOwnership();
        } else {
          const kernel = new KernelHost({
            kernelRoot: this.options.host.kernelRoot,
            workspace: cwd,
            fileAccessRoot: workspace,
            transcriptPath,
            taskId: task.summary.id,
            python: this.options.host.python,
            log: this.options.log,
          });
          // Cloud 已经明确创建了交付任务：宿主先机械 init/current，再让
          // 模型入场。检视/流水线/冲突返工必须在此之前由可信宿主执行
          // feedback-open；bootstrap 永远不从 terminal 重开配置单。
          const bootstrap = kernel.bootstrapManaged(requirementForAgent);
          task.kernelBootstrap = bootstrap;
          try { guidance = await bootstrap; }
          finally { if (task.kernelBootstrap === bootstrap) task.kernelBootstrap = undefined; }
          repairKernelOwnership();
          if (!this.current(task, epoch)) return;
          guardNativeRead = kernel.canUseCloudReadGuard();
          hostHooks = {
            preTool: async (event) => {
              if (guardNativeRead && kernel.isOrdinaryRead(event)) return undefined;
              const result = await kernel.preTool(event);
              repairKernelOwnership();
              return result;
            },
            postTool: async (event) => {
              if (guardNativeRead && kernel.isOrdinaryRead(event) && kernel.hasCurrentPanel()) return undefined;
              const result = await kernel.postTool(event);
              repairKernelOwnership();
              return result;
            },
            flush: kernel.flush.bind(kernel),
          };
        }
        if (!this.current(task, epoch)) return;
        prompt = guidance
          ? `${requirementForAgent}\n\n${guidance}`
          : requirementForAgent;
        if (resuming) {
          const answered = task.pendingResume
            ? renderDecision(task.pendingResume) : "";
          const continuingFeedback = Boolean(
            task.mission && task.summary.delivery?.mr_url);
          prompt = [
            requirementForAgent,
            guidance,
            "执行会话继续，原上下文是否恢复以宿主的会话恢复说明为准。" +
            "沿用宿主已给的当前步骤指引和用户答复，保留仍待答复的问题。" +
            (useTsFlow
              ? "继续当前阶段工作，完成后调用 advance_stage 推进。"
              : "收到会话恢复指令时先按它对齐内核；其他情况下，只有步骤指引或关键答复缺失、与现场冲突时，才按需核对 current 或 messages。") +
            (continuingFeedback
              ? "不要重复提问;沿用现有现场完成本轮反馈并交还宿主验证。"
              : "不要重复提问;继续推进首次交付流程。"),
            answered
              ? "用户对上一个问题的答复原文如下,按它继续,不要再问一遍:\n\n"
                + answered
              : "",
            unsaid.length
              ? "重启前用户还插话说了下面这些,一并按它办:\n\n"
                + unsaid.join("\n\n")
              : "",
          ].filter(Boolean).join("\n\n");
        }
      } else if (resuming || task.resume) {
        // 非内核模式(演练/测试)同样不许丢话:重建会话没有挂起的工具
        // 调用可 resolve,决定正文只能由这条 prompt 送到模型眼前。
        prompt = [
          `服务重启,继续任务:${requirementContext(
            task.summary.requirement,
            task.summary.requirement_document,
            requirementPath,
          )}`,
          task.pendingResume
            ? "用户对上一个问题的答复原文如下,按它继续,不要再问一遍:\n\n"
              + renderDecision(task.pendingResume)
            : "",
          ...(unsaid.length
            ? ["重启前用户还插话说了下面这些,一并按它办:\n\n"
               + unsaid.join("\n\n")]
            : []),
        ].filter(Boolean).join("\n\n");
      }
      if (!knowledgeMaterialized) {
        businessModuleKnowledge = materializeBusinessModuleKnowledge({
          selected: task.summary.business_modules,
          taskWorkspace: workspace,
          runtimeWorkspace: cwd,
        });
        for (const warning of businessModuleKnowledge.warnings) {
          this.options.log?.(
            `[business-module-knowledge] 任务 ${task.summary.id}: ${warning}`);
        }
        activeWorkflowProfile = reconcileWorkflowProfileAssets(
          task.summary.workflow_profile,
          businessModuleKnowledge.entries.map((item) => item.relative_path),
        );
      }
      const workflowSupplement = workflowProfilePrompt(
        activeWorkflowProfile);
      if (workflowSupplement
          && (analysisOnly || !this.options.host
              || !workflowProfileMaterialized)) {
        prompt = `${prompt}\n\n${workflowSupplement}`;
      }
      if (task.summary.workflow_profile_warning) {
        prompt = `${prompt}\n\n⚠ ${task.summary.workflow_profile_warning}`;
      }
      // 本地 UT、宿主验证和流水线各自记事实。阶段性发布可以独立发起，
      // 不把正常交付流程的验证顺序误写成所有宿主工具的使用前提。
      if (this.options.host && !analysisOnly) {
        const utGenerationMethod = availableUtGenerationMethod([
          ...(task.summary.team_skills ?? []).map((skill) => skill.name),
          ...loadedRepositorySkillNames,
        ]);
        task.summary.ut_generation_method = utGenerationMethod;
        if (useTsFlow) {
          prompt = `${prompt}\n\n执行约定：按需本地编译/跑单测并如实记录结果（UT=${utGenerationMethod}）；`
            + `只提交业务改动，勿提交平台隐藏目录或读取令牌；如需查询任务现场/流水线/反馈，调用 \`task_context\` / \`task_control\` / \`task_pipeline\`。`;
        } else {
          prompt = `${prompt}\n\nCloud 执行契约(宿主事实):你的 Bash 在隔离容器中执行。`
            + `编译和单测按需在编码过程中完成，无需审批。环境缺失时如实记录，由远端流水线验证。`
            + `平台保留基线预热，独立 Build-Fix 按需运行。`
            + `需要独立验证时才主动调用 retry_verification。记录命令、范围、版本和结果，`
            + `改动影响已有结论时补验；未执行、失败或环境缺失如实说明。`
            + `基线预热、本次改动的 UT、按需 Build-Fix 和绑定 SHA 的权威流水线结果分别如实记录,`
            + `不能互相冒充;反馈最终处置由责任人决定。可用的 UT 编写方式是「${utGenerationMethod}」,`
            + `写测试前先按它读取对应 skill 或仓内写法。不要编造命令、结果、`
            + `数量或绿灯。代码提交用任务容器的 Git;已有任务授权内可随时用`
            + `task_control push/create_mr 阶段性发布,无需先修完所有旧问题。`
            + `验证可用 retry_verification,流水线用 task_pipeline;缺少能力如实说明。`
            + `宿主工具 queued 后结束本轮,由 Cloud 执行并把真实结果带回原会话；不需要重新开工或全量检查现场。`
            + `done 或 goto 已返回下一步指引时，直接按指引继续；会话恢复需要重新对齐、指引缺失或现场变化时，再查 current。`
            + `不要读取或索要 Git 令牌。较新的责任人要求优先,明确不再处理的`
            + `反馈逐条 defer_feedback;保留失败事实,不把暂缓或推送当成验证通过。`;
        }
      }
      if (hasDependencyHandoff) {
        prompt = `${prompt}\n\n本任务有跨仓前置交付。开始设计、改接口或实现前，`
          + `必须先读取 .mae-flow-dependencies.md，并用它核对最初 Chain 契约。`
          + `发现上游实际交付、当前实现或契约互相冲突时，停止猜测并举卡，`
          + `明确写出受影响的仓库、接口与需要谁确认；不要自行发明兼容方案。`;
      }
      this.syncCrossRepositoryUpdates(task);
      const collaboration = crossRepositoryUpdateContext(task);
      if (collaboration) prompt += `\n\n${collaboration}`;
      if (!analysisOnly && loadedRepositorySkillNames.length) {
        prompt = `${prompt}\n\n本单已启用仓库自带 Skill：`
          + `${loadedRepositorySkillNames.join("、")}。它们是可选工作指南，`
          + `请根据系统能力目录中的 description 自行判断何时读取；不要求`
          + `逐个使用，也不得用 Skill 改写 Mae-Flow 当前步骤、文件边界、`
          + `Git 权限、Cloud 执行契约或任何验证/交付证据。`;
      }
      if (!analysisOnly && !useTsFlow) {
        prompt = `${prompt}\n\n仓库根目录下的 Agent 平台目录（`
          + `${describeAgentPlatformRoots()}）可能由中心能力服务在 clone 后`
          + `临时注入，只供本工作区运行。可以读取系统明确装载的 Skill，`
          + `但不要修改、删除、强制 git add 或提交这些目录，也不要为了`
          + `隐藏它们修改业务仓 .gitignore；Cloud 已登记本地忽略并会在`
          + `push 前复核整个提交历史。`;
      }
      // 提交信息规范(部署级):平台的 pre-receive 钩子会按正则拒收不
      // 合规的提交信息——私有网络实测被拒过一次("does not match the
      // regular-expression"),而那时代码早已写完,重来一遍是纯浪费。
      // 规矩必须开场就给,每个会话都带:修复会话同样要提交。
      const convention = this.effectiveCommitConvention();
      if (!analysisOnly && convention) {
        prompt = `${prompt}\n\n提交信息规范(平台钩子会按它校验,不合规`
          + `直接拒收 push,请第一次就写对):${convention}`;
      }
      // 交付方式的预答契约要**开场就告诉模型**:预答机制只认"标准卡"
      // (选项原文里含有用户选的那一项)。不说这句,模型有它自己的好心
      // ——从需求原文猜到用户想局部修改,就自造一张"是否选择局部修改?"
      // 的是/否卡(私有网络实测),而是/否里没有选项原文,预答对不上号,
      // 卡真去等人:用户明明下单时答过,中途又被问一遍。宿主不替内核
      // 判卡(是/否算不算数是内核的事),但可以不让模型把卡出歪。
      // 配置事实(用户下单时已给):单号/基线分支/工号不再让模型开口
      // 问——配置确认"一次问一项事实"的前提是事实缺席,这些没缺。取值
      // 口径仍归内核(REQ→feat/DTS→fix 的推导、分支名派生都是它的判定,
      // 宿主只递事实);确认卡照出,用户最终把关的那一道不省。
      const continuingFeedback = Boolean(
        task.mission && task.summary.delivery?.mr_url);
      const facts: string[] = [];
      if (task.summary.ticket) facts.push(`单号:${task.summary.ticket}`);
      if (task.summary.baseline) {
        facts.push(`基线分支:${task.summary.baseline}`);
      }
      if (gitIdentity) {
        facts.push(`工号(git 用户名,已写进仓库配置):${gitIdentity.username}`);
      }
      if (!continuingFeedback && !analysisOnly && !useTsFlow && this.options.host && facts.length) {
        prompt = `${prompt}\n\n配置事实(用户下单时已提供,配置确认直接`
          + `采用,不要再逐项询问):${facts.join(";")}。其余配置项照`
          + `内核口径取值或询问。`;
      }
      // 交付方式已由下单事实文件交给内核:内核 current 会自己下指令
      // (已选定则"直接 done --choice 不出卡";旧快照没这契约则照旧
      // 举卡)。prompt 只补一句立场,具体怎么走听内核的——两种内核
      // 版本都不矛盾。唯一要钉死的是不许自造"是/否"卡:选项原文对
      // 不上号,预答接不住,只能真去等人(私有网络实测)。
      const activeLane = task.summary.lane;
      if (!continuingFeedback && !analysisOnly && !useTsFlow && this.options.host && activeLane) {
        prompt = `${prompt}\n\n交付方式用户已在下单时选定:`
          + `${activeLane}(已写入工作区下单事实,内核能读到)。`
          + `流程走到交付方式选择时**严格照内核指令执行**:内核说直接`
          + ` done --choice 就直接执行,内核要求出卡就**原样列出标准`
          + `选项**(系统会交回下单时已选的「${activeLane}」`
          + `)。禁止自造"是/否"确认卡,禁止替用户改选。`;
      }
      if (task.mission) prompt = `${prompt}\n\n${task.mission}`;
      prompt = [prompt, dependencyScheduleContext(task.summary)].filter(Boolean).join("\n\n");
      if (!useTsFlow && !(analysisOnly && this.isTsTaskFlow(task))) {
        prompt += `\n\n${taskHostGoal(this.taskHostRuntime(task, epoch))}`;
      }
      if (this.options.isolation) {
        if (!this.current(task, epoch)) return;
        if (task.container && this.mainContainerWorkspaces.get(task.container) !== cwd) {
          throw new Error("当前容器不属于本次编码工作区");
        }
        task.containerWorkspace = cwd;
        const container = await this.activeTaskContainer(task);
        if (!this.current(task, epoch)) return;
        if (container.diagnostics?.crossRepoSearch) prompt += `\n\n任务环境：${container.diagnostics.crossRepoSearch}`;
      }
      if (await this.finishHostAction(task, epoch) || !this.current(task, epoch)) return;
      if (task.summary.parent_task_id) this.startBaselineWarmup(task, epoch);
      const savedEngine = savedTaskAgentEngine(task.summary, cwd);
      let actualAgentEngine = savedEngine ?? this.taskAgentEngine(task);
      reconcileQueuedInterventions(task, () => this.annotations(task), () => this.writeTaskState(task, true), true);
      const observeTurn = this.reviewRoundArchive(task).mainTurnObserver(cwd);
      const mainEventLog = new EventLog(join(workspace, "events.jsonl"), (event) => {
        this.bypass(task, "记录工作轮改动", observeTurn(event));
        this.bypass(task, "投影事件", this.options.projection?.appendEvent(event));
      });
      const tsFlowTools = useTsFlow
        ? createRequirementFlowTools({
            cwd, workspace, taskId: task.summary.id,
            afterGitWrite: this.taskGitWorktreeHandoff(task, cwd, true),
            assertActive: () => {
              if (!this.current(task, epoch) || this.takeoverOwnsWorkspace(task, true)) throw new TaskControlError("会话已暂停或交接，停止推进阶段");
            },
            trackWrite: work => trackTaskHostToolWrite(task, work),
            checkStageConfirmation: (step, generation) => this.checkStageConfirmation(task, step, generation),
            onStageAdvanced: (_state, _from, to) => {
              task.progressPulse = undefined;
              task.pendingStageTurn = (to === "open" || to === "story" || to === "build") ? to : undefined;
            },
          })
        : [];
      const containerTools = this.options.isolation ? createTaskContainerTools({ task: task.summary, cwd, analysis: analysisOnly,
        container: () => this.activeTaskContainer(task), assertActive: () => {
          if (!this.current(task, epoch) || this.takeoverOwnsWorkspace(task, true)) throw new TaskControlError("会话已暂停或交接，无法使用任务容器");
        } }) : [];
      const driver = await trackTaskHostToolWrite(task, () => CloudSession.create({
        taskId: task.summary.id,
        thinkingLevel: () => this.taskThinkingLevel(task),
        workspace: cwd,
        agentDir,
        additionalSystemInstructions: [COMMIT_CONTENT_GUIDANCE, ...(!analysisOnly ? [OWNER_MESSAGE_GUIDANCE] : [])],
        requirementWorkflow: true,
        tsRequirementFlow: useTsFlow || (analysisOnly && this.isTsTaskFlow(task)),
        interventions: {
          isCurrent: () => this.current(task, epoch) && !this.takeoverOwnsWorkspace(task, true),
          list: () => this.current(task, epoch)
            ? reconcileQueuedInterventions(task, () => this.annotations(task), () => this.persist(task, true)) : [],
          consume: ids => consumeQueuedInterventions(task, ids, this.annotations(task), () => this.persist(task, true)),
          saveAttempts: attempts => saveICodeInterventionAttempts(task, attempts, () => this.writeTaskState(task, true)),
        },
        agentEngine: actualAgentEngine, icodeAgentDir: join(workspace, "agent"),
        preserveMainSession: Boolean(savedEngine),
        failClosedShell: Boolean(this.options.host), taskRootWorkspace: workspace,
        onCreating: handle => {
          task.connectingDriverCancel = handle.cancel;
          if (!this.current(task, epoch)) handle.cancel();
        },
        onICodeFallback: () => { actualAgentEngine = "pi"; },
        managedRequirementWorkflow: Boolean(this.options.host && !analysisOnly),
        guardNativeRead: guardNativeRead || (analysisOnly && Boolean(this.options.host)),
        repositoryResourceBlocks: () =>
          readResourceBlocks(this.options.dataDir),
        // 任务记忆随需求、步骤或失败变化在后台检索，也可以主动查询。
        // 拆分提议:只给单仓直接开发的主任务。
        extraTools: [...(this.memoryTools(task) ?? []), ...this.splitTools(task),
          ...containerTools, ...tsFlowTools, ...(analysisOnly && this.isTsTaskFlow(task) ? [createTsAnalysisOutputTool(cwd, task.summary.ticket ?? task.summary.id, () => {
            if (!this.current(task, epoch) || this.takeoverOwnsWorkspace(task, true)) throw new TaskControlError("会话已暂停或交接，停止保存分析材料");
          })] : []),
          ...createTaskHostTools(this.taskHostRuntime(task, epoch)),
          ...(analysisOnly && this.options.host && !this.options.host.repoPinned ? [createAnalysisRepositoryTool(task, () => this.current(task, epoch)
            && task.summary.requirement_graph?.stage !== "confirmed")] : [])],
        componentKnowledge: this.componentKnowledge(task),
        memoryContext: () => this.taskMemoryContext(task, "on-change"),
        componentAnalysisContext: () => this.componentAnalysisContext(task),
        // 分析卡上残留的 repo-N 序号机械换成仓库名(prompt 已按名称呼,
        // 这是第二道)。编码会话没有序号清单,不挂。
        humanizeQuestionText: analysisOnly
          ? (text) => humanizeRepositoryIds(text, analysisRepositoryNames(task.summary.repositories))
          : undefined,
        prepareHumanQuestion: input => {
          const state = useTsFlow ? readTsFlowState(task.cwd) : undefined;
          const question = state ? prepareTsStageQuestion(state, input) : input;
          return this.taskReviewContract(task, question, this.reviewChoiceEffects(task, question)).question;
        },
        beforeHumanQuestion: (input, callId) => this.beforeReviewQuestion(task, input, callId),
        humanFacing: true,
        // 宿主级 skill:<数据目录>/skills 放一次,每个任务都带
        // (团队的 UT 写法指南在私有网络,老宿主靠手动集成进子 agent)。
        hostSkillsDir: taskHostSkillsDir(this.options.dataDir, task.summary),
        knowledgeModuleDataDir: this.options.dataDir,
        knowledgeContext: task.summary.host_skills_pinned ? undefined : {
          repositories: task.summary.repositories ?? [],
          technologies: [...new Set((task.summary.repository_profiles ?? [])
            .flatMap((profile) => profile.technologies))],
          businessModuleIds: (task.summary.business_modules ?? [])
            .map((module) => module.id),
        },
        repositorySkillPaths,
        repositorySkillResources,
        businessModuleKnowledge,
        knowledgeTrace: this.knowledgeTrace(task, cwd),
        currentStep: (expectedStep) => this.currentStepLabel(task, expectedStep),
        compactAnchor: useTsFlow ? undefined : () => this.kernelAnchor(task),
        progressiveBashCompaction: !useTsFlow && !analysisOnly,
        onTokenUsage: (sample) => this.recordTaskTokenUsage(task, sample),
        vision: this.taskVision(task),
        // 任务级选择 > 解析咽喉(设置层默认 > 部署默认);任务级的记在
        // summary 上,重启续跑/会话重建都不漂移(设置层后来改了也不影响
        // 本单);个人网关命中时模型以个人网关为准,model_choice 让位
        // (ADR-0068,承 Beta 旧例)。
        provider: modelBundle.choice?.provider ?? this.options.provider,
        model: modelBundle.choice?.model ?? this.options.model,
        eventLog: mainEventLog,
        transcript: new TranscriptStore(transcriptPath, "main"),
        resumeSession: task.resume === true && (resuming || !this.options.host || Boolean(savedEngine)),
        gate: new GateService({
          contract: analysisOnly
            ? createRequirementAnalysisGateContract(
                cwd,
                join(cwd, ".mae-flow-work", assertSafeTicketSegment(task.summary.ticket ?? task.summary.id)),
                this.options.contract, this.reviewReceiptsPath(task),
              )
            : this.options.contract,
          // 边界=整个任务工作区(修复材料在仓外的 ../pipeline、../reviews);
          // 相对路径仍按会话 cwd(代码仓)解析。
          workspace,
          cwd,
          log: this.options.log,
          failClosed: Boolean(this.options.host),
          managedFeedbackReceipts: Boolean((useTsFlow || this.options.host?.continuousReview) && !analysisOnly),
        }),
        humanGate: task.humanGate,
        hostHooks: withLiveReviewReceipts(hostHooks, {
          current: () => this.current(task, epoch),
          list: () => this.annotations(task).list(),
          files: [join(workspace, "annotations.jsonl"), this.reviewReceiptsPath(task)],
          batch: () => {
            const loop = task.summary.delivery?.loop;
            return loop?.review_source === "workspace" ? loop.workspace_review_annotation_ids : undefined;
          },
          consume: () => this.consumeReviewProcessingReceipts(task),
          log: (message) => this.options.log?.(`任务 ${task.summary.id} 运行中回执：${message}`),
        }),
        bashOperations: task.container
          ? {
              exec: async (command, dir, execOptions) => {
                if (!this.current(task, epoch)) throw new TaskControlError("编码会话已交接");
                const container = await this.activeTaskContainer(task);
                if (!this.current(task, epoch)) throw new TaskControlError("编码会话已交接");
                return container.exec(command, dir, execOptions);
              },
            }
          : undefined,
        containerExec: task.container?.name
          ? {
              containerName: task.container.name,
              user: this.options.isolation?.user,
            }
          : undefined,
        afterFileMutation: this.options.isolation
          ? (path) => {
            repairTaskAgentFileOwnership({
              workspace, cwd, path,
              user: this.options.isolation?.user,
            });
          }
          : undefined,
        log: this.options.log,
      }).finally(() => { task.connectingDriverCancel = undefined; }));
      if (!this.current(task, epoch)) {
        driver.dispose();
        return;
      }
      task.driver = driver;
      task.summary.main_agent_engine = actualAgentEngine;
      this.writeTaskState(task, true);
      if (task.summary.status === "pausing") {
        await this.finishPause(task, "running");
        return;
      }
      if (!task.summary.parent_task_id) this.startBaselineWarmup(task, epoch);
      const rebuild = task.resume === true
        && (resuming || !this.options.host);
      const pending = task.pendingResume;
      task.resume = false;
      task.pendingResume = undefined;
      if (pending && pending.step !== CLOUD_REQUIREMENT_PLAN_REVIEW_STEP && rebuild) {
        const reminder = task.driver.injectDecision(pending);
        if (reminder) prompt += `\n\n${reminder}`;
      } else if (pending && !rebuild) {
        this.options.log?.(
          `任务 ${task.summary.id} 工作区丢失,决定无法回注,从头执行`);
      }
      if (pending) this.persist(task);
      // 恢复旧会话时也给出当前的逐条答复方式。
      const pendingReviews = pendingReviewProcessing(this.annotations(task).list());
      if (pendingReviews.length && !this.isTsTaskFlow(task)) prompt += `\n\n${this.reviewReceiptInstructionsFor(task, pendingReviews)}`;
      if (task.summary.delivery?.git_push?.sha) scopePipelineArtifacts(join(workspace, "pipeline"), task.summary.delivery.git_push.sha);
      prompt += `\n\n${taskAgentMaterialInstructions(workspace, { tsFlow: this.isTsTaskFlow(task) })}`;
      prompt += `\n\n${this.activeFeedbackReceiptInstructions(task)}`;
      // 工作区和会话准备完毕再取待送消息，包含启动期间新到的插话和检视意见。
      if (task.pendingAssistantHandoff) {
        prompt = `${prompt}\n\n${task.pendingAssistantHandoff}`;
      }
      const queuedMessages = [...new Set([...ownerMessagesForRecovery(task, pending?.waiting_id), ...(task.pendingMainSteers ?? [])])];
      if (queuedMessages.length) {
        prompt = `${prompt}\n\n主任务尚未收到的消息和工具结果（保留原始顺序与来源）：\n`
          + queuedMessages.map((text) => `- ${text}`).join("\n");
      }
      const turn = rebuild
        ? task.driver.startResume(prompt)
        : task.driver.start(prompt);
      // start/startResume 已同步把 prompt 交给会话；到这里才消费一次性
      // 交还摘要。若此前进程退出，task.json 仍保留它，下次不会丢。
      if (task.pendingAssistantHandoff || task.pendingMainSteers?.length) {
        task.pendingAssistantHandoff = undefined;
        task.pendingMainSteers = undefined;
        this.writeTaskState(task);
      }
      await this.settle(task, turn, epoch);
    } catch (error) {
      if (!this.current(task, epoch)) return;
      const driver = task.driver;
      if (task.driver === driver) task.driver = undefined;
      driver?.dispose();
      const cleanupFailure = await this.stopTaskContainer(task, "启动失败后");
      if (!this.current(task, epoch)) return;
      task.summary.status = "failed";
      task.summary.detail = [String(error), cleanupFailure]
        .filter(Boolean).join("；");
      this.persist(task);
      this.options.log?.(`任务 ${task.summary.id} 启动失败: ${String(error)}`);
    }
  }

  /** 平台请求的个人身份头:适配层拿它调 CLI,MR 发起人=任务归属人;
   * 没配令牌的回落适配层的服务账号。percent 编码防非 ASCII 撞 HTTP
   * 头限制;**令牌只进请求头,绝不进请求体**——体会被外部动作台账
   * 原样记进投影,头不会。 */
  private platformIdentity(task: TaskState): Record<string, string> {
    const credential =
      this.options.gitCredential?.(task.summary.luban_account);
    if (!credential) return {};
    return {
      "x-mfc-git-user": encodeURIComponent(credential.username),
      "x-mfc-git-token": encodeURIComponent(credential.password),
    };
  }

  /** external_verify 之后的异常不是“交付旁路失败也算完成”。内核正在
   * 明确等待宿主核销三项质量义务，任何缺口都只能留在 verifying。 */
  private holdExternalVerification(task: TaskState, reason: string): void {
    // 已停摆：保留“需要你介入”的原因给人看。迟到的交付尝试或流水线
    // 观察不能把它盖成一次普通失败，否则页面看不出自愈预算已耗尽。
    if (task.summary.delivery?.stalled) return;
    task.summary.status = "verifying";
    task.summary.detail = reason;
    task.summary.delivery = {
      ...task.summary.delivery,
      mr_state: task.summary.delivery?.mr_state ?? "验证中",
      waiting_on: reason,
    };
    this.persist(task);
  }

  /** 外部验证的自愈预算:第一次挂起时开表,之后每次续命都对表。
   *
   * 为什么要有:等待点上的每一次挂起都可能是暂时的(私有网络 push 504、
   * MR 网关抖、内核登记撞上并发),值得自己再试;但"再试"没有尽头就
   * 是死等——本仓的红线写死了凡等待必须带预算。预算沿用轮询那一档
   * (默认 30 分钟),不另立旋钮。 */
  private verificationDeadline(task: TaskState): number {
    const delivery = task.summary.delivery;
    const { deadline, opened } = resolveVerifyDeadline(
      delivery?.verify_deadline, Date.now(),
      verificationBudgetMs(this.options.settings?.runtime() ?? {},
        this.options.delivery));
    if (opened) {
      task.summary.delivery = {
        ...delivery,
        verify_deadline: new Date(deadline).toISOString(),
      };
    }
    return deadline;
  }

  /** 自愈到头了:如实停下、写清原因、喊人。任务留在 verifying(代码
   * 确实已提交,不能假装 failed 也不能假装完成),但从此 retry 放行、
   * 页面亮牌子——人办完外部的事点「重跑续推」,机器接着干。 */
  private markVerificationStalled(
    task: TaskState,
    reason: string,
    cls: StallClass,
  ): void {
    clearTimeout(task.deliveryRecoveryDeadlineTimer);
    task.deliveryRecoveryDeadlineTimer = undefined;
    reason = reason.replace(/[；;]\s*系统正在自动重试.*$/, "");
    const delivery = task.summary.delivery;
    if (delivery?.stalled === reason && delivery.stall_class === cls) {
      if (delivery.skipped) {
        delete delivery.skipped;
        this.persist(task);
      }
      return; // 同原因不重复通知，但新原因必须能覆盖旧诊断。
    }
    task.summary.status = "verifying";
    task.summary.detail = stallDetail(reason);
    task.summary.delivery = {
      ...delivery,
      ...stallWrite(delivery?.mr_state, reason, cls),
      skipped: undefined,
    };
    this.persist(task);
    this.notifyVerificationStalled(task, reason, cls);
  }

  /** 每一次停摆都得有人知道。原来只调 notifyRepairStopped,而它在没有修复
   * 环时直接返回——24 处停摆里多数没有修复环,于是页面亮牌子、手机没动静
   * (2026-09-06 盘账)。修复环的停摆仍走原措辞;其余按类别说清该干什么。
   * 幂等键带原因摘要:人重试后同类别换了原因再停,要再喊一次。 */
  private notifyVerificationStalled(
    task: TaskState,
    reason: string,
    cls: StallClass,
  ): void {
    if (task.summary.delivery?.loop) {
      this.notifyRepairStopped(task);
      return;
    }
    const { notifier } = this.options;
    const account = task.summary.luban_account;
    if (!notifier || !account) return;
    const notice = stallNotice(reason, cls);
    this.bypass(task, "停摆通知", notifier.notifyOutcome({
      taskId: task.summary.id,
      account,
      status: notice.status,
      summary: notice.summary,
      link: personalTaskLink(
        this.notificationLinkBase(), account, task.summary.id),
    }));
  }

  /** 挂起=先自愈再说:排一次带预算的重试;预算到了就停下喊人。
   * 停摆之后不再自动重排——人点了「重跑续推」才重新开表。 */
  private holdWithRecovery(
    task: TaskState,
    reason: string,
    epoch: number,
  ): void {
    if (task.summary.delivery?.stalled) {
      // 停摆后不再改动用户可见原因：迟到的在途尝试不能把“需要你介入”
      // 盖成一次普通失败，等人点「重跑续推」再重新开表。
      return;
    }
    const deadline = this.verificationDeadline(task);
    this.holdExternalVerification(task, reason);
    if (Date.now() >= deadline) {
      this.markVerificationStalled(task, reason, "infrastructure");
      return;
    }
    this.scheduleDeliveryRecovery(task, epoch);
  }

  /** 交付侧的带预算重试(推送/MR/流水线触发失败走这条)。
   *
   * 对表由这条循环自己拿着,不能指望 tryDeliver:内核停在 end 时它
   * 的 catch 根本不挂起(那是 external_verify 才走的分支),于是只会
   * 试一次就散——测试逮住过。 */
  private scheduleDeliveryRecovery(task: TaskState, epoch: number): void {
    // 到期检查独立于请求返回；发件箱损坏仍沿用原来的持续探测策略。
    if (!this.reviewReplyOutboxStalled(task)) {
      const deadline = this.verificationDeadline(task);
      const expected = task.summary.delivery?.verify_deadline;
      clearTimeout(task.deliveryRecoveryDeadlineTimer);
      task.deliveryRecoveryDeadlineTimer = setTimeout(() => {
        task.deliveryRecoveryDeadlineTimer = undefined;
        if (this.current(task, epoch) && task.summary.status === "verifying"
            && task.summary.delivery?.verify_deadline === expected
            && !task.summary.delivery?.stalled && !this.reviewReplyOutboxStalled(task)
            && task.summary.delivery?.pipeline !== "running") {
          this.markVerificationStalled(task, this.stallReason(task), "infrastructure");
        }
      }, Math.max(0, deadline - Date.now()));
      task.deliveryRecoveryDeadlineTimer.unref();
    }
    if (task.deliveryRecoveryActive) return;
    task.deliveryRecoveryActive = true;
    const delay = task.recoveryGateRetry?.epoch === epoch
      ? Math.max(0, task.recoveryGateRetry.nextAt - Date.now())
      : recoveryDelayMs(this.options.settings?.runtime() ?? {}, this.options.delivery);
    const timer = setTimeout(() => {
      task.deliveryRecoveryActive = false;
      this.bypass(task, "交付自愈重试", this.runDeliveryRecovery(task, epoch));
    }, delay);
    timer.unref();
  }

  private async runDeliveryRecovery(
    task: TaskState,
    epoch: number,
  ): Promise<void> {
    if (!this.recoveryStillNeeded(task, epoch)) return;
    if (this.reviewReplyOutboxStalled(task)) {
      const readable = await this.flushReviewReplyOutbox(task);
      if (!readable || this.reviewReplyOutboxStalled(task)) {
        // 账本损坏不是一次性网络抖动，也不受普通验证超时预算限制；
        // 管理员可原地修复，服务在同一进程持续探测并自动续接。
        this.scheduleDeliveryRecovery(task, epoch);
        return;
      }
      if (this.current(task, epoch)
          && task.summary.status === "verifying") {
        await this.tryDeliver(task, epoch);
      }
      return;
    }
    // 内核恢复后，结果已齐就直接登记。缺失或可补正时，把具体问题交回修复会话。
    if (heldForKernelUnavailable(task.summary.delivery?.waiting_on)) {
      const failure = this.recordActiveFeedbackResult(task);
      if (failure) {
        // 分类只有一处(deliveryFailure),出路只有一张表(deliveryRecovery),
        // 这里只负责执行。截止惰性取:只有"重放有意义"才该开表,派单/停摆
        // 的路上开了表会留到下一轮验证里白吃预算。
        const route = routeReceiptFailure(failure, Date.now(),
          () => this.verificationDeadline(task));
        if (route.kind === "hold") {
          this.holdExternalVerification(task, failure);
          this.scheduleDeliveryRecovery(task, epoch);
        } else if (route.kind === "dispatch" || route.kind === "repair") {
          const batch = this.activeFeedbackResult(task);
          if (batch && this.claimFeedbackReceiptRepair(task, batch.batchId, failure)) {
            this.enqueueRepair(task, this.feedbackReceiptRepairPrompt(failure),
              "正在接续已有现场并补齐逐条反馈回执");
          } else {
            this.markVerificationStalled(task, failure,
              route.kind === "dispatch" ? "evidence_missing" : "evidence_invalid");
          }
        } else {
          this.markVerificationStalled(task, failure, route.stall_class);
        }
        return;
      }
      if (task.pendingOwnerMessages?.length) {
        task.pendingMainSteers = [...new Set([...(task.pendingMainSteers ?? []), ...ownerMessagesForRecovery(task)])];
        this.queueMainSession(task, "反馈结果已恢复，继续当前任务");
        return;
      }
    }
    if (Date.now() >= this.verificationDeadline(task)) {
      this.markVerificationStalled(task, this.stallReason(task), "infrastructure");
      return;
    }
    if (task.recoveryGateRetry?.epoch === epoch && Date.now() < task.recoveryGateRetry.nextAt) {
      this.scheduleDeliveryRecovery(task, epoch);
      return;
    }
    await this.tryDeliver(task, epoch);
    if (!this.recoveryStillNeeded(task, epoch)) return;
    if (Date.now() >= this.verificationDeadline(task)) {
      this.markVerificationStalled(task, this.stallReason(task), "infrastructure");
      return;
    }
    this.scheduleDeliveryRecovery(task, epoch);
  }

  /** 停摆要说当前病因；成功接续与明确的新停摆会清除旧 skipped。 */
  private stallReason(task: TaskState): string {
    return stallReasonOf(task.summary.delivery, task.summary.detail);
  }

  /** 还该不该我管:别人在盯的(流水线轮询、证据核销重试)让它盯,
   * 已经走出验证中或已如实停摆的收手——两条自愈链不许互相踩。 */
  private recoveryStillNeeded(task: TaskState, epoch: number): boolean {
    const current = this.current(task, epoch);
    const stalled = Boolean(task.summary.delivery?.stalled);
    return stillNeedsRecovery({
      current,
      status: task.summary.status,
      stalled,
      outboxStalled: current && task.summary.status === "verifying"
        && stalled && this.reviewReplyOutboxStalled(task),
      pipeline: task.summary.delivery?.pipeline,
      evidenceRetryActive: Boolean(task.evidenceRetryActive),
      repairEvidenceRetryActive: Boolean(task.repairEvidenceRetryActive),
    });
  }

  /** INCOMPLETE / STALE / 登记抖动都是宿主等待，不得把 Agent 催回来
   * “补证据”。同 SHA 只刷新平台事实并重做内核 record；仅 STALE（本地
   * HEAD 已变化）回 tryDeliver，让宿主推新 HEAD 并启动对应的新流水线。
   * timer unref，不吊住进程；重启由 recover 的 verifying+success 分支
   * 重新挂起。 */
  private schedulePipelineEvidenceRetry(
    task: TaskState,
    sha: string,
    epoch: number,
    stale: boolean,
  ): void {
    const scope = publicationScope(task.summary);
    const stillCurrent = () => {
      const delivery = task.summary.delivery;
      return !verificationIsObservationOnly(task) && samePublication(scope, publicationScope(task.summary))
        && !delivery?.stalled && (!delivery?.git_push || delivery.git_push.sha === sha)
        && evidenceRetryStillValid({
          current: this.current(task, epoch),
          status: task.summary.status,
          sha: delivery?.sha,
          expectedSha: sha,
          pipeline: delivery?.pipeline,
          stale,
        });
    };
    if (!stillCurrent()) return;
    const before = task.summary.delivery?.verify_deadline;
    const pending = task.evidenceRetryActive;
    if (pending?.sha === sha && samePublication(pending.scope, scope) && pending.epoch === epoch
        && pending.deadline === before && pending.stale === stale) return;
    clearTimeout(pending?.timer);
    task.evidenceRetryActive = undefined;
    const deadline = this.verificationDeadline(task);
    const expected = task.summary.delivery?.verify_deadline;
    const canRetry = () => {
      if (!stillCurrent() || task.summary.delivery?.verify_deadline !== expected) return false;
      if (Date.now() < deadline) return true;
      this.markVerificationStalled(task, this.stallReason(task), "evidence_missing");
      return false;
    };
    if (!canRetry()) return;
    if (before !== expected) this.persist(task);
    const delay = Math.min(deadline - Date.now(), recoveryDelayMs(
      this.options.settings?.runtime() ?? {}, this.options.delivery));
    const timer = setTimeout(() => {
      if (task.evidenceRetryActive?.timer !== timer) return;
      task.evidenceRetryActive = undefined;
      if (!canRetry()) return;
      this.bypass(task, "流水线证据自动重试", stale
        ? this.tryDeliver(task, epoch)
        : this.retryPipelineEvidence(task, sha, epoch, deadline, canRetry));
    }, delay);
    timer.unref();
    task.evidenceRetryActive = { scope, sha, epoch, deadline: expected, stale, timer };
  }

  /** 重新登记前，按正常监听的规则读取本次提交的最新流水线。 */
  private async retryPipelineEvidence(
    task: TaskState,
    sha: string,
    epoch: number,
    deadline: number,
    canRetry: () => boolean,
  ): Promise<void> {
    const platformUrl = this.effectivePlatformUrl();
    const unchanged = unchangedPipelineFacts(task.summary);
    const stillReadingSameRun = () => unchanged() && canRetry();
    let observation: Awaited<ReturnType<typeof readTaskPipelineRun>>;
    try {
      if (!platformUrl) throw new Error("尚未配置流水线平台");
      observation = await readTaskPipelineRun({
        platformUrl, sha, repo: task.summary.repo_url ?? this.effectiveDefaultRepo(),
        mr: deliveryMrIid(task.summary.delivery),
        credential: this.options.gitCredential?.(task.summary.luban_account),
        timeoutMs: Math.min(30_000, deadline - Date.now()),
      });
    } catch (error) {
      if (!stillReadingSameRun()) return;
      this.options.log?.(`任务 ${task.summary.id} 刷新流水线结果失败，将在原期限内重试：${String(error)}`);
      this.schedulePipelineEvidenceRetry(task, sha, epoch, false);
      return;
    }
    if (!stillReadingSameRun()) return;
    const run = reconcilePublicationRun(task.summary, observation.run, observation.observeOnly);
    task.summary.delivery = { ...task.summary.delivery, ...pipelineObservation(task.summary.delivery, run), skipped: undefined };
    if (!run || run.status === "running") {
      this.persist(task);
      this.bypass(task, "流水线轮询", this.pollPipeline(task, epoch));
      return;
    }
    await this.pipelineVerdict(task, sha, run.status, run.log ?? "", run.checks, epoch,
      run.status === "success" ? { deadline, canRetry } : undefined);
  }

  /** 读取真正准备传输的 Git 提交。git push 只传 HEAD 可达对象，工作区
   * 的未提交/未跟踪文件不会进入远端；PASS 因此只绑定 SHA，不再用
   * `git status` 把编译产物误当成 push 阻断条件。 */
  private async prePushRevision(task: TaskState): Promise<PrePushRevision> {
    if (!task.cwd) throw new Error("任务没有代码工作区，不能执行 Build-Fix");
    const head = await runSafeWorktreeGitAsync(
      task.cwd, ["rev-parse", "--verify", "HEAD"], { timeoutMs: 30_000 });
    const sha = String(head.stdout ?? "").trim();
    if (head.status !== 0 || !sha) {
      throw new Error(`Build-Fix 读取 HEAD 失败: ${String(head.stderr ?? "")}`);
    }
    return {
      sha,
      workspace_fingerprint: createHash("sha256")
        .update(sha).digest("hex"),
    };
  }

  /** 只审计本任务相对定格基线、且远端尚不存在的提交。冲突修复会把
   * origin/目标分支合进 HEAD；这些二亲历史已经在远端，不是本任务新
   * 推送的对象，不能因为它们沿用旧标题规范就误拦当前交付。 */
  private async taskCommitSubjects(
    task: TaskState,
    head: string,
  ): Promise<CommitSubjectRecord[]> {
    if (!task.cwd) throw new CommitMessagePolicyError("任务代码现场不可用，无法检查提交说明");
    const range = await this.taskUnpushedRevisionArgs(task, head);
    const result = await runSafeWorktreeGitAsync(task.cwd, [
      "log", "--format=%H%x09%s", ...range,
    ], { timeoutMs: 30_000 });
    if (result.status !== 0) {
      throw new CommitMessagePolicyError(
        `读取待推送提交说明失败：${String(
          result.stderr || result.error || "未知 Git 错误").trim().slice(0, 240)}`,
      );
    }
    return String(result.stdout ?? "").split("\n").flatMap((line) => {
      const separator = line.indexOf("\t");
      if (separator <= 0) return [];
      const sha = line.slice(0, separator).trim();
      const subject = line.slice(separator + 1).trim();
      return sha && subject ? [{ sha, subject }] : [];
    });
  }

  private async taskUnpushedRevisionArgs(
    task: TaskState,
    head: string,
  ): Promise<string[]> {
    if (!task.cwd) throw new CommitMessagePolicyError("任务代码现场不可用，无法检查提交说明");
    const snapshot = await deliveryChangeSnapshot(task.cwd);
    const baseline = await frozenTaskBaseline(task.cwd) ?? snapshot?.baseline;
    const range = baseline ? [`${baseline}..${head}`, "--not", "--remotes"] : [head, "--not", "--remotes"];
    // 宿主从临时传输仓推送，不会刷新本工作区 refs/remotes；已发布祖先
    // 以核验过的收据排除。仍保留 --remotes，避免改写合并进来的远端历史。
    const published = task.summary.delivery?.git_push?.sha;
    if (published && /^[0-9a-f]{40,64}$/i.test(published)) {
      const object = await runSafeWorktreeGitAsync(task.cwd,
        ["cat-file", "-e", `${published}^{commit}`], { timeoutMs: 30_000 });
      if (object.status === 0) range.push(published);
    }
    return range;
  }

  private async invalidTaskCommitSubjects(
    task: TaskState,
    head: string,
  ): Promise<CommitSubjectRecord[]> {
    return (await this.taskCommitSubjects(task, head))
      .filter((commit) => !validTaskCommitSubject(commit.subject));
  }

  private commitPolicyFailure(
    task: TaskState,
    detail: string,
  ): "blocked" {
    task.summary.delivery = { ...task.summary.delivery, skipped: detail };
    // 工作区缺失、提交策略不合:都是配置/契约问题,重试结果不变。
    this.markVerificationStalled(task, detail, "contract");
    this.options.log?.(`任务 ${task.summary.id} ${detail}`);
    return "blocked";
  }

  /**
   * 不用 rebase/cherry-pick 重放补丁，而是按原 commit 的 tree、父关系、
   * 作者和时间直接重建尚未推送的对象。这样中间提交改标题时，后续提交
   * 只因父 SHA 变化而重建，代码内容不会再经历一次可能冲突的 patch apply。
   * 最终 ref 只在全部对象生成、标题复核和 HEAD tree 对拍成功后原子移动。
   */
  private async rewriteUnpushedCommitMessages(
    task: TaskState,
    before: PrePushRevision,
    invalid: CommitSubjectRecord[],
  ): Promise<{ after: PrePushRevision; repaired: string[]; tree: string }> {
    const cwd = task.cwd;
    if (!cwd) throw new CommitMessagePolicyError("任务代码现场不可用，无法修正提交说明");
    try {
      return await rewriteTaskCommitGraph({
        cwd, before: before.sha, invalid, ticket: task.summary.ticket ?? task.summary.id,
        revisionArgs: head => this.taskUnpushedRevisionArgs(task, head),
        invalidSubjects: head => this.invalidTaskCommitSubjects(task, head),
        readRevision: () => this.prePushRevision(task),
        log: this.options.log,
      });
    } finally { this.repairTaskGitOwnership(task, cwd); }
  }

  /**
   * Build-Fix/旧版本 Cloud 若把任意尚未推送提交写成 `fix: ...`，宿主
   * 机械重建未推送 commit 图；不重放代码补丁，最终 tree 必须完全一致。
   * 真正 push 前仍会再次审计，远端已存在的历史永远不改写。
   */
  private async ensureCommitMessagePolicy(
    task: TaskState,
  ): Promise<"ok" | "repaired" | "blocked"> {
    if (!task.cwd) return this.commitPolicyFailure(
      task, "提交说明检查失败：任务代码现场不可用");
    const before = await this.prePushRevision(task);
    // 该版本已由宿主核验推送，不再因历史标题阻断 MR/流水线结果收口。
    if (task.summary.delivery?.git_push?.sha === before.sha) return "ok";
    let invalid: CommitSubjectRecord[];
    try {
      invalid = await this.invalidTaskCommitSubjects(task, before.sha);
    } catch (error) {
      return this.commitPolicyFailure(task,
        error instanceof Error ? error.message : String(error));
    }
    if (!invalid.length) return "ok";
    // 只用旧 commit 的 tree 重建对象并 update-ref；不读索引来生成提交。
    // 暂存内容原样保留，不应因无关本地改动阻断提交说明的机械修正。
    let rewrite: { after: PrePushRevision; repaired: string[]; tree: string };
    try {
      rewrite = await this.rewriteUnpushedCommitMessages(task, before, invalid);
    } catch (error) {
      return this.commitPolicyFailure(task,
        error instanceof Error ? error.message : String(error));
    }
    const { after, repaired, tree } = rewrite;

    const now = new Date().toISOString();
    const prepush = task.summary.delivery?.prepush;
    if (prepush && ["passed", "user_skipped"].includes(prepush.state)
        && sameRevision(prepush, before)) {
      this.setPrePushState(task,
        rebindEquivalentPrePushRevision(prepush, before, after, now));
    }
    if (task.summary.delivery?.last_reviewed_head === before.sha) {
      task.summary.delivery.last_reviewed_head = after.sha;
    }
    if (task.summary.delivery) {
      task.summary.delivery.stalled = undefined;
      task.summary.delivery.stall_class = undefined;
      task.summary.delivery.waiting_on = undefined;
      task.summary.delivery.skipped = undefined;
    }
    task.summary.detail = `已自动修正 ${repaired.length} 条尚未推送的提交说明；`
      + "代码内容未变，继续交付";
    this.persist(task);
    this.options.log?.(`任务 ${task.summary.id} 提交说明已机械修正：${repaired.join("；")}；`
      + `HEAD ${before.sha.slice(0, 12)} → ${after.sha.slice(0, 12)}；tree=${tree}`);
    return "repaired";
  }

  /** 脏路径清单(空数组=clean)。为什么要路径不只要布尔(2026-08-25
   * 私有网络事故复盘):构建在同挂载工作区里落产物时,"工作区仍有未提交
   * 业务改动"这句既没告诉模型该核对什么,也没告诉人有哪些本地现场,
   * 每一轮验证都在同一处失败还说不出原因。git 读不到时返回哨兵行——
   * 判 dirty 并把原因说出来,不许把"读不到"伪装成"干净"。 */
  private async prePushDirtyPaths(task: TaskState, cwd = task.cwd): Promise<string[]> {
    if (!cwd) return ["(任务没有代码工作区)"];
    const status = await runSafeWorktreeGitAsync(
      cwd, [
        "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--", ".",
        // 隔离的 Git 视图不读取仓库的 info/exclude，显式沿用平台的本地文件范围。
        ...FLOW_RUNTIME_LOCAL_EXCLUDES.map(path =>
          `:(exclude)${path.endsWith("/") ? `${path}**` : path}`),
        ":(exclude).mae-flow-*",
        ...AGENT_PLATFORM_PATHSPECS,
      ], { timeoutMs: 30_000 });
    if (status.status !== 0) {
      return [`(git status 读取失败: ${
        String(status.stderr ?? status.error ?? "").trim().slice(0, 200)})`];
    }
    return String(status.stdout ?? "").split("\0")
      .filter(Boolean).map((line) => line.slice(3));
  }

  private setPrePushState(
    task: TaskState,
    state: PrePushVerificationState,
  ): void {
    task.summary.delivery = { ...task.summary.delivery, prepush: state };
  }

  /** 领域状态说“准备中”不等于进程还活着。页面和投影只通过这里读取
   * 当前 serve 的真实所有权，绝不再拿持久化阶段猜 runner/容器活性。 */
  private prePushRuntime(task: TaskState): {
    state: PrePushRuntimeState;
    message: string;
  } {
    const prepush = task.summary.delivery?.prepush;
    if (!prepush) return { state: "idle", message: "尚未开始 Build-Fix" };
    if (task.prepushActive) {
      return { state: "running", message: "当前服务正在执行这轮 Build-Fix" };
    }
    if (task.prepushRecoveryActive) {
      return { state: "recovering", message: "服务正在恢复上次中断的 Build-Fix" };
    }
    if (["passed", "user_skipped"].includes(prepush.state)) {
      return { state: "idle", message: "Build-Fix 已经收口" };
    }
    if (["blocked", "environment_error"].includes(prepush.state)
        || prepush.state === "repairing"
        || ["paused", "pausing", "canceled"].includes(task.summary.status)
        || Boolean(task.summary.delivery?.stalled)) {
      return { state: "stopped", message: "当前服务没有运行这轮 Build-Fix" };
    }
    return {
      state: "interrupted",
      message: "上次 Build-Fix 已经中断，当前服务没有对应的执行会话",
    };
  }

  /** Build-Fix 已被当前进程接回时，旧 loop.halted/exhausted 就不再是
   * 当前事实。只恢复机器状态并清掉旧诊断；人工复检标记与批注 ID 原样
   * 保留，后续仍须意见作者逐条确认。 */
  private markBuildFixResuming(task: TaskState): boolean {
    const delivery = task.summary.delivery;
    if (!delivery) return false;
    let changed = false;
    const staleKeys = [
      "stalled", "stall_class", "waiting_on", "skipped", "verify_deadline",
    ] as const;
    for (const key of staleKeys) {
      if (delivery[key] !== undefined) {
        delete delivery[key];
        changed = true;
      }
    }
    const loop = delivery.loop;
    if (loop && ["halted", "exhausted"].includes(loop.state)) {
      loop.state = "verifying";
      loop.diagnosis = undefined;
      changed = true;
    }
    return changed;
  }

  /** 恢复前置条件坏了必须把 preparing 收成明确环境异常。继续保留一个
   * 没有 owner 的“准备中”，页面和运维都会被同一份假活性误导。 */
  private failPendingPrePush(task: TaskState, reason: string): void {
    const prepush = task.summary.delivery?.prepush;
    if (!prepush || ["passed", "user_skipped", "blocked", "environment_error"]
      .includes(prepush.state)) return;
    const message = `Build-Fix 无法恢复：${reason}`;
    this.setPrePushState(task, failPrePushEnvironment(
      prepush, new Date().toISOString(), message));
    task.summary.status = "failed";
    task.summary.detail = message;
    delete task.summary.completed_at;
    this.persist(task);
  }

  /** 启动期对账独立 prepush。旧容器已经由 serve 的 ownership 清扫收口，
   * 这里只重建业务 attempt；绝不尝试把新进程接到旧 driver/container。 */
  private reconcileInterruptedPrePush(
    task: TaskState,
  ): "none" | "scheduled" | "blocked" {
    const delivery = task.summary.delivery;
    const prepush = delivery?.prepush;
    if (!prepush || ["passed", "user_skipped", "blocked", "environment_error"]
      .includes(prepush.state)) return "none";
    // 宿主操作可能已经把这一 SHA 真实推到远端。此时本地 Build-Fix
    // 已失去“push 前验证”的时序意义，恢复应接着核对权威流水线，不能
    // 因旧 preparing 快照再次启动验证。远端收据只豁免同一个 SHA。
    // 已推送版本由常规交付核对 HEAD；新提交也不会自动补跑 Build-Fix。
    if (delivery?.git_push?.sha) return "none";
    if (delivery?.pipeline === "running"
        || (delivery?.pipeline === "success" && delivery.sha)
        || delivery?.evidence_gap) return "none";
    if (["paused", "pausing", "waiting_for_human", "canceled", "await_merge"]
      .includes(task.summary.status) || delivery?.stalled) return "none";

    // active_attempt 是上一进程留下的确凿中断证据；没有 attempt 的
    // preparing 也可能是进程死在恢复过渡窗口，活动交付态同样要接回。
    const canRestartUnownedStage = Boolean(this.options.prepush?.enabled && task.cwd);
    const interrupted = Boolean(prepush.active_attempt)
      || (canRestartUnownedStage && prepush.state === "preparing"
        && ["running", "queued", "verifying", "completed", "failed"]
          .includes(task.summary.status))
      || (canRestartUnownedStage && prepush.state === "repairing"
        && ["running", "queued", "verifying", "completed"]
          .includes(task.summary.status));
    if (!interrupted) return "none";
    if (!this.options.prepush?.enabled) {
      this.failPendingPrePush(task, "当前部署未启用 Build-Fix 能力");
      return "blocked";
    }
    if (!task.cwd || !existsSync(task.cwd)) {
      this.failPendingPrePush(task, "代码现场不存在或尚未挂载");
      return "blocked";
    }
    if (task.prepushRecoveryActive || task.prepushActive) return "scheduled";

    task.prepushRecoveryActive = true;
    task.summary.status = "verifying";
    task.summary.detail = "服务重启，正在恢复未完成的 Build-Fix";
    this.markBuildFixResuming(task);
    delete task.summary.completed_at;
    this.persist(task);
    const epoch = task.controlEpoch;
    const work = this.resumePrePushVerification(task, epoch).finally(() => {
      task.prepushRecoveryActive = false;
      this.bypass(task, "Build-Fix 活性投影",
        this.options.projection?.upsertTask(this.project(task)));
    });
    this.bypass(task, "Build-Fix 恢复", work);
    return "scheduled";
  }

  private prePushDomainReport(result: PrePushRunResult): PrePushReport {
    const failed = result.status === "infrastructure_failure"
      ? "infrastructure_failure" as const : "code_failure" as const;
    const map = (check: PrePushAgentReport["compile"]) => ({
      outcome: check.status === "passed"
        ? "passed" as const
        : check.status === "failed"
          ? failed
          : result.status === "infrastructure_failure"
            ? "infrastructure_failure" as const
            : "not_run" as const,
      ...(check.summary ? { message: check.summary } : {}),
    });
    if (result.report) {
      return {
        compile: map(result.report.compile),
        unit_test: map(result.report.unit_test),
      };
    }
    if (result.status === "passed") {
      return {
        compile: { outcome: "passed", message: result.message },
        unit_test: { outcome: "passed", message: result.message },
      };
    }
    return {
      compile: { outcome: failed, message: result.message },
      unit_test: { outcome: "not_run", message: result.message },
    };
  }

  /** 默认执行器：与普通编码会话使用同一模型、工作区和显式 Skill，
   * 但不创建 KernelHost、不挂 hostHooks，也不提供人工问答工具。 */
  private async runCloudPrePushAgent(
    task: TaskState,
    request: PrePushRunRequest,
    epoch: number,
    attemptId: string,
  ): Promise<PrePushRunResult> {
    if (!task.cwd) throw new Error("Build-Fix 缺少代码工作区");
    if (task.driver) throw new Error("已有 Agent 会话在运行，不能启动 Build-Fix");
    // 平台目录继续本地忽略；同时清理旧版本按文件勾选写入的永久 ignore。
    this.registerAgentPlatformLocalExcludes(task.cwd, [], task);
    this.refreshOwnerInputs(task);
    const isolation = this.options.isolation;
    if (!isolation) {
      throw new Error(
        "Build-Fix 必须在任务容器中执行；当前未配置隔离镜像，"
        + "已拒绝回退宿主机",
      );
    }
    const profile = detectPrePushBuildProfile(task.cwd);
    const executionBudget = resolvePrePushExecutionBudget(profile, {
      attemptTimeoutMs: this.options.prepush?.attemptTimeoutMs,
      buildCommandTimeoutMs: this.options.prepush?.buildCommandTimeoutMs,
    });

    // 换 Build-Fix 容器前停净预热，等待已发起的容器重建落定。
    await abortAuxiliarySessions(task);
    await task.containerReopen?.catch(() => undefined);
    if (interruptWarmupReceipt(task.summary.baseline_build)) this.persist(task);
    const previousContainer = task.container;
    if (previousContainer) {
      await previousContainer.stop();
      if (task.container === previousContainer) task.container = undefined;
    }
    if (!this.current(task, epoch)) {
      throw new Error("任务已停止，拒绝启动 Build-Fix 容器");
    }

    const agentDir = join(task.summary.workspace, "pi-agent");
    mkdirSync(agentDir, { recursive: true });
    this.hardenAgentGitBoundary(agentDir, task.cwd, task);
    // build-notes 的目录由宿主预建:安全层只放行那一个文件,mkdir
    // .mae-flow-work 本身会被拦——使命让写、闸不让建目录,Agent 没出路。
    mkdirSync(join(task.cwd, ".mae-flow-work"), { recursive: true });
    const modelBundle = this.sessionModels(task);
    writeFileSync(join(agentDir, "models.json"),
      JSON.stringify(modelBundle.json));

    let repositorySkillPaths: string[] = [];
    let repositorySkillResources: Array<KnowledgeResourceRef & {
      actual_path: string;
    }> = [];
    const activeRepository = task.summary.repo_url ?? this.effectiveDefaultRepo();
    if (activeRepository) {
      const materialized = materializeRepositorySkills({
        selected: task.summary.repository_skills,
        bindings: [{ repository: activeRepository, workspace: task.cwd }],
        snapshotRoot: join(task.cwd, ".mae-flow-work", "repository-skills"),
        reservedNames: hostSkillNames(this.options.dataDir),
        blockedPaths: readResourceBlocks(this.options.dataDir),
      });
      this.freezeRepositoryNativeSkills(task, materialized);
      repositorySkillPaths = materialized.paths;
      repositorySkillResources = materialized.entries.map(({ path, skill }) => ({
        id: skill.id,
        kind: "skill" as const,
        name: skill.name,
        path: skill.relative_path,
        repository: skill.repository,
        description: skill.description,
        digest: skill.digest,
        selected: true,
        actual_path: path,
      }));
      for (const warning of materialized.warnings) {
        this.options.log?.(
          `[prepush-skill] 任务 ${task.summary.id}: ${warning}`);
      }
    }

    const runRoot = join(
      task.summary.workspace, "prepush",
      `round-${request.round}-${request.sha.slice(0, 12)}`);
    mkdirSync(runRoot, { recursive: true });
    const eventLog = new EventLog(join(runRoot, "events.jsonl"));
    const transcript = new TranscriptStore(
      join(runRoot, "transcript.jsonl"), "main");
    const instance = taskContainerInstance(this.options.dataDir).namePrefix;
    const attempt = `r${request.round}-${request.sha.slice(0, 12)}`
      .replace(/[^a-zA-Z0-9_.-]/g, "-");
    const mounts = await this.taskContainerMounts(task, isolation.volumes ?? []);
    const container = this.createTaskContainer({
      image: isolation.image,
      workspace: task.cwd,
      // 名字按任务稳定：进程死在 attempt 中间，下一次启动/恢复会先
      // ownership 复验并清掉同名残留；round/SHA 只进 label 与收据。
      name: `mfc-${instance}-${task.summary.id}-prepush`,
      log: this.options.log,
      volumes: [...mounts.volumes, ...taskReadOnlyContainerMounts(task.summary, task.cwd, false)],
      limits: {
        memory: isolation.memory,
        cpus: isolation.cpus,
        user: isolation.user,
        pidsLimit: isolation.pidsLimit,
      },
      options: {
        labels: {
          ...(isolation.labels ?? {}),
          "com.mae-flow-cloud.task": task.summary.id,
          "com.mae-flow-cloud.role": "prepush",
          "com.mae-flow-cloud.prepush-round": String(request.round),
          "com.mae-flow-cloud.sha": request.sha,
        },
        readOnlyRoot: isolation.readOnlyRoot,
        tmpfsHome: isolation.tmpfsHome,
        tmpfsTmp: isolation.tmpfsTmp,
        network: isolation.network,
        environment: mounts.environment,
        forwardEnvironment: isolation.forwardEnvironment,
        stopGraceSeconds: isolation.stopGraceSeconds,
        managementTimeoutMs: isolation.managementTimeoutMs,
      },
    });
    task.container = container;
    const abortController = new AbortController();
    task.prepushAbort = abortController;
    let infrastructureFailure = "";
    let resolveInfrastructure!: () => void;
    const infrastructureFailed = new Promise<void>((resolveFailure) => {
      resolveInfrastructure = resolveFailure;
    });
    const failInfrastructure = (detail: string) => {
      if (infrastructureFailure) return;
      infrastructureFailure = detail;
      resolveInfrastructure();
      // 先发布结构化失败再中止容器；waitForTurn 即使同时收到 interrupted，
      // 也会以下面的 infrastructureFailure 事实为准。
      abortController.abort();
    };
    const interrupted = new Promise<Outcome>((resolve) => {
      const finish = () => resolve({
        status: "session_ended",
        reason: "prepush_interrupted",
        detail: "Build-Fix 已由任务控制操作终止",
      });
      if (abortController.signal.aborted) finish();
      else abortController.signal.addEventListener("abort", finish, { once: true });
    });
    const commands = new PrePushCommands();
    const waitForTurn = (turn: Promise<Outcome>) =>
      Promise.race([
        turn.then(async (outcome) => {
          await commands.drain();
          return outcome;
        }),
        interrupted,
        infrastructureFailed.then((): Outcome => ({
          status: "session_ended",
          reason: "prepush_infrastructure_failure",
          detail: infrastructureFailure,
        })),
      ]);
    let driver: CloudSession | undefined;
    const attemptTimeoutMs = executionBudget.attemptTimeoutMs;
    const attemptTimer = setTimeout(() => failInfrastructure(
      `Build-Fix 超过 ${Math.ceil(attemptTimeoutMs / 60_000)} 分钟，已终止本轮`,
    ), attemptTimeoutMs);
    attemptTimer.unref?.();
    const repeatGuard = new PrePushCommandRepeatGuard();
    // Edit/Write 会改变尚未 commit 的源码，HEAD tree 暂时看不出来；用本轮
    // mutationGeneration 补上。使命已经禁止用 shell 文本替换伪装修改，
    // Bash 修改最终 commit 后 tree 也会自然变化。
    let mutationGeneration = 0;
    const noteMutation = (path: string) => { if (!/(?:^|[\\/])\.mae-flow-work(?:[\\/]|$)/.test(path)) mutationGeneration += 1; };
    const codeContentIdentity = async (): Promise<string> => {
      // 护栏自己的版本探针不能占用容器执行通道：容器故障/超时应该精确
      // 归到用户真正发出的构建命令，而不是先打中一条额外的内部命令。
      const read = await runSafeWorktreeGitAsync(task.cwd!, [
        "rev-parse", "--verify", "HEAD^{tree}",
      ], { timeoutMs: 15_000 });
      const tree = read.status === 0 ? String(read.stdout ?? "").trim() : "";
      return `${tree || "tree-unavailable"}:${mutationGeneration}`;
    };
    const withExecution = (result: PrePushRunResult): PrePushRunResult => {
      const metadata = container.metadata;
      if (!metadata) return result;
      const execution: PrePushExecutionAttestation = {
        schema: PRE_PUSH_EXECUTION_SCHEMA,
        attempt_id: attemptId,
        sha: result.sha,
        container_id: metadata.containerId,
        image_reference: metadata.imageReference,
        image_id: metadata.imageId,
        image_digest: metadata.imageDigest,
        network: metadata.network,
        read_only_root: metadata.readOnlyRoot,
        pids_limit: metadata.pidsLimit,
        ...(metadata.memoryBytes !== undefined
          ? { memory_bytes: metadata.memoryBytes } : {}),
        ...(metadata.nanoCpus !== undefined
          ? { nano_cpus: metadata.nanoCpus } : {}),
        ...(metadata.user ? { user: metadata.user } : {}),
        ...(metadata.startedAt ? { started_at: metadata.startedAt } : {}),
        mount_destinations: metadata.mounts.map((mount) => mount.destination),
      };
      return { ...result, execution };
    };
    try {
      await container.start();
      if (!this.current(task, epoch)) {
        throw new Error("任务已停止，Build-Fix 容器不再执行命令");
      }
      // 先验证确定性的本地环境事实，再花模型额度。settings、Maven 实际
      // JDK、JVM cacerts、缓存或 C++ 拓扑不对时直接给出基础设施结论，
      // 不让 Agent curl 盲探几分钟后才猜到部署缺项。
      const preflightCommand = prePushEnvironmentCommand({
        profile,
        requireMavenSettings: hasContainerVolumeDestination(
          mounts.volumes,
          "/etc/mae-flow/maven/settings.xml",
        ),
      });
      let preflightOutput = "";
      const preflightRun = await container.exec(preflightCommand, task.cwd, {
        timeout: 45,
        signal: abortController.signal,
        onData: (chunk) => {
          preflightOutput = `${preflightOutput}${chunk.toString()}`.slice(-64 * 1024);
        },
      });
      const preflight = inspectPrePushEnvironment(
        preflightRun.exitCode,
        preflightOutput,
      );
      if (!preflight.ready) {
        this.options.log?.(
          `[prepush-environment] 任务 ${task.summary.id}: ${preflight.detail}`,
        );
        return withExecution({
          status: "infrastructure_failure",
          sha: (await this.prePushRevision(task)).sha,
          message: preflight.detail,
        });
      }
      try { await applyGitCommitIdentity(task.cwd, this.options.gitCredential?.(task.summary.luban_account)); }
      finally { this.repairTaskGitOwnership(task, task.cwd); }
      driver = await CloudSession.create({
        taskId: `${task.summary.id}:prepush:${request.round}`,
        agentEngine: this.taskAgentEngine(task),
        thinkingLevel: () => this.taskThinkingLevel(task),
        componentKnowledge: this.componentKnowledge(task),
        componentAnalysisContext: () => this.componentAnalysisContext(task),
        extraTools: [...(this.memoryTools(task)?.filter((tool: any) => tool.name === "knowledge") ?? []),
          ...createTaskContainerTools({ task: task.summary, cwd: task.cwd, analysis: false, assertActive: () => {
            if (abortController.signal.aborted) throw new TaskControlError("Build-Fix 已停止");
          }, container: async () => ({
            exec: (command, cwd, options) => commands.run(() => container.exec(command, cwd, {
              ...options, signal: abortController.signal, timeout: prePushCommandTimeoutSeconds(command, options.timeout, executionBudget),
            })),
          }) })],
        workspace: task.cwd,
        agentDir,
        additionalSystemInstructions: [COMMIT_CONTENT_GUIDANCE],
        repositoryResourceBlocks: () =>
          readResourceBlocks(this.options.dataDir),
        hostSkillsDir: taskHostSkillsDir(this.options.dataDir, task.summary),
        knowledgeModuleDataDir: this.options.dataDir,
        knowledgeContext: task.summary.host_skills_pinned ? undefined : {
          repositories: task.summary.repositories ?? [],
          technologies: [...new Set((task.summary.repository_profiles ?? [])
            .flatMap((profile) => profile.technologies))],
          businessModuleIds: (task.summary.business_modules ?? [])
            .map((module) => module.id),
        },
        repositorySkillPaths,
        repositorySkillResources,
        knowledgeTrace: this.knowledgeTrace(task, task.cwd),
        provider: modelBundle.choice?.provider ?? this.options.provider,
        model: modelBundle.choice?.model ?? this.options.model,
        eventLog,
        transcript,
        gate: new GateService({
          contract: createPrePushGateContract(this.options.contract),
          workspace: task.cwd,
          cwd: task.cwd,
          log: this.options.log,
          failClosed: Boolean(this.options.host),
        }),
        humanGate: task.humanGate,
        allowHumanQuestions: false,
        streamBashOutput: true,
        sessionId: `prepush-${request.round}`,
        currentStep: () => this.currentStepLabel(task),
        compactAnchor: () => `Build-Fix 任务: ${requirementContext(
          task.summary.requirement,
          task.summary.requirement_document,
          AGENT_REQUIREMENT_DOCUMENT,
        )}`,
        onTokenUsage: (sample) => this.recordTaskTokenUsage(task, sample),
        bashOperations: {
          exec: async (command, dir, execOptions) => {
            try {
              const fullSuite = fullSuiteCommandVerdict(command);
              if (fullSuite === "blocked") {
                execOptions.onData(Buffer.from(
                  "[Cloud] 已阻止全仓 UT：Build-Fix 只运行本次改动/失败直接影响的模块和用例。请改用 -pl/-Dtest、DT include、ctest -R 或对应测试框架的显式选择器；全量回归由远端流水线负责。\n",
                ));
                this.options.log?.(
                  `[prepush-targeted-ut] 任务 ${task.summary.id} 阻止全仓 UT: ${
                    prePushCommandIdentity(command).slice(0, 180)}`,
                );
                return { exitCode: 64 };
              }
              // C++/native:只提示不拦。定向能力因仓而异,平台没在真仓上
              // 验证过 DT include,硬拒会让整个仓跑不了 UT(代价不对等)。
              if (fullSuite === "advised") {
                execOptions.onData(Buffer.from(
                  "[Cloud] 提示：这条像是全仓 UT。C++/native 缩小范围首选进受影响子模块的目录再构建/跑 UT（mcde 的 mae-remote-build 就是这么做的）；已经在子目录里跑就忽略本提示。`-DDT_COV_INCLUDES` 未必存在，先在本仓核实再用，还可以用 `ctest -R` 或 runner 的 suite/case 过滤。确实没有可用的定向入口就照常执行，并在 summary 里写清为什么没能定向。\n",
                ));
                this.options.log?.(
                  `[prepush-targeted-ut] 任务 ${task.summary.id} 提示全仓 UT(放行): ${
                    prePushCommandIdentity(command).slice(0, 180)}`,
                );
              }
              const heavy = isPrePushBuildCommand(command);
              const contentIdentity = heavy
                ? await codeContentIdentity() : undefined;
              if (contentIdentity) {
                const decision = repeatGuard.decide(contentIdentity, command);
                if (decision === "reuse_success") {
                  execOptions.onData(Buffer.from(
                    "[Cloud] 当前代码内容上相同的重型命令已经成功，复用本轮真实结果，不再重复执行。\n",
                  ));
                  this.options.log?.(`[prepush-repeat] 任务 ${task.summary.id} 复用成功命令: ${
                    prePushCommandIdentity(command).slice(0, 180)}`);
                  return { exitCode: 0 };
                }
                if (decision === "block_repeat") {
                  execOptions.onData(Buffer.from(
                    "[Cloud] 已阻止第三次原样执行：当前代码内容未变化，且这条重型命令已经连续失败两次。请先阅读已有日志、修改代码或运行更小范围的定向检查；不要换空白或包装方式绕过。\n",
                  ));
                  this.options.log?.(`[prepush-repeat] 任务 ${task.summary.id} 阻止无进展命令: ${
                    prePushCommandIdentity(command).slice(0, 180)}`);
                  return { exitCode: 75 };
                }
              }
              const timeout = prePushCommandTimeoutSeconds(
                command,
                execOptions.timeout,
                executionBudget,
              );
              const result = await commands.run(() => container.exec(command, dir, {
                ...execOptions,
                timeout,
              }));
              if (contentIdentity) {
                repeatGuard.record(contentIdentity, command, result.exitCode);
              }
              return result;
            } catch (error) {
              if (error instanceof TaskContainerExecTimeoutError) {
                failInfrastructure(
                  `Build-Fix 命令运行 ${Math.ceil(error.timeoutSeconds / 60)} 分钟`
                    + "仍未完成，已安全停止本轮；这是验证预算耗尽，不代表代码编译失败",
                );
              } else if (error instanceof TaskContainerUnavailableError) {
                failInfrastructure(
                  `Build-Fix 容器不可用（${error.kind}）：${error.message}`,
                );
              }
              throw error;
            }
          },
        },
        onContainerFileMutation: noteMutation,
        afterFileMutation: (path) => {
          noteMutation(path);
          repairContainerMutationOwnership({
            workspace: task.cwd!,
            path,
            user: isolation.user,
          });
        },
        log: this.options.log,
      });
      if (!this.current(task, epoch) || abortController.signal.aborted) {
        driver.dispose();
        throw new Error("任务已停止，Build-Fix Agent 不再启动");
      }
      task.driver = driver;
      let outcome = await waitForTurn(driver.start(prePushMission(
        request,
        executionBudget,
      )));
      for (let correction = 0; correction < 3; correction += 1) {
        if (infrastructureFailure) {
          await driver.abort().catch((error) => this.options.log?.(
            `任务 ${task.summary.id} prepush 基础设施熔断后会话中止失败: ${String(error)}`,
          ));
          return withExecution({
            status: "infrastructure_failure",
            sha: (await this.prePushRevision(task)).sha,
            message: infrastructureFailure,
          });
        }
        if (outcome.status === "session_ended") {
          return withExecution({
            status: "infrastructure_failure",
            sha: (await this.prePushRevision(task)).sha,
            message: outcome.detail ?? outcome.reason ?? "Build-Fix 会话异常结束",
          });
        }
        if (unfinishedPrePushTools(eventLog.replay()).length) {
          return withExecution({
            status: "infrastructure_failure",
            sha: request.sha,
            message: "Build-Fix 会话已结束，但工具没有可靠完成记录；已停止本轮，请重试继续验证，不能视为 UT 通过",
          });
        }
        const report = parsePrePushAgentReport(driver.finalReply());
        if (report && report.status !== "passed") {
          return withExecution({
            status: report.status,
            sha: (await this.prePushRevision(task)).sha,
            message: report.summary,
            report,
          });
        }
        const replayed = eventLog.replay();
        const evidence = report
          ? verifyPrePushEvidence(replayed, report)
          : "收口缺少合法的 <prepush-result> 结构";
        const finalSha = (await this.prePushRevision(task)).sha;
        if (report && !evidence) {
          // 顺序事实只展示不裁决(用户 2026-09-03 拍板:旧绿灯漏过去由绑
          // SHA 的流水线兜底,误判的代价比它大):最后一次成功之后还改过
          // 哪些会进交付的文件,写进收据,推送确认时人自己看。
          const facts = prePushEvidenceFacts(replayed, report);
          const staleNote = facts.changed_after_run.length
            ? `。注意:最后一次成功编译/UT 之后还改过 ${describeDirtyPaths(
              facts.changed_after_run)},没有重跑;推送前请自行判断是否需要打回重跑。`
            : "";
          // 上报命令与实跑对不上时不再判死(用户 2026-09-04 拍板"能松点
          // 就松点,让用户决策"):本会话确实跑成功过重型构建命令,把不一致
          // 如实写进收据,推送确认时人自己看要不要打回。
          const mismatchNote = facts.command_mismatch.length
            ? `。注意:Agent 上报的命令(${facts.command_mismatch
              .map((command) => command.slice(0, 120)).join("；")})`
              + "与本会话实际执行记录对不上;本会话确实成功跑过重型构建命令,"
              + "但无法逐条核对上报的就是它们。推送前请自行判断。"
            : "";
          // 未提交文件只提示不拦截(用户拍板"不能卡死"):push 只传
          // HEAD,它们进不了交付;把清单如实写进收据,让人看见万一
          // 混在其中的漏提交业务改动。构建现场保留即可,不能再为了
          // 当前一次编译诱导 Agent 修改业务仓 .gitignore。
          const leftover = await this.prePushDirtyPaths(task);
          const leftoverNote = leftover.length
            ? `。工作区尚有未提交/未跟踪文件(${describeDirtyPaths(leftover)}`
              + ")——push 只传 HEAD,它们不进交付,也不影响通过。构建产物"
              + "请保留勿删,无需为本轮编译修改业务仓 .gitignore。"
              + "若其中有本单业务改动，Agent 应核对是否尚未提交。"
            : "";
          return withExecution({
            status: "passed",
            sha: finalSha,
            message: report.summary + staleNote + mismatchNote + leftoverNote,
            report,
          });
        }
        if (correction === 2) {
          return withExecution({
            status: "code_failure",
            sha: (await this.prePushRevision(task)).sha,
            message: evidence,
          });
        }
        outcome = await waitForTurn(driver.continueWith([
          "Build-Fix 尚不能签发 PASS，请在当前专项会话继续处理。",
          evidence,
          "不要只重写结论；两项命令必须在本会话真实成功执行。",
        ].filter(Boolean).join("\n")));
      }
      throw new Error("Build-Fix 会话超过收口预算");
    } finally {
      clearTimeout(attemptTimer);
      if (driver && task.driver === driver) task.driver = undefined;
      if (task.prepushAbort === abortController) task.prepushAbort = undefined;
      try {
        driver?.dispose();
      } finally {
        // 即使会话清理失败，也必须等待容器停止，避免下一轮并发写工作区。
        await container.stop();
        if (task.container === container) task.container = undefined;
      }
      recordInterruptedPrePushTools(eventLog);
    }
  }

  private async performPrePush(
    task: TaskState,
    branch: string,
    baseline: string,
    epoch: number,
    dispatchRepair = true,
  ): Promise<boolean> {
    const at = new Date().toISOString();
    const initialRevision = await this.prePushRevision(task);
    let state = restorePrePushVerification(
      task.summary.delivery?.prepush, initialRevision, at);
    this.setPrePushState(task, state);
    if (getReusablePushReceipt(state, initialRevision)) {
      this.persist(task);
      return true;
    }
    if (["blocked", "environment_error"].includes(state.state)) {
      state = retryPrePushVerification(
        state, at, "重新执行 Build-Fix");
    }
    state = beginPrePushAttempt(state, at);
    const attemptId = state.active_attempt?.id;
    if (!attemptId) {
      throw new Error(`Build-Fix 无法启动，当前状态: ${state.state}`);
    }
    this.setPrePushState(task, state);
    const previousStatus = task.summary.status;
    task.summary.status = "running";
    task.summary.detail = state.message;
    this.persist(task);

    let interruption = "Build-Fix 本轮已中断，请重试继续验证";
    try {
      const deliverySnapshot = await deliveryChangeSnapshot(task.cwd!);
      const changeScope = buildFixScopeReview(
        deliverySnapshot?.committed_paths ?? []);
      const request: PrePushRunRequest = {
        taskId: task.summary.id,
        workspace: task.cwd!,
        sha: initialRevision.sha,
        round: state.round,
        requirement: requirementContext(
          task.summary.requirement,
          task.summary.requirement_document,
          AGENT_REQUIREMENT_DOCUMENT,
        ),
        branch,
        baseline,
        commitConvention: this.effectiveCommitConvention(),
        ...(changeScope ? { changeScope } : {}),
        ...(task.summary.delivery?.foreign_commits?.count ? {
          foreignCommits: {
            count: task.summary.delivery.foreign_commits.count,
            subjects: [...task.summary.delivery.foreign_commits.subjects],
          },
        } : {}),
      };
      let result: PrePushRunResult;
      const releaseBuildSlot = await this.acquirePrePushBuildSlot(task, epoch);
      if (!releaseBuildSlot || !this.current(task, epoch)) {
        releaseBuildSlot?.();
        return false;
      }
      try {
        result = await (this.options.prepush?.runner
          ?? ((input) => this.runCloudPrePushAgent(
            task, input, epoch, attemptId)))(request);
      } catch (error) {
        result = {
          status: "infrastructure_failure",
          sha: (await this.prePushRevision(task)).sha,
          message: `Build-Fix 执行失败: ${String(error)}`,
        };
      } finally {
        releaseBuildSlot();
      }
      if (!this.current(task, epoch)) return false;

      const finalRevision = await this.prePushRevision(task);
      if (state.sha !== finalRevision.sha
          || state.workspace_fingerprint !== finalRevision.workspace_fingerprint) {
        state = observePrePushRevision(
          state, finalRevision, new Date().toISOString());
        state = beginPrePushAttempt(
          state, new Date().toISOString(), attemptId);
      }
      if (result.sha !== finalRevision.sha) {
        result = {
          status: "infrastructure_failure",
          sha: finalRevision.sha,
          message: `验证结果绑定 ${result.sha.slice(0, 12)}，但当前 HEAD 是 `
            + `${finalRevision.sha.slice(0, 12)}，拒绝复用陈旧结论`,
        };
      }
      state = recordPrePushReport(
        state, attemptId, this.prePushDomainReport(result),
        new Date().toISOString());
      if (state.state === "passed" && result.execution) {
        state = attestPrePushExecution(state, result.execution);
      }
      this.setPrePushState(task, state);
      const passed = Boolean(getReusablePushReceipt(state, finalRevision));
      if (passed) {
        task.summary.status = previousStatus;
        task.summary.detail = "Build-Fix 已通过，等待最终人工检视";
        if (task.summary.delivery) delete task.summary.delivery.skipped;
      } else if (result.status === "code_failure"
          && this.options.host?.continuousReview) {
        try {
          this.openFeedbackBatch(task, "build_fix", [{
            id: `build-fix:${finalRevision.sha}:${state.round}`,
            source: "build_fix",
            source_id: `${finalRevision.sha}:${state.round}`,
            source_revision: state.round,
            kind: "quality_failure",
            summary: state.message.slice(0, 1000),
            material: resolve(task.summary.workspace, "prepush",
              `round-${state.round}-${finalRevision.sha.slice(0, 12)}`),
            verification: "build_fix",
          }]);
          if (!dispatchRepair) { task.summary.status = previousStatus; this.persist(task); return false; }
          this.enqueueRepair(task, [
            "Build-Fix 已完成有限自修，但仍有可定位的代码问题。",
            state.message,
            "该问题已作为当前任务的反馈批次登记。沿用本批步骤指引；尚未收到本批指引时再查 current。",
            "依据本轮 Build-Fix 事件与收据继续修复，沿用当前代码现场和交付对象。",
          ].join("\n"), "Build-Fix 反馈已进入持续检视，正在继续修复");
          return false;
        } catch (error) {
          task.summary.status = "failed";
          task.summary.detail = `Build-Fix 未通过，且反馈批次登记失败：${String(error)}`;
          task.summary.delivery = {
            ...task.summary.delivery,
            skipped: task.summary.detail,
          };
        }
      } else {
        task.summary.status = "failed";
        task.summary.detail = `Build-Fix 未通过：${state.message}`;
        task.summary.delivery = {
          ...task.summary.delivery,
          skipped: task.summary.detail,
        };
      }
      this.persist(task);
      return passed;
    } catch (error) {
      interruption = `Build-Fix 执行中断：${String(error)}`;
      if (this.current(task, epoch)) {
        task.summary.status = "failed";
        task.summary.detail = interruption;
      }
      return false;
    } finally {
      // 所有准备、执行、取结果及取消出口共用收口；不覆盖用户决定或新一轮。
      const live = task.summary.delivery?.prepush;
      if (live?.active_attempt?.id === attemptId) {
        this.setPrePushState(task, recordPrePushReport(live, attemptId, {
          compile: { outcome: "infrastructure_failure", message: interruption },
          unit_test: { outcome: "not_run", message: interruption },
        }, new Date().toISOString()));
        this.persist(task);
      }
    }
  }

  private async preparePush(
    task: TaskState,
    branch: string,
    baseline: string,
    epoch: number,
    dispatchRepair = true,
  ): Promise<boolean> {
    if (!this.options.prepush?.enabled) return true;
    if (task.prepushActive) return task.prepushActive;
    const revision = await this.prePushRevision(task);
    // 已通过或用户显式跳过都绑定 SHA + 工作区指纹复用。此前这里只认
    // user_skipped，重启会把真实 PASS 当成没跑过再起一轮 Build-Fix。
    const completed = task.summary.delivery?.prepush;
    if (completed && ["passed", "user_skipped"].includes(completed.state)
        && sameRevision(completed, revision)) {
      if (completed.state === "user_skipped") {
        this.options.log?.(
          `任务 ${task.summary.id} 按用户决定跳过 Build-Fix`
          + `(HEAD ${revision.sha.slice(0, 12)}),交由流水线裁决`);
      }
      return true;
    }
    // Agent 通过宿主能力提前完成了同一 SHA 的远端推送时，不伪造
    // Build-Fix PASS；直接让既有流水线事实接管验证。新 SHA 仍重验。
    if (task.summary.delivery?.git_push?.sha === revision.sha) {
      this.options.log?.(`任务 ${task.summary.id} 的 HEAD ${revision.sha.slice(0, 12)}`
        + " 已有宿主推送收据，跳过补跑 Build-Fix并继续核对流水线");
      return true;
    }
    const running = this.performPrePush(task, branch, baseline, epoch, dispatchRepair);
    task.prepushActive = running;
    try {
      return await running;
    } finally {
      if (task.prepushActive === running) task.prepushActive = undefined;
    }
  }

  /** 推送检视中的 Agent 说明，保留可读段落并限制长度。 */
  private concisePushReviewNote(task: TaskState): string | undefined {
    const text = String(task.lastReply ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/^```[a-z0-9_-]*\s*$/gim, "")
      .replace(/<\/?[a-z][^>]*>/gi, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (!text) return undefined;
    // 默认态已经折成一行；展开后保留 Agent 原本的段落/清单结构，
    // 不能再把整段 Markdown 压成一条 360 字的“电报”。
    return text.length > 720 ? `${text.slice(0, 717).trimEnd()}…` : text;
  }

  /** 当前 MR 真正新增的文件面。任务定格基线仍用于历史完整性与“从任务
   * 起点”复盘；但目标分支在开发期间前进、随后被合入 HEAD 时，目标
   * 分支已有文件不属于本任务的 MR 贡献，不能混进最终交付清单。
   * 以目标分支与 HEAD 的共同祖先计算 MR 差异；目标继续前进也不会
   * 退回任务起点，把已合入的上游修改重新算进任务贡献。 */
  private async deliveryContribution(
    task: TaskState,
    snapshot: NonNullable<Awaited<ReturnType<typeof deliveryChangeSnapshot>>>,
  ): Promise<{ paths: string[]; base_sha: string }> {
    // 只修正有当前 Git 事实佐证的旧展示路径，不改状态、授权范围或 SHA。
    const result = (paths: string[], base_sha: string) => {
      const known = [...snapshot.workspace_paths, ...paths];
      let changed = false;
      const selection = task.summary.delivery_selection;
      const lists = selection ? [selection.paths, selection.excluded_paths, selection.observed_paths] : [];
      const review = task.summary.delivery?.push_review?.committed_paths;
      if (review) lists.push(review);
      for (const list of lists) {
        if (!list) continue;
        const restored = recoverQuotedGitPaths(list, known);
        if (restored.some((path, i) => path !== list[i])) {
          list.splice(0, list.length, ...restored); changed = true;
        }
      }
      if (changed) this.persist(task);
      return { paths, base_sha };
    };
    if (!task.cwd) {
      return result(normalizedDeliveryPaths(snapshot.committed_paths), snapshot.baseline!);
    }
    try {
      const state = JSON.parse(readFileSync(
        join(task.cwd, ".mae-flow.json"), "utf-8"));
      const target = String(task.summary.delivery?.target_branch
        ?? task.summary.baseline ?? state?.config?.["基线分支"] ?? "").trim();
      if (!target) throw new Error("目标分支缺失");
      const valid = await runSafeWorktreeGitAsync(
        task.cwd, ["check-ref-format", "--branch", target],
        { timeoutMs: 30_000 });
      if (valid.status !== 0) throw new Error("目标分支名无效");
      const targetRef = `refs/remotes/origin/${target}`;
      const resolved = await runSafeWorktreeGitAsync(
        task.cwd, ["rev-parse", "--verify", `${targetRef}^{commit}`],
        { timeoutMs: 30_000 });
      const baseSha = String(resolved.stdout ?? "").trim();
      if (resolved.status !== 0 || !baseSha) throw new Error("目标 ref 不存在");
      const common = await runSafeWorktreeGitAsync(
        task.cwd, ["merge-base", "--all", baseSha, snapshot.head],
        { timeoutMs: 30_000 });
      const bases = String(common.stdout ?? "").trim().split(/\s+/).filter(Boolean);
      if (common.status !== 0 || bases.length !== 1) throw new Error("无法确定唯一的 MR 比较起点");
      const comparisonBase = bases[0]!;
      const contribution = await runSafeWorktreeGitAsync(
        task.cwd, ["diff", "--name-only", "-z", comparisonBase, snapshot.head, "--"],
        { timeoutMs: 30_000 });
      if (contribution.status !== 0) throw new Error("贡献差异读取失败");
      return result(normalizedDeliveryPaths(
        gitNullPaths(String(contribution.stdout ?? ""))), comparisonBase);
    } catch (error) {
      // 老任务/本地仓没有目标分支配置或远端目标引用时，仅在线性历史中
      // 沿用任务起点；两种缺失对“无基点可比”是同一回事。历史里已有
      // 合并提交（已合入其他分支）却无法确定 MR 基点时，不能把全量历史
      // 误判为违规，也不许静默回退，fail-closed 交人核对。
      const merges = await runSafeWorktreeGitAsync(task.cwd,
        ["rev-list", "--merges", `${snapshot.baseline}..${snapshot.head}`],
        { timeoutMs: 30_000 });
      if (merges.status !== 0 || String(merges.stdout ?? "").trim()
          || !(error instanceof Error)
          || !["目标分支缺失", "目标 ref 不存在"].includes(error.message)) {
        throw new TaskControlError(`无法确定交付差异范围：${String(error)}。请核对目标分支引用；未修改交付授权或代码。`);
      }
      return result(normalizedDeliveryPaths(snapshot.committed_paths), snapshot.baseline!);
    }
  }

  private async buildPushReviewPresentation(
    task: TaskState,
    snapshot: NonNullable<Awaited<ReturnType<typeof deliveryChangeSnapshot>>>,
    recheckRequired: boolean,
  ): Promise<PushReviewPresentation> {
    const delivery = task.summary.delivery;
    const contribution = await this.deliveryContribution(task, snapshot);
    const hasPriorReview = Boolean(delivery?.last_reviewed_head
      && delivery.last_reviewed_head !== snapshot.head);
    const kind: PushReviewPresentation["kind"] = recheckRequired
      ? "feedback"
      : delivery?.loop?.kind === "ci" ? "pipeline"
      : delivery?.loop?.kind === "conflict" ? "conflict"
      : hasPriorReview ? "rework"
      : "delivery";
    const copy = {
      delivery: {
        title: "完整交付内容",
        description: "这是当前待推送的全部代码，确认后会直接推送并创建或更新 MR。",
      },
      feedback: {
        title: "按检视意见修改",
        description: "Agent 已处理这批检视意见，建议先核对这次处理，再决定是否通过。",
      },
      pipeline: {
        title: "流水线修复内容",
        description: "流水线修复产生了新提交，建议先核对这次修复，再决定是否通过。",
      },
      conflict: {
        title: "冲突处理内容",
        description: "Agent 已处理分支冲突，建议先核对冲突处理结果，再决定是否通过。",
      },
      rework: {
        title: "按上次检视调整",
        description: "Agent 已按你上次的检视意见调整，建议先核对调整结果。",
      },
    } satisfies Record<PushReviewPresentation["kind"], {
      title: string; description: string;
    }>;

    // 浏览按推送轮次取范围，不能把审批时的旧 HEAD 当作每轮起点。
    // 历史任务从已有宿主推送记录恢复；记录缺失时不冒充“最新增量”。
    const pushed = delivery?.git_push;
    let historicalPushes: string[] = [];
    try {
      historicalPushes = new TaskHostLedger(task.summary).read().operations
        .slice().reverse().flatMap(op => !op.repo_url && op.push_receipt ? [op.push_receipt.sha] : []);
    } catch { /* 浏览不因历史台账不可读而阻塞，全量仍可用。 */ }
    const latestPush = pushed?.sha ?? historicalPushes[0];
    const preferred = latestPush
      ? latestPush !== snapshot.head ? [latestPush]
        : [delivery?.last_push_base_sha,
          historicalPushes.find(sha => sha !== latestPush)]
      : [delivery?.last_reviewed_head];
    let focused: DeliveryRevisionComparison | undefined;
    for (const base of [...new Set(preferred)]) {
      if (!base || base === snapshot.head) continue;
      // 上轮推送尚未包含这次合入的目标分支时，直接两点比较会混入上游
      // 改动。此时展示 MR 净贡献，不把 master 更新标成“本轮修复”。
      if ((await runSafeWorktreeGitAsync(task.cwd!, ["merge-base", "--is-ancestor",
        contribution.base_sha, base], { timeoutMs: 30_000 })).status !== 0) continue;
      focused = await compareDeliveryRevisions(task.cwd!, base, snapshot.head, { compact: true });
      if (focused) break;
    }
    // 目标分支推进只影响全量 MR 净贡献，不能覆盖已确定的本轮范围。
    const comparison = focused ?? await compareDeliveryRevisions(
      task.cwd!, contribution.base_sha, snapshot.head, { compact: true });
    const base = focused?.from ?? contribution.base_sha;
    const prepush = delivery?.prepush;
    const verification = prepush?.sha !== snapshot.head ? undefined : prepush?.state === "passed"
      ? "Build-Fix 已通过"
      : prepush?.state === "user_skipped"
        ? "本轮已按决定跳过 Build-Fix"
        : undefined;
    const agentNote = this.concisePushReviewNote(task);
    return {
      kind,
      ...copy[kind],
      description: `${copy[kind].description} 未跟踪的 node_modules、.venv、`
        + "__pycache__、.pytest_cache 目录不纳入清单；确需交付的文件请先暂存。",
      base_sha: base,
      baseline_sha: snapshot.baseline!,
      head_sha: snapshot.head,
      has_focused_changes: Boolean(focused) && base !== snapshot.baseline,
      file_count: comparison?.paths.length ?? contribution.paths.length,
      additions: comparison?.additions ?? 0,
      deletions: comparison?.deletions ?? 0,
      // 连基线比较都不可得(祖先关系断/提交不可见)时不许装作 +0/−0:
      // MFC-036 门禁通常会在这之前拦下,这里是最后的诚实兜底。
      ...(comparison ? {} : { stats_unavailable_reason:
        "提交历史与任务基线不再连续,无法计算逐行统计;"
        + "请先处理基线偏离,再核对完整交付视图" }),
      commits: comparison?.commits ?? [],
      all_paths: normalizedDeliveryPaths(snapshot.workspace_paths),
      committed_paths: contribution.paths,
      ...(agentNote ? { agent_note: agentNote } : {}),
      ...(verification ? { verification } : {}),
    };
  }

  /** MFC-036:交付历史必须生长在任务定格基线之上。Agent 整理清单时
   * reset/rebase 到基线父提交后,最终树可以看似正确,但祖先关系已断,
   * MR 永远无法快进合入,下游"这次修改"diff/统计也全部失真。这里在
   * Build-Fix 之前机械把净改动重放回定格基线(commit-tree 以旧 HEAD 的
   * 树为内容、定格基线为父,重放前后树逐字节一致),而不是等远端 409。
   * repair=false 用于推送前的最终复核:那时再脱离只如实停下,不改写。 */
  private async reconcileFrozenBaselineAncestry(
    task: TaskState,
    repair: boolean,
  ): Promise<"ok" | "repaired" | "blocked"> {
    if (!task.cwd) return "ok";
    const cwd = task.cwd;
    const frozen = await frozenTaskBaseline(cwd);
    // 旧现场没记录定格基线时无法裁决;不猜、不拿自愈回退假装校验过。
    if (!frozen) return "ok";
    // 定格基线的祖先关系对不上是完整性问题:先人工核实,不自动重试。
    const stall = (detail: string): "blocked" => {
      this.markVerificationStalled(task, detail, "safety");
      return "blocked";
    };
    const git = (args: string[]) => runSafeWorktreeGitAsync(cwd, args, {
      timeoutMs: 60_000,
      configs: [
        ["user.name", "mae-flow-cloud"],
        ["user.email", "cloud@mae-flow.local"],
        ...gitCommitIdentityConfigs(this.options.gitCredential?.(task.summary.luban_account)),
      ],
    });
    const exists = await git(["cat-file", "-e", `${frozen}^{commit}`]);
    if (exists.status !== 0) {
      return stall(`任务定格基线 ${frozen.slice(0, 7)} 在当前仓库已不可见,`
        + "无法核对交付历史是否仍生长在基线之上;请人工确认现场。");
    }
    const headResult = await git(["rev-parse", "--verify", "HEAD"]);
    const head = String(headResult.stdout ?? "").trim();
    if (headResult.status !== 0 || !head) {
      return stall("读取当前 HEAD 失败,无法核对定格基线祖先关系。");
    }
    const ancestor = await git(["merge-base", "--is-ancestor", frozen, head]);
    if (ancestor.status === 0) return "ok";
    if (!repair) {
      return stall(`推送前复核发现提交历史脱离任务定格基线 ${
        frozen.slice(0, 7)}(疑似验证期间又被改写);已停止推送,请人工确认。`);
    }
    // 重放仅改变提交父节点：commit-tree 读取旧 HEAD 的 tree，reset
    // --soft 保留索引与工作区。未提交内容不会被消费或夹带，不必拦它。
    // 分支上有外来提交时绝不重放:下面的 commit-tree 会把所有历史压成
    // 一条"净改动",人直接推上去的提交就此从历史里消失。平台可以整理
    // 自己的提交,不能替人处置别人的。
    const foreignBase = String(
      task.summary.delivery?.foreign_commits?.base_sha ?? "").trim();
    if (foreignBase && (await git(
      ["merge-base", "--is-ancestor", foreignBase, head])).status === 0) {
      return stall(`提交历史已脱离任务定格基线 ${frozen.slice(0, 7)},而分支上`
        + "还有别人直接推的提交;平台不改写别人的历史,请人工确认现场。");
    }
    try {
      const replay = await git(["commit-tree", `${head}^{tree}`, "-p", frozen,
        "-m", cloudCommitSubject(task.summary.ticket ?? task.summary.id, "fix",
          "按任务定格基线重放净改动——历史重排已被平台整理")]);
      const replayed = String(replay.stdout ?? "").trim();
      if (replay.status !== 0 || !replayed) {
        return stall(`按定格基线重放净改动失败:${String(
          replay.stderr || replay.error || "").trim().slice(0, 200)}`);
      }
      const moved = await git(["reset", "--soft", replayed]);
      if (moved.status !== 0) {
        return stall(`按定格基线重放后切换 HEAD 失败:${String(
          moved.stderr || moved.error || "").trim().slice(0, 200)}`);
      }
      // 重放合同:树逐字节一致 + 基线恢复为祖先。任一不成立都回到原 HEAD
      // 如实停下,绝不带着可疑历史继续交付。
      const sameTree = await git(["diff", "--quiet", head, "HEAD"]);
      const nowAncestor = await git(["merge-base", "--is-ancestor",
        frozen, "HEAD"]);
      if (sameTree.status !== 0 || nowAncestor.status !== 0) {
        await git(["reset", "--soft", head]);
        return stall("按定格基线重放后复核未通过(树不一致或祖先关系仍断);"
          + "已回到原 HEAD 停下,请人工确认。");
      }
      await preserveGitAiNotes(cwd, new Map([[head, replayed]]), this.options.log);
      this.options.log?.(`任务 ${task.summary.id} 提交历史曾脱离定格基线 ${
        frozen.slice(0, 7)},已机械重放净改动(${head.slice(0, 7)} → ${
        replayed.slice(0, 7)}),树内容未变。`);
      return "repaired";
    } finally { this.repairTaskGitOwnership(task, cwd); }
  }

  /** 兼容旧调用点：目录提示不再作为推送门禁。 */
  private async deliveryScopeAllowsPush(task: TaskState): Promise<boolean> {
    // 旧现场可能还留有越界卡。清除过时投影，正常推送检查继续，不伪造用户放行。
    if (task.summary.delivery?.scope_violation) {
      delete task.summary.delivery.scope_violation;
      this.persist(task);
    }
    return true;
  }

  /** 旧客户端的裁决入口保留明确错误，不能再派发按目录撤出代码的使命。 */
  decideScopeViolation(id: string, _decision: "allow" | "revert", _actor: string): TaskSummary {
    if (!this.tasks.has(id)) throw new NotFoundError(`任务 ${id} 不存在`);
    throw new TaskControlError("模块目录限制已取消，请刷新任务，通过现有检视提出具体意见");
  }

  /** 只清理 Agent 平台注入目录，不按历史文件选择撤销本轮业务修复。 */
  private async reconcileDeliveryPlatformBoundary(
    task: TaskState,
  ): Promise<"unchanged" | "changed" | "blocked"> {
    if (!task.cwd) return "unchanged";
    const cwd = task.cwd;
    this.registerAgentPlatformLocalExcludes(cwd, [], task);
    const snapshot = await deliveryChangeSnapshot(cwd);
    if (!snapshot?.baseline) return "unchanged";
    let contribution: { paths: string[]; base_sha: string };
    try { contribution = await this.deliveryContribution(task, snapshot); }
    catch (error) {
      task.summary.status = "failed";
      task.summary.detail = String(error);
      this.persist(task);
      return "blocked";
    }
    const current = contribution.paths;
    const platformHistory = normalizedDeliveryPaths(snapshot.added_agent_platform_paths ?? []);
    const platformPaths = current.filter(isAgentPlatformPath);
    if (!platformHistory.length && !platformPaths.length) return "unchanged";
    const targetPaths = current.filter(path => !isAgentPlatformPath(path));

    const run = async (args: string[], action: string) => {
      const result = await runSafeWorktreeGitAsync(cwd, args, {
        timeoutMs: 60_000,
        configs: [
          ["user.name", "mae-flow-cloud"],
          ["user.email", "cloud@mae-flow.local"],
          ...gitCommitIdentityConfigs(this.options.gitCredential?.(task.summary.luban_account)),
        ],
      });
      if (result.status !== 0) {
        throw new Error(`${action}失败：${String(
          result.stderr || result.error || "").trim().slice(0, 300)}`);
      }
      return String(result.stdout ?? "").trim();
    };
    const head = await run(["rev-parse", "--verify", "HEAD"], "读取当前 HEAD");
    const isAncestorSha = async (older: string, newer: string) =>
      (await runSafeWorktreeGitAsync(cwd,
        ["merge-base", "--is-ancestor", older, newer],
        { timeoutMs: 30_000 })).status === 0;
    // 已经在远端的提交是重组的**最老锚**。锚比它老,这次 reset 就会把
    // 推上去的提交一起卷进重写——别人直接推的外来提交会因此从历史里
    // 凭空消失。git_push 与外来提交基座都在远端,取其中更新的那个。
    const pushedSha = String(task.summary.delivery?.git_push?.sha ?? "").trim();
    const foreignBase = String(
      task.summary.delivery?.foreign_commits?.base_sha ?? "").trim();
    const remoteFloor = foreignBase
        && (!pushedSha || await isAncestorSha(pushedSha, foreignBase))
      ? foreignBase : pushedSha;
    const candidates = remoteFloor ? [remoteFloor] : [
      contribution.base_sha,
      // 首次推送只能以 MR 基点或任务基线重组。曾被检视的本地提交
      // 仍可能包含排除文件或平台目录，不能把 selection.head 当作干净父提交。
      await frozenTaskBaseline(cwd),
    ].map((value) => String(value ?? "").trim()).filter(Boolean);
    let anchor = "";
    for (const candidate of candidates) {
      const ancestor = await runSafeWorktreeGitAsync(cwd,
        ["merge-base", "--is-ancestor", candidate, head], { timeoutMs: 30_000 });
      if (ancestor.status === 0 && candidate !== head) {
        anchor = candidate;
        break;
      }
    }
    if (!anchor) {
      const detail = "提交历史包含平台本地目录，但找不到可靠的整理起点。"
        + "未改写已推送历史，请在代码检视中确认处理。";
      task.summary.status = "failed";
      task.summary.detail = detail;
      task.summary.delivery = { ...task.summary.delivery, skipped: detail };
      this.persist(task);
      return "blocked";
    }

    // 只重建已提交的树，未提交/未跟踪文件不参与整理，不猜它们是否为
    // 编译产物。保留目标分支父节点，不能把合入的上游代码算成本单新增。
    const preserveTarget = !await isAncestorSha(contribution.base_sha, anchor);
    const restorePaths = (await run(["diff", "--name-only", "--no-renames", "-z",
      contribution.base_sha, head, "--"], "读取排除路径差异")).split("\0")
      .filter(path => path && isAgentPlatformPath(path));
    try {
      const commit = await deliveryCommitTree({ cwd, head, baseline: contribution.base_sha,
        parents: [anchor, ...(preserveTarget ? [contribution.base_sha] : [])], restorePaths,
        configs: [["user.name", "mae-flow-cloud"], ["user.email", "cloud@mae-flow.local"],
          ...gitCommitIdentityConfigs(this.options.gitCredential?.(task.summary.luban_account))],
        message: cloudCommitSubject(task.summary.ticket ?? task.summary.id, "fix", "清理提交中的平台本地目录"),
      });
      const afterPaths = normalizedDeliveryPaths((await run(["diff", "--name-only", "-z",
        contribution.base_sha, commit, "--"], "复核整理后的范围")).split("\0"));
      const remainingPlatform = (await run(["log", "--format=", "--name-only", "-z", "--diff-filter=A",
        `${contribution.base_sha}..${commit}`, "--", ...AGENT_PLATFORM_ROOTS], "复核平台目录历史"))
        .split("\0").map(path => path.trim()).filter(isAgentPlatformPath);
      if (remainingPlatform.length || !samePaths(afterPaths, targetPaths)) {
        throw new Error(`整理后的范围复核未通过：${describeDirtyPaths(remainingPlatform.length
          ? remainingPlatform : [...afterPaths.filter(path => !targetPaths.includes(path)),
            ...targetPaths.filter(path => !afterPaths.includes(path))])}；原提交、索引与工作区均未修改`);
      }
      await run(["update-ref", "HEAD", commit, head], "接续整理后的提交");
      await preserveGitAiNotes(cwd, new Map([[head, commit]]), this.options.log);
      // 仅撤出已明确排除的暂存项；其他文件的 staged/unstaged 状态保持原样。
      if (restorePaths.length) await run(["restore", "--source", commit, "--staged", "--",
        ...restorePaths.map(path => `:(literal)${path}`)], "更新排除项索引");
    } catch (error) {
      const detail = `平台本地目录清理失败：${String(error)}。工作区内容保留，可查看代码并补充处理要求。`;
      task.summary.status = "failed";
      task.summary.detail = detail;
      task.summary.delivery = { ...task.summary.delivery, skipped: detail };
      this.persist(task);
      return "blocked";
    } finally {
      this.repairTaskGitOwnership(task, cwd);
    }

    this.registerAgentPlatformLocalExcludes(cwd, [], task);
    this.options.log?.(
      `任务 ${task.summary.id} 已移除提交历史中的平台本地目录：${
        describeDirtyPaths([...new Set([...platformPaths, ...platformHistory])])}`);
    return "changed";
  }

  /** 中心能力注入目录绝不能靠 Agent 自觉。info/exclude 防普通 add，
   * 这里复核从任务基线到 HEAD 的整个提交历史，连“先提交、后删除”也
   * 拦住——删除后的 blob 仍会随分支传到远端，最终树干净不代表安全。 */
  private async agentPlatformChangesAllowPush(task: TaskState): Promise<boolean> {
    if (!task.cwd) return false;
    const snapshot = await deliveryChangeSnapshot(task.cwd);
    const paths = snapshot?.added_agent_platform_paths ?? [];
    if (!paths.length) return true;
    const detail = "已阻止 push：本任务提交历史包含 Agent 平台本地目录 "
      + `${describeDirtyPaths(paths)}。这些目录可能由中心服务注入，只供当前`
      + "工作区使用，不能进入业务仓；请从本任务提交历史中移除这些路径后"
      + "重新提交（不要修改业务仓 .gitignore）。";
    task.summary.status = "failed";
    task.summary.detail = detail;
    task.summary.delivery = { ...task.summary.delivery, skipped: detail };
    this.persist(task);
    this.options.log?.(`任务 ${task.summary.id} ${detail}`);
    return false;
  }

  private async checkCodecheckBeforePush(task: TaskState, epoch: number, target?: string): Promise<void> {
    if (!task.cwd || !this.current(task, epoch)) return;
    const head = (await this.prePushRevision(task)).sha;
    if (task.summary.delivery?.git_push?.sha === head) return;
    const result = await runCodecheckPrepush({
      repo: task.cwd, workspace: task.cwd,
      recordRoot: join(task.summary.workspace, "codecheck"),
      sourceRoot: taskHostSkillsDir(this.options.dataDir, task.summary),
      moduleDataDir: this.options.dataDir,
      context: task.summary.host_skills_pinned ? undefined : {
        repositories: task.summary.repositories ?? [],
        technologies: [...new Set((task.summary.repository_profiles ?? []).flatMap(p => p.technologies))],
        businessModuleIds: (task.summary.business_modules ?? []).map(module => module.id),
      },
      base: await frozenTaskBaseline(task.cwd),
      target: target ?? task.summary.delivery?.target_branch,
      ticket: task.summary.ticket,
      commitConvention: this.effectiveCommitConvention(),
      log: this.options.log,
      onProgress: (text, recordEvent) => {
        if (!this.current(task, epoch)) return;
        try {
          task.summary.detail = text;
          if (recordEvent) {
            const driver = task.driver ?? task.retainedSession?.driver;
            if (driver) driver.noteCodecheckProgress(text);
            else {
              const log = new EventLog(this.eventLogPath(task.summary.id), event => this.bypass(
                task, "记录 CodeCheck 进度", this.options.projection?.appendEvent(event)));
              log.append({ eventId: log.lastEventId() + 1, taskId: task.summary.id, sessionId: "codecheck",
                ts: new Date().toISOString(), kind: "codecheck_progress", payload: { text } });
            }
          }
          this.persist(task);
        } catch (error) { this.options.log?.(`任务 ${task.summary.id} 记录 CodeCheck 进度失败：${String(error)}`); }
      },
      run: this.options.codecheck?.runner ?? (async request => {
        if (!this.options.isolation) throw new Error("CodeCheck 需要任务执行容器，未回退到宿主运行");
        if (!this.current(task, epoch)) throw new TaskControlError("任务已停止");
        await abortAuxiliarySessions(task);
        if (!this.current(task, epoch)) throw new TaskControlError("任务已停止");
        if (interruptWarmupReceipt(task.summary.baseline_build)) this.persist(task);
        const agentDir = join(task.summary.workspace, "pi-agent");
        mkdirSync(agentDir, { recursive: true });
        const models = this.sessionModels(task);
        writeFileSync(join(agentDir, "models.json"), JSON.stringify(models.json));
        repairContainerMutationOwnership({ workspace: task.cwd!, path: join(request.repo, ".codecheckcli"), user: this.options.isolation?.user, recursive: true });
        return runCodecheckSkillSession(task, request, {
          taskId: `${task.summary.id}:codecheck`, workspace: task.cwd!, agentDir,
          agentEngine: this.taskAgentEngine(task),
          thinkingLevel: () => this.taskThinkingLevel(task),
          provider: models.choice?.provider ?? this.options.provider,
          model: models.choice?.model ?? this.options.model,
          eventLog: new EventLog(join(task.summary.workspace, "codecheck", "events.jsonl")),
          transcript: new TranscriptStore(join(task.summary.workspace, "codecheck", "transcript.jsonl"), "codecheck"),
          humanGate: task.humanGate, streamBashOutput: true,
          onTokenUsage: sample => this.recordTaskTokenUsage(task, sample),
          bashOperations: { exec: async (command, dir, options) => {
            if (!this.current(task, epoch)) throw new TaskControlError("任务已停止");
            const container = await this.activeTaskContainer(task);
            if (!this.current(task, epoch)) throw new TaskControlError("任务已停止");
            return createContainerBashOperations(() => container).exec(command, dir, options);
          } },
          afterFileMutation: path => { repairContainerMutationOwnership({ workspace: task.cwd!, path,
            user: this.options.isolation?.user }); },
          log: this.options.log,
        });
      }),
    });
    if (!this.current(task, epoch)) return;
    task.summary.delivery = { ...task.summary.delivery, codecheck: result };
    this.persist(task);
    this.options.log?.(`任务 ${task.summary.id}：${result.summary}`);
  }

  /** Git 交付(§10):任务收轮并释放 Agent 后,由宿主推送并反查远端
   * SHA，再建 MR——不信任务自己的说法，也不让 Agent 接触 token。
   * MR 成功≠完成:流水线过了才"等待合入",否则停在"验证中"。
   * 交付失败不吞:原因写进 summary.delivery,任务保持 completed。 */
  private recordPublishedPush(task: TaskState, receipt: NonNullable<NonNullable<TaskSummary["delivery"]>["git_push"]>): void {
    recordDeliveryPublication(task.summary, task.cwd, receipt.sha);
    if (this.options.host && task.cwd && (this.isTsTaskFlow(task) || this.continuousReviewTask(task))) recordKernelPublishedPush({
      host: { ...this.options.host, flowEngine: task.summary.flow_engine }, cwd: task.cwd, workspace: task.summary.workspace, taskId: task.summary.id, receipt });
    this.syncFeedbackStoreFromKernel(task, true);
  }

  private async tryDeliver(
    task: TaskState,
    epoch: number,
  ): Promise<"review_reply_blocked" | undefined> {
    if (task.deliveryActive || task.pendingOwnerMessages?.length || task.summary.waiting?.step === MR_DESCRIPTION_STEP) return;
    const work = Promise.resolve().then(() => this.performDelivery(task, epoch));
    task.deliveryActive = work;
    try { return await work; }
    finally {
      if (task.deliveryActive === work) task.deliveryActive = false;
      if (this.current(task, epoch) && hasSendableIntervention(task) && !task.driver && !task.hostActionActive
          && ["verifying", "await_merge", "running"].includes(task.summary.status)) this.queueMainSession(task, "继续处理已收到的消息");
    }
  }

  private async performDelivery(
    task: TaskState,
    epoch: number,
  ): Promise<"review_reply_blocked" | undefined> {
    // 多仓父任务只负责需求理解和人工检视，不产生分支/MR。
    if (this.isRequirementAnalysis(task)) return;
    if (task.prepushActive && !await task.prepushActive) return;
    if (!this.current(task, epoch)) return;
    if (this.current(task, epoch) && !task.driver && this.atExternalVerificationWait(task)
        && ["running", "queued"].includes(task.summary.status)) {
      task.summary.status = "verifying"; task.summary.detail = "宿主正在接续交付与流水线验证"; this.persist(task);
    }
    // task-40：已知 MR 可能已被人在远端合入，本地却仍是“验证中”。
    // 这类必须先查同一个 MR，不能先 rebase/push。首次交付尚无 MR 时
    // 则在真正推送前做同样的远端发现与核验。按需编译通过独立入口执行。
    const knownMr = Boolean(task.summary.delivery?.mr_url?.trim()
      || String(task.summary.delivery?.mr_id ?? "").trim());
    if (knownMr
        && !await this.existingMergeRequestAllowsDelivery(task, epoch)) return;
    // settle 在调用交付前已经释放修复会话并清空 mission。此刻开始处理
    // 的是修复结果验证，不再是“Agent 正在修复”；远端访问可能耗时很长，
    // 这条转换必须在任何外部 I/O 之前持久化，重启和页面才能同一口径。
    if (enterRepairVerification(task)) this.persist(task);
    // 按需验证由独立入口恢复；常规交付等待外部平台就绪。
    const platformUrl = this.effectivePlatformUrl();
    if (!platformUrl || !this.options.host) {
      if (this.atExternalVerificationWait(task)) {
        this.holdWithRecovery(
          task, "等待权威流水线：MR / 流水线服务未就绪", epoch);
      }
      return;
    }
    if (!task.cwd) {
      // active_attempt 是死进程留下的确证；启用 prepush 的当前部署也有
      // 责任说清环境缺口。两者都没有时可能只是旧版只读台账，保持兼容。
      if (task.summary.delivery?.prepush?.active_attempt
          || this.options.prepush?.enabled) {
        this.failPendingPrePush(task, "代码现场路径缺失");
      }
      return;
    }
    try {
      const statePath = join(task.cwd, ".mae-flow.json");
      if (!existsSync(statePath)) {
        const reason = "流程未初始化,无可交付";
        task.summary.delivery = { ...task.summary.delivery, skipped: reason };
        if (task.summary.delivery.prepush
            && !["passed", "user_skipped", "blocked", "environment_error"]
              .includes(task.summary.delivery.prepush.state)) {
          this.failPendingPrePush(task, reason);
        } else {
          this.persist(task);
        }
        return;
      }
      const state = JSON.parse(readFileSync(statePath, "utf-8"));
      const branch = String(state?.config?.["分支名"] ?? "");
      const baseline = String(state?.config?.["基线分支"] ?? "");
      if (!branch || !baseline) {
        const reason = "配置未确认,无分支可交付";
        task.summary.delivery = { ...task.summary.delivery, skipped: reason };
        if (state.current === "external_verify") {
          // 这一条重试没有意义:配置不会自己长出来。直接如实停下喊人,
          // 别用预算空转半小时再说同一句话。
          this.markVerificationStalled(task, reason, "contract");
        } else if (task.summary.delivery.prepush
            && !["passed", "user_skipped", "blocked", "environment_error"]
              .includes(task.summary.delivery.prepush.state)) {
          this.failPendingPrePush(task, reason);
        } else {
          this.persist(task);
        }
        return;
      }
      // 远端分支被人推过就先把自己的提交接到它后面。这必须走在最前:
      // 后面的范围整理、推送确认全都绑 HEAD,接续换了 HEAD
      // 就得整条链重来一遍(task-40 实锤:不接续只会拿同一个 SHA 撞
      // non-fast-forward 一百多次)。
      if (await this.absorbForeignRemoteCommits(task, branch, true, epoch) === "blocked") {
        return;
      }
      if (!this.current(task, epoch)) return;
      try {
        await this.syncTargetBeforePush(task, task.summary.delivery?.target_branch ?? baseline, epoch);
      } catch (error) {
        if (!this.current(task, epoch)) return;
        const conflicts = runSafeWorktreeGit(task.cwd, ["diff", "--name-only", "--diff-filter=U"]);
        // 网络或凭据故障沿用交付恢复；只有真实代码冲突才唤醒 Agent。
        if (conflicts.status !== 0 || !String(conflicts.stdout ?? "").trim()) throw error;
        task.pendingMainSteers = [...(task.pendingMainSteers ?? []), String(error)];
        this.queueMainSession(task, "推送前分支同步未完成，继续处理后再推送");
        return;
      }
      // 定格基线祖先门禁必须走在一切交付动作(范围整理/推送)
      // 之前:历史脱离基线时后面每一步都在错的合同上白烧。
      const baselineGate =
        await this.reconcileFrozenBaselineAncestry(task, true);
      if (baselineGate === "blocked") return;
      // 清理历史目录限制卡，继续现有验证和交付确认。
      if (!await this.deliveryScopeAllowsPush(task)) return;
      await this.checkCodecheckBeforePush(task, epoch, task.summary.delivery?.target_branch ?? baseline);
      if (!this.current(task, epoch)) return;
      // 平台注入目录不能发布；业务文件按本轮需求修复，不受旧勾选限制。
      if (await this.reconcileDeliveryPlatformBoundary(task) === "blocked") return;
      if (!await this.agentPlatformChangesAllowPush(task)) return;
      if (await this.ensureCommitMessagePolicy(task) === "blocked") return;
      // 独立 Build-Fix 仅由显式验证请求启动。交付不再补跑编译或 UT，
      // 已有按需验证的结果保留供人判断，不能当成推送授权的前提。
      // 首次交付仍须在人工确认和 push 前核对远端 MR/分支事实。
      if (!knownMr
          && !await this.existingMergeRequestAllowsDelivery(task, epoch)) return;
      if (task.summary.delivery?.loop?.workspace_review_pending) {
        task.summary.delivery.loop.workspace_review_pending = false;
        this.persist(task);
      }
      if (!this.current(task, epoch)) return;
      // 从这里开始才需要外部交付平台。prepush 已经有明确收口，不会因
      // 平台配置在部署窗口暂缺而留下“准备中但没有 owner”的僵尸状态。
      if (!platformUrl || !this.options.host) {
        const reason = "等待权威流水线：MR / 流水线服务未就绪";
        if (this.atExternalVerificationWait(task)) {
          this.holdWithRecovery(task, reason, epoch);
        } else {
          task.summary.delivery = {
            ...task.summary.delivery,
            skipped: reason,
          };
          this.persist(task);
        }
        return;
      }
      // 推送和流水线验证均绑定当前提交，保留远端核对。
      const observedRevision = await this.prePushRevision(task);
      let expectedPushSha = observedRevision.sha;
      if (!await this.existingMergeRequestAllowsDelivery(task, epoch)) return;
      const previousPush = task.summary.delivery?.git_push;
      const existingPushReceipt = previousPush?.sha === expectedPushSha
        && previousPush.ref === `refs/heads/${branch}`
        && receiptTargetsRepository(previousPush.url, task.summary.repo_url ?? this.effectiveDefaultRepo())
        ? previousPush : undefined;
      const arTicket = String(task.summary.ticket ?? state?.config?.["单号"] ?? branch).trim();
      // 推送前最后一道基线复核:Build-Fix/确认期间若历史又被改写,
      // 只如实停下(fail-closed),不在这个时点做任何机械改写。
      if (!existingPushReceipt
          && await this.reconcileFrozenBaselineAncestry(task, false)
          === "blocked") return;
      const previous = task.summary.delivery;
      // 自动恢复时，同 SHA 必须复用既有流水线，避免无故烧钱；但任务已
      // 因外部配置/权限问题停机、责任人明确点“重跑续推”时，旧红灯正是
      // 人要重新验证的对象。此时不能先查询到旧 failed 又原样停机，应该
      // 触发一条新的同 SHA 流水线。retry() 写入的标记只活到本次交付。
      const manualPipelineRetry = previous?.pipeline
        === "人工重跑,待重新验证";
      const pushReceipt = existingPushReceipt ?? await pushWithFreshBranch(async () => {
        if (!await this.existingMergeRequestAllowsDelivery(task, epoch)) return undefined;
        await assertNoCodecheckCommits(task.cwd!, await frozenTaskBaseline(task.cwd!));
        if (!this.current(task, epoch)) return undefined;
        return this.pushFromHost(task, branch, expectedPushSha);
      }, async () => {
        if (!await this.existingMergeRequestAllowsDelivery(task, epoch)) return false;
        if (await this.absorbForeignRemoteCommits(task, branch, true, epoch) === "blocked") return false;
        await this.syncTargetBeforePush(task, task.summary.delivery?.target_branch ?? baseline, epoch);
        await this.checkCodecheckBeforePush(task, epoch, task.summary.delivery?.target_branch ?? baseline);
        if (!this.current(task, epoch) || await this.reconcileDeliveryPlatformBoundary(task) === "blocked") return false;
        if (await this.reconcileFrozenBaselineAncestry(task, false) === "blocked") return false;
        expectedPushSha = (await this.prePushRevision(task)).sha;
        return this.current(task, epoch);
      });
      if (!pushReceipt) return;
      const sha = pushReceipt.sha;
      if (!this.current(task, epoch)) {
        if (!existingPushReceipt) {
          const log = new EventLog(this.eventLogPath(task.summary.id), event => this.bypass(
            task, "记录已结束交付的推送收据", this.options.projection?.appendEvent(event)));
          log.append({ eventId: log.lastEventId() + 1, taskId: task.summary.id, sessionId: "main",
            ts: new Date().toISOString(), kind: "git_push_receipt", payload: { ...pushReceipt } });
        }
        return;
      }
      projectPushReceipt(task.summary, pushReceipt);
      // push 已经发生就先落账；即使随后 MR/流水线接口抖动，恢复时也能
      // 复核同一 SHA，不会把传输事实误当成 Agent 自述。
      this.persist(task);
      scopePipelineArtifacts(join(task.summary.workspace, "pipeline"), pushReceipt.sha, manualPipelineRetry);
      this.recordPublishedPush(task, pushReceipt);
      if (!this.current(task, epoch)) return;
      const reviewLoop = task.summary.delivery?.loop;
      if (this.isTsTaskFlow(task) || (reviewLoop?.kind === "review" && reviewLoop.review_source === "platform")) {
        const staged = await this.stageReviewReplies(task, sha);
        if (!this.current(task, epoch)) return;
        if (reviewLoop) reviewLoop.diagnosis = staged.ok ? undefined : staged.detail;
        if (staged.detail) this.options.log?.(`任务 ${task.summary.id} MR 回复尚未准备好：${staged.detail}`);
        this.persist(task);
      }
      // 检视回复只能在对应代码可从远端看见后发送。部分失败保留在
      // outbox，后续监控/重启继续；不重派 Agent、不删除失败项。
      if (!await this.flushReviewReplyOutbox(task)) {
        this.scheduleDeliveryRecovery(task, epoch);
        return "review_reply_blocked";
      }
      if (!this.current(task, epoch)) return;
      const published = task.summary.delivery!;
      const reuseMr = this.hasDeliveryMr(task)
        && (!published.source_branch || published.source_branch === branch)
        && (!published.target_branch || published.target_branch === baseline);
      if (reuseMr && existingPushReceipt && published.sha === sha && published.pipeline
          && (!published.pipeline_trigger || samePublication(published.pipeline_trigger, publicationScope(task.summary)))) {
        const passed = published.pipeline === "success";
        const observedRun = passed || published.pipeline.startsWith("failed") || published.pipeline.startsWith("running");
        const waiting = published.pipeline === "not_found" || published.pipeline === "查询失败，正在重试";
        // 后台只查过且没有查到运行。正式交付需先查再按需触发；旧正式等待继续观察。
        if (observedRun || (waiting && published.pipeline_background !== true)) {
          task.summary.status = "verifying";
          published.pipeline_background = false;
          this.persist(task);
          if (passed) {
            await this.pipelineVerdict(task, sha, "success", "", published.checks, epoch);
          } else {
            // 旧修复轮的报错可能属于上一次提交。实际失败详情随本次流水线一起读取。
            this.bypass(task, "流水线轮询", this.pollPipeline(task, epoch, { immediately: true }));
          }
          return;
        }
      }
      const ledger = (action: Omit<ExternalAction, "taskId">) =>
        this.bypass(task, "投影动作", this.options.projection?.recordAction(
          { taskId: task.summary.id, ...action }));
      const repo = task.summary.repo_url ?? this.effectiveDefaultRepo();
      const mrDescription = savedMrDescription(task.humanGate, task.summary.id, arTicket);
      if (!reuseMr && !mrDescription) {
        task.summary.waiting = askMrDescription(task.humanGate, task.summary.id, arTicket);
        task.summary.status = "waiting_for_human";
        task.summary.detail = "代码已推送至远端分支；首次创建 MR 前，请填写 MR 标题";
        this.persist(task); this.notifyWaiting(task);
        return;
      }
      if (!reuseMr) {
        const mrRequest = {
          // 任务级仓进了场,适配层必须知道这单落在哪个仓——
          // repo 字段随 MR/流水线请求走,假件(单仓)忽略它无害。
          repo,
          source_branch: branch,
          target_branch: baseline,
          // AR 描述是合入标题契约，不能再拼单号或编译状态后缀。
          title: mrDescription ?? task.summary.title ?? taskTitle(task.summary.requirement),
          // E2E 单号关联(私有网络诉求 2026-08-19):单号只拼进 title 平台看
          // 不见,要走 codehub-cli 的 --e2e-issues 才可追踪。取值优先
          // **用户下单填的需求号**(用户拍板"直接关联开始填入的那个"),
          // 回落内核配置确认的定稿(老单/无表单形态);REQ/DTS 都走这个
          // 参数,平台不区分类型(toolkit 源码里两类混传)。字段名跟
          // 私有网络 adapter.json 已定的 {dts_no} 占位符,不折腾他们返工。
          dts_no: task.summary.ticket
            ?? String(state?.config?.["单号"] ?? ""),
        };
        const mrKey = `mr:${branch}->${baseline}`;
        const mrStarted = new Date().toISOString();
        ledger({ idemKey: mrKey, kind: "mr_create", request: mrRequest,
                 sha, startedAt: mrStarted });
        // MR 创建走公共客户端(与问题流共用同一格式):适配层负责
        // codehub CLI、单号关联与输出抽取,这里只递身份与事实。
        const mr = await this.createDeliveryMr(task, {
          platformUrl,
          repo: repo ?? pushReceipt.url ?? undefined,
          sourceBranch: branch,
          targetBranch: baseline,
          title: mrRequest.title,
          ...(mrRequest.dts_no ? { dtsNo: mrRequest.dts_no } : {}),
          credential: this.options.gitCredential?.(task.summary.luban_account),
        });
        if (!this.current(task, epoch)) return;
        ledger({ idemKey: mrKey, kind: "mr_create", request: mrRequest,
                 sha, startedAt: mrStarted,
                 // 入账用平台的原始响应,不是抽剩的 url/id:台账是恢复时
                 // "先查远端真实状态"的底账,裁字段等于自断证据。
                 result: mr.raw,
                 finishedAt: new Date().toISOString() });
        task.summary.delivery = { ...task.summary.delivery, initial_mr: captureOriginalMr(task.summary, mr.url, sha),
          mr_url: mr.url, mr_id: mr.id, mr_participants: mr.participants };
      } else if (published.mr_url) {
        published.initial_mr = captureOriginalMr(task.summary, published.mr_url, sha);
      }
      task.summary.delivery = { ...task.summary.delivery, source_branch: branch,
        target_branch: baseline, git_push: pushReceipt, mr_state: "验证中" };
      this.persist(task);
      this.ensureMergeWatch(task, !reuseMr);
      this.deliveryExperiences.capture(task);
      const runKey = `pipeline:${sha}`;
      const legacyTrigger = !task.summary.delivery.pipeline_trigger
        && new TaskHostLedger(task.summary).read().operations.some(op =>
          !op.repo_url && op.sha === sha && op.trigger_started
            && (!op.pipeline_scope || samePublication(op.pipeline_scope, publicationScope(task.summary))));
      const runStarted = new Date().toISOString();
      const runRequest = { sha, repo };
      const acceptedRun = await requestPublishedPipeline({
        summary: task.summary,
        call: { platformUrl, sha, repo, mr: deliveryMrIid(task.summary.delivery),
          credential: this.options.gitCredential?.(task.summary.luban_account) },
        mode: manualPipelineRetry ? "rerun" : legacyTrigger ? "observe" : existingPushReceipt ? "ensure" : "start",
        assertActive: () => { if (!this.current(task, epoch)) throw new TaskControlError("交付执行权已变化"); },
        persist: () => this.persist(task, true),
        beforeTrigger: () => ledger({ idemKey: runKey, kind: "pipeline_trigger", request: runRequest, sha, startedAt: runStarted }),
        onTriggered: result => ledger({ idemKey: runKey, kind: "pipeline_trigger", request: runRequest, sha,
          startedAt: runStarted, result: { ...result }, finishedAt: new Date().toISOString() }),
      });
      if (!this.current(task, epoch)) return;
      await this.acceptPipelineRun(task, sha, acceptedRun, epoch);
    } catch (error) {
      if (!this.current(task, epoch)) return;
      // 嵌套的 "Error: Error: …" 前缀对人是噪声,剥掉再进卡片/日志。
      if (error instanceof StaleTaskPublicationError || error instanceof MergeWorktreeBlockedError) return;
      if (error instanceof CodecheckArtifactCommitError) {
        this.markVerificationStalled(task, error.message, "contract"); return;
      }
      if (error instanceof RemoteBranchBusyError) {
        this.markVerificationStalled(task, error.message, "safety"); return;
      }
      const rawCause = String(error).replace(/^(Error:\s*)+/, "");
      const conflict = ownerDecisionConflict(error);
      if (conflict) {
        this.markVerificationStalled(task, conflict, "safety");
        return;
      }
      const cause = userFacingDeliveryFailure(error);
      if (cause !== rawCause) {
        this.options.log?.(`任务 ${task.summary.id} 交付原始异常:${rawCause}`);
      }
      const reason = `交付动作失败: ${cause}`;
      task.summary.delivery = { ...task.summary.delivery, skipped: reason };
      const prepush = task.summary.delivery.prepush;
      if (prepush
          && !["passed", "user_skipped", "blocked", "environment_error"]
            .includes(prepush.state)) {
        this.failPendingPrePush(task, cause);
        this.options.log?.(`任务 ${task.summary.id} ${reason}`);
        return;
      }
      if (this.atExternalVerificationWait(task)) {
        // 该重试还是该停下喊人,只由 deliveryFailure 判一次:
        // push 504 / MR 网关 500 这类多半是一阵子的事,自己再试几轮;
        // 确定性 4xx 和契约损坏例外——同一请求再发一百次还是那个结果,
        // 不烧重试预算(MFC-020 实测同文 MR-400 刷了 86 条日志两轮预算)。
        const verdict = classifyDeliveryFailure(cause);
        const message = deliveryFailureMessage(cause, reason);
        if (verdict.disposition === "stall") {
          this.markVerificationStalled(task, message, verdict.stall_class);
        } else {
          this.holdWithRecovery(task, message, epoch);
        }
        this.options.log?.(`任务 ${task.summary.id} 交付失败判为 `
          + `${verdict.disposition}:${verdict.why}`);
      }
      this.logDeliveryFailure(task, reason);
    }
  }

  /** 同因交付失败按指纹聚合:首次全文,其后每 10 次记一条计数——
   * 排障要的是"发生了什么、重复了多少次",不是 86 条同文刷屏。 */
  private logDeliveryFailure(task: TaskState, reason: string): void {
    const fingerprint = reason.slice(0, 200);
    const last = task.deliveryFailureLog;
    if (last?.fingerprint === fingerprint) {
      last.count += 1;
      if (last.count % 10 === 0) {
        this.options.log?.(`任务 ${task.summary.id} 交付失败已重复 `
          + `${last.count} 次(同一原因,已聚合): ${fingerprint.slice(0, 80)}…`);
      }
      return;
    }
    task.deliveryFailureLog = { fingerprint, count: 1 };
    this.options.log?.(`任务 ${task.summary.id} ${reason}`);
  }

  private takeoverOwnsWorkspace(task: TaskState, checkHandoff = false): boolean {
    if (!checkHandoff && !["paused", "pausing"].includes(task.summary.status)) return false;
    const snapshot = readDeveloperAssistant(task.summary.workspace);
    return Boolean(task.assistantActive || (snapshot.state === "failed" && (task.driver || task.container))
      || ["acquiring", "working", "ready", "returning", "running"].includes(snapshot.state)
      || snapshot.handoff && snapshot.handoff.state !== "returned");
  }

  private observeDuringTakeover(task: TaskState): void {
    this.ensureMergeWatch(task);
    if (task.summary.delivery?.takeover_remote_end || !validPushReceipt(task.summary.delivery?.git_push)) return;
    this.bypass(task, "接管期间查询已推送提交", this.pollPipeline(task, task.controlEpoch, { background: true, immediately: true }));
  }

  /** Agent 结束当前工作并到达交付等待点后，流水线才可推进任务。 */
  private readyToHandOffDelivery(task: TaskState): boolean {
    return !verificationIsObservationOnly(task) && this.atHostDeliveryWait(task);
  }

  private pipelineCanTakeOver(task: TaskState): boolean {
    return this.hasDeliveryMr(task) && this.readyToHandOffDelivery(task);
  }

  private hasDeliveryMr(task: TaskState): boolean {
    return !!task.summary.delivery?.mr_url?.trim()
      || task.summary.delivery?.mr_id !== undefined;
  }

  /** 未建 MR 时交付入口负责推送/建 MR；编码中的提前验证仍归原会话。 */
  private needsDeliveryBeforePipeline(task: TaskState): boolean {
    return !this.hasDeliveryMr(task) && this.readyToHandOffDelivery(task);
  }

  /** 同一份远端事实有两种用途：编码期间供参考，交付期间驱动裁决。 */
  private async acceptPipelineRun(task: TaskState, sha: string, response: PipelineObservation,
    epoch: number, source: "delivery" | "tool" | "observe" = "delivery"): Promise<boolean> {
    const scope = publicationScope(task.summary);
    const current = () => this.current(task, epoch) && scope.sha === sha
      && samePublication(scope, publicationScope(task.summary)) && !task.summary.delivery?.takeover_remote_end;
    if (!current()) return true;
    let background = source === "observe" || (source === "tool" && !this.pipelineCanTakeOver(task));
    // 工具返回时 Agent 可能还要改码。正式交付已接过本轮，即使检视回复待补，已推送的提交也可验证。
    if (source === "tool" && !background && task.retainedSession && task.summary.delivery?.git_push?.sha === sha) {
      const unchanged = unchangedPipelineFacts(task.summary);
      const reason = await this.mergeWorkspaceHoldReason(task, sha);
      if (!current()) return true;
      if (!unchanged()) response = recordedPipelineRun(task.summary.delivery, sha) ?? "unavailable";
      if (reason || !this.pipelineCanTakeOver(task)) {
        this.options.log?.(`任务 ${task.summary.id} 保留编码会话：${reason ?? "收到新的补充要求"}`);
        background = true;
      }
    }
    background ||= verificationIsObservationOnly(task) || task.summary.waiting?.step === MR_DESCRIPTION_STEP;
    const run = projectPipelineRun(task, sha, response, background);
    this.persist(task);
    if (!background) this.markPublishedRequirementHandoff(task, epoch, sha);
    this.ensureMergeWatch(task);
    if (background || !run || run.status === "running") this.bypass(task, "流水线轮询", this.pollPipeline(task, epoch, { background }));
    else await this.pipelineVerdict(task, sha, run.status, run.log ?? "", run.checks, epoch);
    return !background && !task.pendingMainSteers?.length;
  }

  private async pollPipeline(task: TaskState, epoch: number, options: {
    background?: boolean;
    immediately?: boolean;
  } = {}): Promise<void> {
    const { immediately } = options;
    const background = options.background || verificationIsObservationOnly(task) || task.summary.waiting?.step === MR_DESCRIPTION_STEP;
    if (this.needsDeliveryBeforePipeline(task)) {
      if (!background && task.summary.status === "verifying") await this.tryDeliver(task, epoch);
      return;
    }
    // 裸分支的查询只能是编码期间的旁路观察，不能接管正式交付。
    if (!background && !this.hasDeliveryMr(task)) return;
    const sha = task.summary.delivery?.sha, platformUrl = this.effectivePlatformUrl();
    if (!platformUrl || !sha) return;
    // 提前验证按任务/SHA 存活；正式验证仍服从会话代际，二者共用单一监听槽。
    const scope = publicationScope(task.summary);
    const watcher = { scope, epoch: background ? undefined : epoch };
    const active = task.pipelinePoll;
    if (scope.sha !== sha || (active && samePublication(active.scope, scope)
        && (active.epoch === watcher.epoch || (background && active.epoch === task.controlEpoch)))) return;
    task.pipelinePoll = watcher;
    task.pipelineQueryRetry = undefined;
    const current = () => !this.shuttingDown && this.tasks.get(task.summary.id) === task
      && !["completed", "canceled"].includes(task.summary.status)
      && !task.summary.delivery?.final_mr && !task.summary.delivery?.takeover_remote_end
      && !ticketCorrectionBlocks(task.summary.ticket_correction)
      && task.summary.delivery?.sha === sha && task.pipelinePoll === watcher
      && samePublication(scope, publicationScope(task.summary))
      && !this.needsDeliveryBeforePipeline(task)
      && (background || this.hasDeliveryMr(task))
      && (background || (this.current(task, epoch) && task.summary.status === "verifying"
        && !verificationIsObservationOnly(task) && !task.summary.delivery?.stalled));
    // 同一提交从开始查询到流水线结束共用一个期限，重启或连续 running 都不续期。
    const deadline = background ? undefined : this.verificationDeadline(task);
    if (!background) this.persist(task);
    const timedOut = (reason: string): boolean => {
      if (deadline === undefined || Date.now() < deadline || !current()) return false;
      this.markVerificationStalled(task, reason, "infrastructure");
      return true;
    };
    try {
      await watchTaskPipeline({
        call: () => ({ platformUrl, sha, repo: task.summary.repo_url ?? this.effectiveDefaultRepo(),
          mr: deliveryMrIid(task.summary.delivery),
          credential: this.options.gitCredential?.(task.summary.luban_account) }),
        summary: task.summary,
        interval: (this.options.settings?.runtime().poll_interval_s ?? ((this.options.delivery?.pollIntervalMs ?? 30_000) / 1000)) * 1000,
        immediately,
        current,
        deadline,
        observed: async observation => {
          const run = reconcilePublicationRun(task.summary, observation.run, observation.observeOnly);
          task.pipelineQueryRetry = undefined;
          // 旁路永不抢交付：正式入口核对 HEAD、范围和 MR 后会接管监听槽。
          const canSettle = deadline !== undefined && task.summary.status === "verifying"
            && !verificationIsObservationOnly(task);
          task.summary.delivery = { ...task.summary.delivery, ...pipelineObservation(task.summary.delivery, run),
            ...(!background && run ? { skipped: undefined } : {}) };
          if (canSettle && (!run || run.status === "running")) {
            const shortSha = sha.slice(0, 12);
            const check = run?.checks?.find(check => check.status === "running");
            const phase = check?.stage || check?.job || check?.dimension;
            const previousRunId = !run && previousPublicationRunId(task.summary);
            const status = run ? `流水线运行中${phase ? `（${phase}）` : ""}，收据尚未生成`
              : previousRunId ? "尚未查到本次重跑的新流水线" : "尚未查到有效流水线";
            if (timedOut(run ? `提交 ${shortSha} 的${status}，等待超时，请查看平台流水线`
              : previousRunId ? `提交 ${shortSha} 在等待期限内未出现本次重跑的新流水线（上一轮编号 ${previousRunId}），请确认平台是否启动了新运行`
                : `流水线收据缺失：在等待期限内仍未找到提交 ${shortSha} 的有效流水线，请检查平台触发与查询配置`)) return true;
            const minutes = Math.max(1, Math.ceil((deadline - Date.now()) / 60_000));
            task.summary.detail = task.summary.delivery.waiting_on = `提交 ${shortSha} ${status}，最多再等 ${minutes} 分钟`;
          } else if (canSettle) {
            task.summary.delivery.verify_deadline = undefined;
            task.summary.delivery.waiting_on = undefined;
          }
          this.persist(task);
          if (run && run.status !== "running" && canSettle) {
            await this.pipelineVerdict(task, sha, run.status, run.log ?? "", run.checks, epoch);
            return true;
          }
          return Boolean(background && run && run.status !== "running" && task.summary.status === "paused");
        },
        unavailable: (error, retry) => {
          if (!background) task.pipelineQueryRetry = retry;
          const observation = pipelineObservation(task.summary.delivery, "unavailable");
          if (task.summary.delivery?.pipeline !== observation.pipeline) {
            task.summary.delivery = { ...task.summary.delivery, ...observation };
            this.persist(task);
          }
          this.options.log?.(`任务 ${task.summary.id} 流水线查询失败：${String(error)}`);
          return timedOut(
            `提交 ${sha.slice(0, 8)} 的流水线持续查询失败：${String(error).slice(0, 180)}`);
        },
      });
    } finally {
      if (task.pipelinePoll === watcher) {
        task.pipelinePoll = undefined;
        task.pipelineQueryRetry = undefined;
        const next = publicationScope(task.summary);
        if (background && this.current(task, task.controlEpoch) && next.mr && scope.mr !== next.mr
            && sameBranchCommit(scope, next) && !task.summary.delivery?.takeover_remote_end) {
          this.bypass(task, "查询当前 MR 的流水线", this.pollPipeline(task, task.controlEpoch, { background: true, immediately: true }));
        }
      }
    }
  }

  /** #461 的旧提前结束文案限定升级恢复；新版本再次失败不会重复自动重跑。 */
  private recoverFailedEarlyPipeline(task: TaskState): boolean {
    const { summary } = task, delivery = summary.delivery;
    if (summary.status !== "failed"
        || summary.detail !== "Agent 提前结束，内核当前步骤是 build，尚未到 delivery_watch"
        || !task.cwd || summary.workspace_reclaimed_at || this.isRequirementAnalysis(task)
        || !validPushReceipt(delivery?.git_push) || delivery.sha !== delivery.git_push.sha
        || this.hasDeliveryMr(task) || delivery.stalled
        || ["pause", "cancel"].includes(summary.control?.last_action ?? "")
        || task.humanGate.all().some(record => record.status === "waiting")
        || new TaskHostLedger(summary).pending()) return false;
    try {
      if (JSON.parse(readFileSync(join(task.cwd, ".mae-flow.json"), "utf8")).current !== "build") return false;
    } catch { return false; }
    const assistant = readDeveloperAssistant(summary.workspace);
    if (["acquiring", "working", "ready", "returning", "running", "interrupted"].includes(assistant.state)
        || (assistant.handoff && assistant.handoff.state !== "returned")) return false;
    task.mission = [task.mission,
      "服务升级已修正提前推送后的等待指引。保留已有代码、提交、推送收据和用户决定，从 current 继续当前任务。"
      + "核对实现、自检与提交完成后执行 done，按后续归档和交付指引继续；流水线尚无运行或查询失败不阻止 build done。"
      + "到 current 明确的宿主等待点再结束回合等待。已推送不代表验证通过，实际失败和未验证项如实报告。",
    ].filter(Boolean).join("\n\n");
    summary.status = "queued";
    summary.detail = "服务升级已恢复提前推送后误等流水线的任务，将从原 build 步骤继续";
    task.resume = true;
    this.persist(task, true);
    if (!this.queue.includes(summary.id)) this.queue.push(summary.id);
    return true;
  }

  /** 修复旧版“build + verifying、Agent 已退出”的现场；真实推送收据始终保留。 */
  private recoverEarlyPipeline(task: TaskState): boolean {
    if (["completed", "canceled"].includes(task.summary.status) || !task.cwd
        || !existsSync(join(task.cwd, ".mae-flow.json")) || !task.summary.delivery?.git_push
        || !task.summary.delivery.pipeline || this.pipelineCanTakeOver(task)) return false;
    try { if (!JSON.parse(readFileSync(join(task.cwd, ".mae-flow.json"), "utf8")).current) return false; } catch { return false; }
    if (task.summary.delivery.pipeline_background === false && !task.mission && !task.pendingMainSteers?.length) return false;
    this.bypass(task, "提前验证监听恢复", this.pollPipeline(task, task.controlEpoch, { background: true, immediately: true }));
    if (task.summary.status !== "verifying" || task.summary.waiting?.status === "waiting"
        || task.summary.delivery.stalled) return false;
    task.summary.delivery.pipeline_background = true;
    this.queueMainSession(task, "已恢复当前工作；已推送提交的流水线继续监听");
    return true;
  }

  /** 触发和轮询共用当前提交的流水线结果。通过后核对内核的交付记录，
   * 失败时保留本次证据，依责任人的决定和现有修复预算安排后续工作。 */
  private async pipelineVerdict(
    task: TaskState,
    sha: string,
    status: "success" | "failed",
    log: string,
    checks: PipelineCheck[] | undefined,
    epoch: number,
    retry?: { deadline: number; canRetry: () => boolean },
  ): Promise<void> {
    const key = JSON.stringify([epoch, publicationScope(task.summary), task.summary.delivery?.pipeline_run_id,
      sha, status, checks, log]);
    if (task.pipelineVerdictWork?.key === key) return task.pipelineVerdictWork.done;
    const done = this.applyPipelineVerdict(task, sha, status, log, checks, epoch, retry);
    task.pipelineVerdictWork = { key, done };
    try { await done; }
    finally { if (task.pipelineVerdictWork?.done === done) task.pipelineVerdictWork = undefined; }
  }

  private async applyPipelineVerdict(
    task: TaskState,
    sha: string,
    status: "success" | "failed",
    log: string,
    checks: PipelineCheck[] | undefined,
    epoch: number,
    retry?: { deadline: number; canRetry: () => boolean },
  ): Promise<void> {
    const owner = verificationOwner(task, sha);
    const ownsVerdict = () => this.current(task, epoch) && owner();
    while (task.pipelineEvidenceWrite && ownsVerdict()) await task.pipelineEvidenceWrite;
    if (!ownsVerdict()) return;
    const write = this.recordPipelineEvidence(task, sha, status, checks, retry?.deadline, ownsVerdict);
    task.pipelineEvidenceWrite = write;
    const attestation = await write.finally(() => {
      if (task.pipelineEvidenceWrite === write) task.pipelineEvidenceWrite = undefined;
    });
    if (!ownsVerdict() || task.summary.waiting?.step === MR_DESCRIPTION_STEP) return;
    if (attestation && "conflict" in attestation) {
      this.markVerificationStalled(task, attestation.conflict, "safety");
      return;
    }
    const delivery = task.summary.delivery!;
    if (!attestation && retry && !retry.canRetry()) return;
    if (status === "success" || attestation?.verdict === "STALE") {
      // 平台总体 success 绑定精确 SHA，且 execution_contract 已声明该
      // 权威流水线覆盖三项时可以聚合核销。typed checks 若存在则提供更
      // 精确裁决；登记失败、pending、STALE 仍一律不放行。
      // 只有登记成功才有新收据可对账。持续检视里每一轮改码修复都以
      // Agent 停在 external_verify、生命周期暂无收据背书结尾——正是这条
      // pipeline record 重新封印。它若失败一次(30 秒预算、内核拒收),
      // 无条件 sync 必然找不到匹配收据,被它自己的 catch 误诊成"持续检视
      // 索引损坏或不可写"直接 stalled 找人;而 schedulePipelineEvidenceRetry
      // 看到 stalled 就退出——一次抖动等于停摆,重试预算形同虚设,原来
      // "如实标 verifying + 带预算重试"那条诚实分支永远跑不到(main 上
      // 实测)。登记失败走诚实分支;登记成功但对账仍失败,也只准如实
      // 挂起并带预算重试。
      if (attestation) {
        try {
          this.syncFeedbackStoreFromKernel(task);
        } catch (error) {
          this.holdExternalVerification(
            task, `反馈索引与内核收据对账失败：${String(error)}`);
          this.schedulePipelineEvidenceRetry(task, sha, epoch, false);
          return;
        }
      }
      if (attestation?.verdict === "RED") {
        // overall 与逐项结果矛盾时，裁决权仍在内核。typed RED 进入与
        // 常规红灯完全相同的轻量修复环，不挂一张人工 Diff 卡。
        delivery.pipeline = "failed(逐项质量结果未通过)";
        await this.handlePipelineRed(
          task, sha, attestation.reason ?? log, epoch);
        return;
      }
      if (attestation?.verdict !== "PASS") {
        const verdict = attestation?.verdict;
        const reason = attestation?.reason
          ?? (checks === undefined
            ? "内核未完成整体流水线核销；逐项 Job 未配置，仅影响诊断"
            : "内核未能登记流水线逐项结果");
        const waiting = verdict
          ? `等待流水线证据核销：${verdict} · ${reason}`
          : `等待流水线证据核销：${reason}`;
        task.summary.status = "verifying";
        delivery.mr_state = "验证中";
        delivery.waiting_on = waiting;
        task.summary.detail = waiting;
        this.persist(task);
        this.schedulePipelineEvidenceRetry(
          task, sha, epoch, verdict === "STALE");
        return;
      }
      const ready = this.deliveryReadyAttestation(task);
      if (ready && !ready.complete) {
        if (ready.current === "feedback_triage"
            && this.dispatchPromotedFeedback(task)) {
          return;
        }
        // `pipeline record` 的返回值不能单独成为 Cloud 终态。必须重新读
        // 内核落盘现场，确认 command 已把 external_verify 推到
        // delivery_watch，且 PASS 仍绑定当前 HEAD；这样 hook/保存/推进任一
        // 处失败都不会从返回字符串的空窗里漏进 await_merge。
        this.holdExternalVerification(
          task, `等待内核交付就绪对账：${ready.reason}`);
        this.schedulePipelineEvidenceRetry(task, sha, epoch, false);
        return;
      }
      if (delivery.loop) delivery.loop.state = "green";
      delivery.skipped = undefined;
      delivery.mr_state = "等待合入";
      delivery.waiting_on = undefined;
      task.summary.status = "await_merge";
      task.summary.detail = "当前提交的流水线已通过，等待合入";
      this.persist(task);
      this.ensureMergeWatch(task);
      return;
    }
    await this.handlePipelineRed(task, sha, log, epoch);
  }

  /** 内核裁成 RED 后的唯一处理器。来源可以是总体 failed，也可以是
   * “总体 success、某个 typed check failed”的矛盾平台响应；两者都只
   * 派轻量修复会话，不回人工 Diff、不重放内核完整质量链。 */
  private async handlePipelineRed(
    task: TaskState,
    sha: string,
    log: string,
    epoch: number,
  ): Promise<void> {
    const owner = verificationOwner(task, sha);
    if (!this.current(task, epoch) || !owner()) return;
    const delivery = task.summary.delivery!;
    task.summary.status = "verifying";
    delivery.mr_state = "验证中";
    delivery.waiting_on = undefined;
    // 三层覆盖:任务 > 设置 > 部署；全部缺席用平台兜底 20，0 = 关。
    // CI 按配置预算收敛；未推送不代表会话已完成或放弃。
    const max = this.repairBudget(task);
    if (max === 0) {
      this.retainBlockedCiRepair(task, sha, max);
      return;
    }
    const view = await this.fetchGates(task);
    if (!this.current(task, epoch) || !owner()) return;
    if (view?.mrState === "merged" || view?.mrState === "closed") {
      await this.settleMergeState(task, view.mrState, view.sourceSha);
      return;
    }
    const drift = sourceShaDrift(sha, view?.sourceSha);
    if (drift.drifted) {
      this.markVerificationStalled(task, openMrDriftReason(drift.observed, drift.verified), "safety");
      return;
    }
    const { repairs } = classifyGates(view?.gates ?? []);
    await this.dispatchGateRepairs(task, repairs, sha, max, epoch, log);
  }

  /** 门禁监听、正在工作的 Agent 和流水线回调都服从当前的自动修复范围。 */
  private ciRepairRestriction(task: TaskState, sha: string, max?: number, continuingRound = false) {
    const delivery = task.summary.delivery!;
    const limit = Math.min(this.repairBudget(task), max ?? Infinity, delivery.loop?.max ?? Infinity);
    if (limit === 0) return { kind: "disabled", detail: "自动修复已关闭，请人工处理流水线红灯。" } as const;
    if (deferredPipeline(this.taskHostRuntime(task), sha)) return {
      kind: "deferred", detail: "责任人已暂缓这批流水线反馈的自动修复，失败事实保留",
    } as const;
    if (onlyUnfixableToolFailures(delivery.checks, this.options.delivery?.unfixableTools)) return {
      kind: "platform", detail: "CODECHECK 红灯全部来自不可自动修复的工具，请在平台上处理或豁免告警后重跑流水线。",
    } as const;
    const used = delivery.loop?.round ?? 0;
    if (continuingRound ? used > limit : used >= limit) return {
      kind: "exhausted", detail: `${limit} 轮修复预算用完,流水线仍红,请人工`,
    } as const;
  }

  private retainBlockedCiRepair(task: TaskState, sha: string, max?: number): boolean {
    const restriction = this.ciRepairRestriction(task, sha, max);
    if (!restriction) return false;
    const delivery = task.summary.delivery!;
    const { kind, detail } = restriction;
    const changed = delivery.waiting_on !== detail;
    const gap = delivery.evidence_gap;
    const wasRetrying = gap?.sha === sha && gap.state === "retrying";
    if (!changed && !wasRetrying && (kind !== "exhausted" || delivery.loop?.state === "exhausted")
        && task.summary.detail?.startsWith(detail)) return true;
    if (wasRetrying) {
      gap.state = "waiting_human";
      gap.retry_deadline = undefined;
    }
    if (kind === "exhausted" && delivery.loop) {
      delivery.loop.state = "exhausted";
      if (task.lastReply?.trim()) delivery.loop.diagnosis = task.lastReply.trim().slice(0, 2000);
      delivery.pipeline = `failed(${detail})`;
    } else if (kind === "platform") {
      delivery.pipeline = "failed(仅剩不可自动修复工具的告警,等人处理)";
    }
    delivery.waiting_on = detail;
    task.summary.detail = detail + (kind === "exhausted" && delivery.loop?.diagnosis
      ? `；最近会话记录：${delivery.loop.diagnosis.slice(0, 600)}` : "");
    this.persist(task);
    if (changed && (kind === "platform" || kind === "exhausted")) this.notifyRepairStopped(task);
    return true;
  }

  /** 同一版本的 MR 和流水线共用一个处理者。Git 有真实冲突时把其他失败一并交给它。 */
  private async dispatchGateRepairs(task: TaskState, repairs: GateRepair[], sha: string,
    max: number | undefined, epoch: number, pipelineFailure?: string): Promise<boolean> {
    const owner = verificationOwner(task, sha);
    if (!this.current(task, epoch) || !owner()) return false;
    while (task.branchWriteActive) {
      await Promise.allSettled([task.branchWriteActive]);
      if (!this.current(task, epoch) || !owner()) return true;
    }
    if (this.repairBudget(task) === 0 || max === 0) {
      this.retainBlockedCiRepair(task, sha, 0);
      return true;
    }
    const restriction = this.ciRepairRestriction(task, sha, max);
    const repairsAllowed = restriction ? repairs.filter(item => item.kind === "conflict") : repairs;
    const facts = gateRepairFacts(repairsAllowed);
    if (repairsAllowed.length) task.gateNotice = this.gateNoticeFor(task, sha, repairsAllowed);
    if (repairsAllowed.some(item => item.kind === "conflict")) {
      const context = [facts, restriction ? undefined : pipelineFailure].filter(Boolean).join("\n");
      if (await this.dispatchConflictRepair(task, sha, max, epoch, undefined, context) || !owner()) return true;
    }
    const checks = repairsAllowed.filter(item => item.kind === "ci");
    if (!checks.length && pipelineFailure === undefined) {
      return repairs.some(item => item.kind === "ci") && this.retainBlockedCiRepair(task, sha, max);
    }
    await this.dispatchCiRepair(task, sha, pipelineFailure || checks.map(item => item.gate.detail).filter(Boolean).join("\n"),
      max, epoch, facts);
    return true;
  }

  private pipelineArtifactTexts(
    task: TaskState,
    names: string[],
  ): PipelineArtifactText[] {
    const dir = join(task.summary.workspace, "pipeline");
    return names.flatMap((raw): PipelineArtifactText[] => {
      const name = basename(raw);
      if (!name || name !== raw) return [];
      try {
        return [{ name, text: readFileSync(join(dir, name), "utf-8") }];
      } catch {
        return [];
      }
    });
  }

  private repairEvidenceBudgetMs(): number {
    const knobs = this.options.settings?.runtime() ?? {};
    return (knobs.poll_timeout_s !== undefined
      ? knobs.poll_timeout_s * 1000 : undefined)
      ?? this.options.delivery?.pollTimeoutMs ?? 30 * 60_000;
  }

  private scheduleRepairEvidenceRetry(
    task: TaskState,
    sha: string,
    log: string,
    max: number | undefined,
    epoch: number,
  ): void {
    const delivery = task.summary.delivery;
    const gap = delivery?.evidence_gap;
    if (!delivery || gap?.sha !== sha) return;
    const expectedDeadline = gap.retry_deadline;
    const source = this.pipelineMaterialSource(task);
    const previous = task.repairEvidenceRetryActive;
    if (previous?.delivery === delivery && previous.epoch === epoch && previous.gap === gap
        && previous.deadline === expectedDeadline) return;
    clearTimeout(previous?.timer);
    const interval = Math.max(50, this.options.delivery?.evidenceRetryMs ?? 3 * 60_000);
    const deadline = Date.parse(expectedDeadline ?? "");
    const delay = gap.state === "retrying" && Number.isFinite(deadline)
      ? Math.min(interval, Math.max(0, deadline - Date.now())) : interval;
    const timer = setTimeout(() => {
      if (task.repairEvidenceRetryActive?.timer !== timer) return;
      task.repairEvidenceRetryActive = undefined;
      if (!this.current(task, epoch)
          || task.summary.status !== "verifying"
          || task.summary.delivery?.evidence_gap !== gap
          || gap.retry_deadline !== expectedDeadline
          || task.summary.delivery.sha !== sha || !this.isCurrentPipelineMaterial(task, source)
          || !task.summary.delivery.pipeline?.startsWith("failed")
          || task.summary.delivery.loop?.state === "repairing") return;
      this.bypass(task, "流水线失败证据重试",
        this.dispatchCiRepair(task, sha, log, max, epoch));
    }, delay);
    timer.unref();
    task.repairEvidenceRetryActive = { delivery, epoch, gap, deadline: expectedDeadline, timer };
  }

  private evidenceGapReasons(
    assessment: PipelineEvidenceAssessment,
  ): string[] {
    return assessment.missingDimensions.flatMap((dimension) => {
      const reasons = assessment.reasons[dimension] ?? [];
      return reasons.length
        ? reasons.map((reason) =>
            `${PIPELINE_DIMENSION_TEXT[dimension]}：${reason}`)
        : [`${PIPELINE_DIMENSION_TEXT[dimension]}：未拿到具体报错`];
    });
  }

  private writePipelineEvidenceGapMaterial(
    task: TaskState,
    assessment: PipelineEvidenceAssessment,
  ): void {
    const dir = join(task.summary.workspace, "pipeline");
    mkdirSync(dir, { recursive: true });
    const dimensions = assessment.missingDimensions
      .map((item) => PIPELINE_DIMENSION_TEXT[item]).join("、");
    const content = [
      "# 流水线证据缺口",
      "",
      `提交版本：${task.summary.delivery?.sha ?? "未知"}`,
      `缺少具体报错的维度：${dimensions}`,
      "",
      "系统已经确认这些维度红灯，但降级取证链没有返回可定位的报错原文：",
      ...this.evidenceGapReasons(assessment).map((reason) => `- ${reason}`),
      "",
      "请在平台打开对应失败项，复制包含文件、行号、错误信息或堆栈的原文，",
      "然后在本材料上添加批注并点击“贴回报错”。Agent 只会据此处理，",
      "不会把本说明本身当成流水线错误证据。",
      "",
    ].join("\n");
    const temporary = join(dir, `.${PIPELINE_EVIDENCE_GAP_FILE}.${randomUUID()}`);
    try {
      const source = this.pipelineMaterialSource(task);
      scopePipelineArtifacts(dir, source.sha, false, source);
      writeFileSync(temporary, pipelineEvidenceMaterial(content, source), { mode: 0o444 });
      renameSync(temporary, join(dir, PIPELINE_EVIDENCE_GAP_FILE));
    } catch (error) {
      // 这份材料是人工入口的可用性增强；落不下不能反过来改写交付
      // 判定，小协作平台与任务 waiting_on 仍是完整的降级入口。
      this.options.log?.(
        `任务 ${task.summary.id} 证据缺口材料写入失败: ${String(error)}`);
    } finally {
      try { rmSync(temporary, { force: true }); } catch { /* 临时文件清理失败不应打断取证 */ }
    }
  }

  private notifyPipelineEvidenceGap(
    task: TaskState,
    assessment: PipelineEvidenceAssessment,
    partial: boolean,
  ): void {
    const { notifier } = this.options;
    const account = task.summary.luban_account;
    const delivery = task.summary.delivery;
    if (!notifier || !account || !delivery?.sha
        || !assessment.missingDimensions.length) return;
    const dimensions = assessment.missingDimensions
      .map((item) => PIPELINE_DIMENSION_TEXT[item]).join("、");
    const reasons = this.evidenceGapReasons(assessment).join("；").slice(0, 900);
    const action = "请打开任务工作台，在《流水线证据缺口》材料上添加批注，"
      + "把平台页面的具体报错原文粘贴进去并提交；系统会自动回灌给 Agent。";
    this.bypass(task, "流水线证据缺口通知", notifier.notifyOutcome({
      taskId: task.summary.id,
      account,
      status: `pipeline_evidence_${delivery.sha.slice(0, 12)}_`
        + assessment.missingDimensions.join("_").toLowerCase(),
      summary: partial
        ? `流水线 ${dimensions} 红灯但具体报错缺失；Agent 会先修已有证据的部分。`
          + `${reasons}。${action}`
        : `流水线 ${dimensions} 红灯，但取证重试后仍没有具体报错，`
          + `为避免猜改已暂停自动修复。${reasons}。${action}`,
      link: personalTaskLink(
        this.notificationLinkBase(), account, task.summary.id),
    }));
  }

  /** 无论报错来自平台还是人，都交给当前会话。已有修复轮只补材料，不重新计数。 */
  private async continueWithPipelineEvidence(task: TaskState, gap: NonNullable<TaskDeliverySummary["evidence_gap"]>, message: string): Promise<void> {
    const delivery = task.summary.delivery;
    if (!delivery || delivery.sha !== gap.sha || delivery.final_mr || delivery.stalled) return;
    const loop = delivery.loop;
    const continuingRound = gap.state === "partial" && loop?.kind === "ci" && loop.last_sha === gap.sha;
    if (this.ciRepairRestriction(task, gap.sha, undefined, continuingRound)) return;
    if (task.summary.status !== "verifying") {
      if (task.mission) task.mission += "\n\n" + message;
      if (task.summary.status === "running" && task.driver && !task.driver.isIdle) {
        await task.driver.steer(message, { via: "pipeline_evidence" });
      } else if (!task.mission || task.retainedSession || task.summary.status === "running") {
        task.pendingMainSteers = [...(task.pendingMainSteers ?? []), message];
      }
      return;
    }
    delivery.waiting_on = undefined;
    if (continuingRound) {
      loop.state = "repairing";
      loop.diagnosis = undefined;
      const mission = [task.mission, `继续提交 ${gap.sha} 的第 ${loop.round} 轮修复。请从工作区的当前进度继续。`,
        ...summarizeFailedChecks(delivery.checks), gap.failure_log, gap.gate_facts, message].filter(Boolean).join("\n\n");
      this.enqueueRepair(task, mission, "已收到补充的流水线报错，继续当前修复轮");
    } else {
      const epoch = task.controlEpoch;
      task.summary.detail = "已收到补充的流水线报错，准备开始修复";
      setImmediate(() => {
        if (task.summary.status === "verifying" && task.summary.delivery?.evidence_gap === gap) {
          this.bypass(task, "补充流水线报错", this.dispatchCiRepair(task, gap.sha, gap.failure_log ?? "", this.repairBudget(task), epoch));
        }
      });
    }
  }

  /** 补取只更新原修复轮的材料与提示，不能重新派发或增加轮次。 */
  private async supplementPartialRepairEvidence(task: TaskState, epoch: number, generation?: string): Promise<void> {
    const delivery = task.summary.delivery;
    const gap = delivery?.evidence_gap;
    const loop = delivery?.loop;
    if (gap?.state !== "partial" || loop?.kind !== "ci" || !gap.retry_deadline) return;
    const { sha } = gap;
    const source = this.pipelineMaterialSource(task);
    const round = loop.round;
    const dir = join(task.summary.workspace, "pipeline");
    const stillCurrent = () => {
      const active = task.summary.delivery;
      return this.current(task, epoch) && active?.sha === sha && this.isCurrentPipelineMaterial(task, source)
        && !active.stalled && active.evidence_gap === gap && active.loop === loop
        && loop.last_sha === sha && loop.round === round
        && ["queued", "running", "verifying", "waiting_for_human"].includes(task.summary.status);
    };
    if (!stillCurrent()) return;
    let artifacts: string[] = [];
    const remaining = Date.parse(gap.retry_deadline) - Date.now();
    if (remaining > 0) {
      try { generation ??= scopePipelineArtifacts(dir, sha, false, this.pipelineMaterialSource(task)); }
      catch (error) { this.options.log?.(`任务 ${task.summary.id} 流水线材料目录不可用：${String(error)}`); }
      if (generation) artifacts = await this.mirrorPipelineArtifacts(task, remaining, stillCurrent, generation);
    }
    if (!stillCurrent() || (generation && !currentPipelineArtifactScope(dir, generation))) return;
    const humanEvidence = gap.human_evidence?.trim() ? {
      dimensions: gap.human_dimensions ?? gap.missing_dimensions, text: gap.human_evidence,
    } : undefined;
    const log = gap.failure_log ?? "";
    const checks = task.summary.delivery?.checks;
    const failureSummary = hasActionablePipelineSummary(log) ? log : undefined;
    const inline = assessPipelineRepairEvidence({ checks, artifacts: [], failureSummary, humanEvidence });
    const refreshed = assessPipelineRepairEvidence({ checks, artifacts: this.pipelineArtifactTexts(task, artifacts), failureSummary, humanEvidence });
    const assessment = { ...refreshed,
      availableDimensions: [...new Set([...gap.available_dimensions, ...refreshed.availableDimensions])],
      missingDimensions: gap.missing_dimensions.filter(dimension => !refreshed.availableDimensions.includes(dimension)),
    };
    const added = gap.missing_dimensions.filter(dimension => refreshed.availableDimensions.includes(dimension)
      && !inline.availableDimensions.includes(dimension));
    const stillMissing = assessment.missingDimensions.length > 0;
    gap.retry_deadline = undefined;
    if (stillMissing) {
      gap.missing_dimensions = assessment.missingDimensions;
      gap.available_dimensions = assessment.availableDimensions;
      gap.reasons = this.evidenceGapReasons(assessment);
      this.writePipelineEvidenceGapMaterial(task, assessment);
      if (!gap.notified_at) {
        gap.notified_at = new Date().toISOString();
        this.notifyPipelineEvidenceGap(task, assessment, true);
      }
    } else {
      task.summary.delivery!.evidence_gap = undefined;
    }
    if (task.summary.status === "queued") {
      task.summary.detail = stillMissing
        ? `流水线第 ${round} 轮修复排队中，仍缺 ${assessment.missingDimensions.map(item => PIPELINE_DIMENSION_TEXT[item]).join("、")} 报错，已请人工补证`
        : `流水线第 ${round} 轮修复排队中，失败证据已补齐`;
    }
    if (added.length) {
      const message = ["[平台补充流水线报错]", `同一修复轮的补充材料位于 ${dir}。`,
        ...added.map(dimension => `- ${PIPELINE_DIMENSION_TEXT[dimension]}：${assessment.sources[dimension]?.join("、")}`),
      ].join("\n");
      await this.continueWithPipelineEvidence(task, gap, message);
    }
    this.persist(task);
  }

  /** CI 修复派单:保留轮数预算，不从交付 SHA 推断修复是否完成、
   * 分诊+定位使命。唯一会累加 round 的一路——检视/冲突是流程性
   * 问题,不许耗掉代码修复的额度。 */
  private async dispatchCiRepair(
    task: TaskState,
    sha: string,
    log: string,
    max: number | undefined,
    epoch: number,
    gateFacts?: string,
  ): Promise<void> {
    if (!this.current(task, epoch)) return;
    const delivery = task.summary.delivery!;
    if (delivery.sha !== sha || (delivery.git_push && delivery.git_push.sha !== sha)) return;
    if (this.retainBlockedCiRepair(task, sha, max)) return;
    const continuingSameDelivery = delivery.loop?.kind === "ci" && delivery.loop.last_sha === sha;
    const currentGap = () => delivery.evidence_gap?.sha === sha ? delivery.evidence_gap : undefined;
    const humanInput = () => {
      const gap = currentGap();
      return gap?.human_evidence?.trim() ? {
        dimensions: gap.human_dimensions ?? gap.missing_dimensions,
        text: gap.human_evidence,
      } : undefined;
    };
    let previousGap = currentGap();
    gateFacts ??= previousGap?.gate_facts;
    let humanEvidence = humanInput();
    const actionableSummary = hasActionablePipelineSummary(log);
    const failureSummary = actionableSummary ? log : undefined;
    let assessment = assessPipelineRepairEvidence({
      checks: delivery.checks, artifacts: [], failureSummary, humanEvidence,
    });
    const pending = task.repairEvidenceRetryActive;
    const needsArtifacts = !humanEvidence && (assessment.failedDimensions.length
      ? !assessment.availableDimensions.length : !actionableSummary);
    if (needsArtifacts && pending?.delivery === delivery && pending.epoch === epoch
        && pending.gap === previousGap && pending.deadline === previousGap?.retry_deadline && !pending.timer) return;
    clearTimeout(pending?.timer);
    task.repairEvidenceRetryActive = undefined;

    // 已知红灯但还无法定位时，从首次请求开始计时，重启续用同一个截止。
    const budget = this.repairEvidenceBudgetMs();
    const priorDeadline = Date.parse(previousGap?.retry_deadline ?? "");
    const deadline = Number.isFinite(priorDeadline) ? priorDeadline : Date.now() + budget;
    const firstRead = !previousGap || previousGap.attempts === 0;
    const readTimeoutMs = () => Math.min(120_000,
      previousGap?.state === "waiting_human" || (firstRead && budget === 0)
        ? budget || 1000 : deadline - Date.now());
    let artifacts: string[] = [];
    let artifactGeneration: string | undefined;
    const shouldRead = needsArtifacts && readTimeoutMs() > 0 && Boolean(this.effectivePlatformUrl());
    if (shouldRead) {
      if (assessment.failedDimensions.length && !previousGap) {
        previousGap = delivery.evidence_gap = {
          sha, state: "retrying", missing_dimensions: assessment.missingDimensions,
          available_dimensions: [], reasons: this.evidenceGapReasons(assessment), attempts: 0,
          failure_log: log.slice(0, 2000), retry_deadline: new Date(deadline).toISOString(),
          gate_facts: gateFacts,
        };
        task.summary.status = "verifying";
        task.summary.detail = delivery.waiting_on = "正在获取流水线具体报错，尚未派发修复";
        this.persist(task);
      }
      const source = this.pipelineMaterialSource(task);
      const owner = { delivery, epoch, gap: previousGap, deadline: previousGap?.retry_deadline };
      task.repairEvidenceRetryActive = owner;
      const stillCurrent = () => task.repairEvidenceRetryActive === owner && this.current(task, epoch)
        && task.summary.delivery === delivery && currentGap() === owner.gap && delivery.sha === sha
        && currentGap()?.retry_deadline === owner.deadline
        && source.sha === sha && this.isCurrentPipelineMaterial(task, source);
      try {
        const timeout = readTimeoutMs();
        if (timeout > 0) artifacts = await this.mirrorPipelineArtifacts(task, timeout, stillCurrent);
        if (!stillCurrent()) return;
      } finally {
        if (task.repairEvidenceRetryActive === owner) task.repairEvidenceRetryActive = undefined;
      }
      if (this.retainBlockedCiRepair(task, sha, max)) return;
      humanEvidence = humanInput();
      assessment = assessPipelineRepairEvidence({ checks: delivery.checks,
        artifacts: this.pipelineArtifactTexts(task, artifacts), failureSummary, humanEvidence });
    } else {
      // 即使跳过下载，同 SHA 的上次运行材料也只留在历史目录。
      try { artifactGeneration = scopePipelineArtifacts(join(task.summary.workspace, "pipeline"), sha, true, this.pipelineMaterialSource(task)); }
      catch (error) { this.options.log?.(`任务 ${task.summary.id} 旧流水线材料归档失败：${String(error)}`); }
    }
    const supplementTimeout = artifactGeneration && this.effectivePlatformUrl() && !shouldRead
      && assessment.availableDimensions.length && assessment.missingDimensions.length ? readTimeoutMs() : 0;
    const supplementMissing = supplementTimeout > 0;
    const hasDimensionFacts = assessment.failedDimensions.length > 0;
    if (hasDimensionFacts && assessment.missingDimensions.length) {
      if (!supplementMissing) this.writePipelineEvidenceGapMaterial(task, assessment);
      const allMissing = assessment.availableDimensions.length === 0;
      const reasons = this.evidenceGapReasons(assessment);
      const now = Date.now();
      const attempts = (previousGap?.attempts ?? 0) + Number(shouldRead);
      if (allMissing && !humanEvidence) {
        const waitingHuman = now >= deadline;
        task.summary.status = "verifying";
        delivery.evidence_gap = {
          sha,
          state: waitingHuman ? "waiting_human" : "retrying",
          missing_dimensions: assessment.missingDimensions,
          available_dimensions: [],
          reasons,
          attempts,
          failure_log: log.slice(0, 2000),
          gate_facts: gateFacts,
          retry_deadline: new Date(deadline).toISOString(),
          ...(previousGap?.notified_at
            ? { notified_at: previousGap.notified_at } : {}),
          ...(previousGap?.human_evidence
            ? { human_evidence: previousGap.human_evidence } : {}),
          ...(previousGap?.human_dimensions
            ? { human_dimensions: previousGap.human_dimensions } : {}),
        };
        const dimensions = assessment.missingDimensions
          .map((item) => PIPELINE_DIMENSION_TEXT[item]).join("、");
        delivery.pipeline = waitingHuman
          ? `failed(${dimensions} 具体报错缺失,等人工回灌)`
          : `failed(${dimensions} 具体报错缺失,第 ${attempts} 次取证重试)`;
        delivery.waiting_on = waitingHuman
          ? `${dimensions} 红灯，但取证降级链均未给出可定位的具体报错。`
            + "请在工作台对应材料上添加批注，粘贴平台报错原文并提交；"
            + "平台证据若恢复，系统也会自动继续。"
          : `${dimensions} 红灯但具体报错暂缺，系统正在有限重试取证，`
            + "尚未派 Agent、未消耗修复轮次。";
        task.summary.detail = delivery.waiting_on;
        if (waitingHuman && !delivery.evidence_gap.notified_at) {
          delivery.evidence_gap.notified_at = new Date().toISOString();
          this.notifyPipelineEvidenceGap(task, assessment, false);
        }
        this.persist(task);
        this.scheduleRepairEvidenceRetry(task, sha, log, max, epoch);
        return;
      }
      // 部分维度有证据时先修已有问题。平台未取过的材料并行补取。
      delivery.evidence_gap = {
        sha,
        state: "partial",
        missing_dimensions: assessment.missingDimensions,
        available_dimensions: assessment.availableDimensions,
        reasons,
        attempts,
        failure_log: log.slice(0, 2000),
        gate_facts: gateFacts,
        notified_at: previousGap?.notified_at ?? (supplementMissing ? undefined : new Date().toISOString()),
        ...(supplementMissing ? { retry_deadline: new Date(Date.now() + supplementTimeout).toISOString() } : {}),
        ...(previousGap?.human_evidence
          ? { human_evidence: previousGap.human_evidence } : {}),
        ...(previousGap?.human_dimensions
          ? { human_dimensions: previousGap.human_dimensions } : {}),
      };
      if (!supplementMissing && !previousGap?.notified_at) {
        this.notifyPipelineEvidenceGap(task, assessment, true);
      }
      delivery.waiting_on = undefined;
    } else if (hasDimensionFacts) {
      delivery.evidence_gap = undefined;
      delivery.waiting_on = undefined;
    }

    try {
      const dimensionKey = assessment.failedDimensions.length
        ? assessment.failedDimensions.slice().sort().join("+") : "pipeline";
      this.openFeedbackBatch(task, "pipeline", [{
        id: `pipeline:${sha}:${dimensionKey}`,
        source: "pipeline",
        source_id: `${sha}:${dimensionKey}`,
        source_revision: 0,
        kind: "quality_failure",
        summary: log.slice(0, 1000) || `流水线 ${dimensionKey} 未通过`,
        material: resolve(task.summary.workspace, "pipeline"),
        verification: "pipeline",
      }]);
    } catch (error) {
      this.markVerificationStalled(task,
        `流水线失败已保留，但内核未能打开统一反馈批次：${String(error)}`,
        stallClassForError(error, "contract"));
      return;
    }

    const loop = delivery.loop
      ?? (delivery.loop = { round: 0, max, state: "repairing" as const });
    loop.round += 1;
    loop.last_sha = sha;
    loop.kind = "ci";
    loop.state = "repairing";
    loop.failure = log.slice(0, 2000) || "(平台未提供失败详情)";
    // 整体摘要缺席时，逐项定位和人工原文仍可指导修复。平台链接
    // 或占位符不作为失败详情展示。
    const hasFailureSummary = actionableSummary || !isBlindPipelineInput(loop.failure, false);
    const blindInput = !hasFailureSummary && !artifacts.length && !assessment.availableDimensions.length && !humanEvidence;
    const roundText = loop.max !== undefined
      ? `第 ${loop.round}/${loop.max} 轮` : `第 ${loop.round} 轮`;
    delivery.pipeline = `failed(${roundText}修复中)`;
    // 逐项事实单独进使命(2026-08-21 私有网络数据逼出来的):平台的 log 详细
    // 程度按维度不均——CODECHECK 给到了文件行号规则,COMPILE 只有一句
    // "构建失败=1"。只喂 log,模型会照着详细那一维修完就交,另一维照旧
    // 红,又是白烧一轮。checks 是结构化的平台事实,把失败维度点名列出,
    // 模型才知道本轮的完整战场;某一维没有细节就明说去要,别默默漏掉。
    const failedDimensions = (delivery.checks ?? [])
      .filter((check) => check.status === "failed")
      .map((check) => check.dimension + (check.job ? `(${check.job})` : ""));
    // stage/job/工具/缺陷定位的结构化明细(适配层给到多细这里就有多细,
    // toolkit 对齐):有它,定位从"对着日志猜"变成"照单点名"。
    const structuredFailures = summarizeFailedChecks(delivery.checks);
    const unfixableSet = new Set(
      (this.options.delivery?.unfixableTools ?? [])
        .map((tool) => tool.trim().toLowerCase()).filter(Boolean));
    const unfixableHit = (delivery.checks ?? []).some((check) =>
      check.status === "failed" && [
        ...(check.tool ? [check.tool] : []),
        ...(check.details ?? []).map((defect) => defect.tool ?? ""),
      ].some((tool) => unfixableSet.has(tool.toLowerCase())));
    task.mission = [
      `当前目标是处理本轮流水线失败(${roundText}修复)；较新的责任人要求可调整目标或逐条暂缓:`,
      PRESERVE_PIPELINE_REPAIR_BEHAVIOR,
      ...(gateFacts ? [gateFacts] : []),
      ...(continuingSameDelivery ? [
        "- 上轮会话已结束，但交付版本尚未更新；这仍是原版本的失败记录，不是对未提交修改的新验证。先检查 git status、git diff 和未推送提交，接着完成已有修改、必要验证、commit 和 task_control push，不要重做已完成工作或覆盖现场。没有工作区改动也可能还在定位，继续依据已有证据处理。",
      ] : loop.round > 1 ? [
        `- 上一轮修复后流水线仍红，这是新一轮权威结果；`
          + `先对比本轮证据与上轮改动，判断是原因未解决、新回归还是证据变化，`
          + `不要无分析地重复上一轮做法。`,
      ] : []),
      ...(failedDimensions.length ? [
        `- 本轮失败的维度(平台逐项事实,权威):`
        + `${failedDimensions.join("、")}。尚未暂缓的每一维都要有明确处理结果,`
        + `不要只修下面日志里讲得细的那一维就交差——日志的详细程度`
        + `按维度不均,讲得少不等于没红。某一维在日志和 ${resolve(task.summary.workspace, "pipeline")} 里`
        + `都找不到细节时,不许猜改,把"缺哪一维的失败原文"写进收口发言。`,
      ] : []),
      ...(structuredFailures.length ? [
        `- 结构化失败明细(哪个 stage 的哪个 job 的哪个工具,含缺陷定位):`,
        ...structuredFailures.map((line) => `  ${line}`),
      ] : []),
      ...(assessment.missingDimensions.length ? [
        `- 证据缺口(${supplementMissing ? "宿主并行补取平台材料，仍缺时请人工补证" : "系统已并行求助人工"}):${assessment.missingDimensions
          .map((dimension) => PIPELINE_DIMENSION_TEXT[dimension]).join("、")}`
          + " 红灯，当前缺少可定位原文。只修已有证据的维度，"
          + "缺口维度不许猜改；按宿主或工作台后续补充的原文继续处理。",
        ...this.evidenceGapReasons(assessment)
          .map((reason) => `  - ${reason}`),
      ] : []),
      ...(assessment.fallbackSources.length ? [
        `- 维度归类错配的兜底采信(平台把失败归到别的维度名下,下面日志`
        + `的**内容**才是权威,按内容定位,别被维度标签带偏):`,
        ...assessment.fallbackSources.map((item) => `  - ${item}`),
      ] : []),
      ...(humanEvidence?.text ? [
        "- 人工从工作台贴回的流水线报错原文（按人的原话定位，不扩大解释）：",
        humanEvidence.text.slice(0, 12_000),
      ] : []),
      ...(unfixableHit ? [
        `- 其中不可自动修复工具(部署 unfixable_tools 名单)产生的告警`
        + `**不要硬修**——那要人工在平台处理/豁免;修好其余问题后,`
        + `在收口发言里把这类告警单独点名留给人工。`,
      ] : []),
      ...(blindInput ? [
        `- 分支上提交 ${sha} 的权威流水线结果是 failed,**但平台没有给出`
        + `失败日志原文**(只给了: ${loop.failure})。你手里没有可信的`
        + `失败证据,本轮第一要务是取证,不是动手改。`,
        `- 证据纪律:只修你能在工作区自证的问题(通读代码找得到、`
        + `lightcheck 报得出的,并写明依据);自证不了的不许猜改碰运气`
        + `——把"平台未提供失败日志,适配层需补 log 原文与`
        + ` pipeline_artifacts 端点"写成诊断，通过 AskUserQuestion 举卡请求补充证据，不做猜测性提交。`,
      ] : [
        `- 分支上提交 ${sha} 的权威流水线结果是 failed。${hasFailureSummary ? "失败详情(平台原文):" : ""}`,
        ...(hasFailureSummary ? [loop.failure] : []),
      ]),
      ...(artifacts.length ? [
        `- 完整失败材料已镜像到 ${resolve(task.summary.workspace, "pipeline")}(仓库外,不会进提交),`
        + `分诊与定位先读它们,别只凭上面的摘要猜:`,
        ...artifacts.map((name) => `  ${resolve(task.summary.workspace, "pipeline", name)}`),
      ] : []),
      REPAIR_CROSS_REPO_SEARCH,
      "- 按需用 task_pipeline 的 artifacts 读取同次流水线的原始报告或日志，再决定从哪里调查。",
      "- 结果表述：报告生成成功、测试执行通过、覆盖率达标是三件事，不能相互推导。"
      + "例如 Review Tips 的 CPP_UT=success 且只有 ut_json 链接，只能说明报告生成成功；"
      + "没有实际测试结果，不说 UT 通过；没有覆盖率指标及对应阈值，不说覆盖率达标。"
      + "逐项说明所有超限指标（包括 DT），未知含义保留原名与数值，不猜测试类型、失败用例数或独立根因。"
      + "编译失败也不能直接推断并行 UT 未执行；执行情况以同次流水线的实际测试报告、job 或日志为准。",
      "- 根据报错、工作区和责任人的最新要求自行安排修复、分工、验证与提交。交付流程不签发 COMPILE/UT/CODECHECK 专项任务卡。",
      `- ${taskTestHandoff(task.cwd)}`,
      "- 依据实际原因修复，说明改动和验证结果。覆盖率用检验实际行为的测试补齐，保留编译和 CodeCheck 检查。",
      "- 需要发布时调用 task_control push，由宿主管理凭据、传输并核验远端 SHA。",
      "- 如需人工处理外部配置、权限或环境，通过 AskUserQuestion 说明具体需要什么、处理后怎样验证。无需为此制造新提交。",
      "- 责任人调整目标或暂缓反馈时用 task_control 登记，按最新决定继续。说明本轮实际处理的失败、余项及原因。",
    ].join("\n");
    task.summary.status = "queued";
    task.summary.detail = assessment.missingDimensions.length
      ? `流水线红,${roundText}修复排队中；${assessment.missingDimensions
          .map((item) => PIPELINE_DIMENSION_TEXT[item]).join("、")}`
        + (supplementMissing ? " 的具体报错正在并行补取" : " 的具体报错缺失，已并行求助人工")
      : `流水线红,${roundText}修复排队中`;
    task.resume = true;
    this.persist(task);
    this.queue.push(task.summary.id);
    if (supplementMissing) this.bypass(task, "并行补取流水线证据",
      this.supplementPartialRepairEvidence(task, epoch, artifactGeneration));
    // 不能当场 pump:这里可能正处在 settle→tryDeliver 的调用链里,而
    // pump 会同步把状态置成 running,settle 随后那句"running→completed"
    // 就把修复轮当场盖掉(读代码逮住的竞态)。setImmediate 排到微任务链
    // 之后,settle 收完自己的账、原会话的 finally 归还并发额度,再派单。
    setImmediate(() => this.bypass(undefined, "任务泵", this.pump()));
  }

  private existingMergeRequestAllowsDelivery(task: TaskState, epoch: number): Promise<boolean> {
    return remoteDeliveryAllowsProceed(this.remoteDeliveryHost(task, epoch), {
      retry: (message, gateFailure) => {
        const previous = task.recoveryGateRetry?.epoch === epoch ? task.recoveryGateRetry : undefined;
        task.recoveryGateRetry = gateFailure ? {
          ...nextDeliveryQueryRetry(previous, recoveryDelayMs(this.options.settings?.runtime() ?? {}, this.options.delivery),
            this.verificationDeadline(task)), epoch,
        } : undefined;
        this.holdWithRecovery(task, message, epoch);
      },
      stall: (message, kind) => {
        task.recoveryGateRetry = undefined;
        this.markVerificationStalled(task, message, kind);
      },
    });
  }

  private remoteDeliveryHost(task: TaskState, epoch: number): RemoteReconcileHost {
    const stalledAtStart = task.summary.delivery?.stalled;
    const remaining = Date.parse(task.summary.delivery?.verify_deadline ?? "") - Date.now();
    return { summary: task.summary, cwd: task.cwd, repo: task.summary.repo_url ?? this.effectiveDefaultRepo() ?? "", platformUrl: this.effectivePlatformUrl(), headers: this.platformIdentity(task),
      readTimeoutMs: remaining > 0 ? Math.min(10_000, remaining) : 10_000,
      gateTimeoutMs: remaining > 0 ? Math.min(30_000, remaining) : 30_000,
      current: () => this.current(task, epoch) && task.summary.delivery?.stalled === stalledAtStart, persist: () => this.persist(task),
      gates: async (mr, signal) => { let reason = "MR 状态查询失败";
        const view = mr ? await fetchMrGates({ platformUrl: this.effectivePlatformUrl(),
          repo: task.summary.repo_url ?? this.effectiveDefaultRepo() ?? "", headers: this.platformIdentity(task),
          delivery: { mr_id: mr.id, mr_url: mr.url, source_branch: mr.source_branch, target_branch: mr.target_branch },
          requireExisting: true, signal, onFailure: error => { reason = error; } })
          : await this.fetchGates(task, true, error => { reason = error; }, signal);
        if (!view) throw new Error(reason);
        if (this.current(task, epoch)) task.recoveryGateRetry = undefined;
        return view;
      }, published: receipt => this.recordPublishedPush(task, receipt),
      settle: (state, sha) => this.settleMergeState(task, state, sha), watch: () => this.ensureMergeWatch(task),
      retirePushQuestion: merged => {
        const waiting = task.summary.waiting;
        if (!waiting || !(waiting.step === CLOUD_PUSH_CONFIRM_STEP || (merged && waiting.step === HOST_PUSH_CONFIRM_STEP))) return;
        task.humanGate.supersede(waiting.waiting_id, { stateVersion: waiting.state_version, notes: "远端事实已核验，旧推送确认已无须执行" });
        task.summary.waiting = undefined;
        if (task.summary.status === "waiting_for_human") task.summary.status = "verifying";
        this.persist(task);
      },
      observe: async branch => {
        const sandbox = this.prepareHostGitSandbox(this.options.gitCredential?.(task.summary.luban_account));
        try { return await observePublishedBranch({ cwd: task.cwd!, repo: task.summary.repo_url ?? this.effectiveDefaultRepo() ?? "", branch, sandbox, run: runGitProcess }); }
        finally { this.cleanupHostGitCredential(sandbox); }
      },
    };
  }

  async linkFinalMr(id: string, rawUrl: string): Promise<TaskSummary> {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const release = this.beginHistoryMutation(id);
    try {
      const d = task.summary.delivery;
      const url = normalizeRepairMrUrl(rawUrl);
      if (task.summary.status === "completed" && d?.final_mr?.url === url) return this.project(task);
      if (task.summary.origin === "issue" || this.isRequirementAnalysis(task)
          || ["completed", "canceled", "coordinating"].includes(task.summary.status) || continuationPending(task.summary))
        throw new TaskControlError("请在尚未结束的需求交付任务中关联最终 MR；拆分的需求请打开对应交付任务");
      const previous = d?.final_mr;
      if (previous?.state === "merged") {
        if (previous.url !== url) throw new TaskControlError("最终 MR 已合入，不能再更换链接");
        await this.refreshFinalMr(task, previous);
        this.ensureMergeWatch(task);
        return this.project(task);
      }
      const epoch = task.controlEpoch;
      const mr = await this.readFinalMr(task, url);
      if (d?.final_mr?.state === "merged") {
        if (d.final_mr.url !== url) throw new TaskControlError("最终 MR 已合入，不能再更换链接");
        return this.project(task);
      }
      if (this.shuttingDown || this.tasks.get(id) !== task || task.controlEpoch !== epoch
          || task.summary.delivery !== d || ["completed", "canceled"].includes(task.summary.status))
        throw new TaskControlError("任务状态已变化，请刷新后重试");
      if (ticketCorrectionBlocks(task.summary.ticket_correction) || task.mergeSettlement || task.transportActive
          || task.hostActionActive || task.mrCreateActive || task.reviewOutboxFlush)
        throw new TaskControlError("当前 MR 操作仍在结束，请稍后关联最终 MR");
      const final = applyFinalMrLink(task, mr);
      this.persist(task, true);
      if (final.state === "merged") {
        await this.settleMergeState(task, "merged", final.head ?? final.merge_commit_sha, final);
      } else {
        const work = this.stopMrExecution(task).then(failures => {
          if (failures.length && this.tasks.get(id) === task && task.summary.delivery?.final_mr === final
              && !["completed", "canceled"].includes(task.summary.status)) {
            this.markVerificationStalled(task, "无法确认原任务已停止：" + failures.join("；"), "infrastructure");
          }
        });
        task.mergeSettlement = work;
        try { await work; } finally { if (task.mergeSettlement === work) task.mergeSettlement = undefined; }
      }
      this.ensureMergeWatch(task);
      return this.project(task);
    } finally { release(); }
  }

  private async readFinalMr(task: TaskState, url: string) {
    const platformUrl = this.effectivePlatformUrl();
    if (!platformUrl) throw new TaskControlError("当前部署未配置 MR 平台");
    const repositoryList = task.summary.repositories;
    const repo = task.summary.repo_url ?? (repositoryList?.length === 1 ? repositoryList[0] : this.effectiveDefaultRepo());
    if (!repo) throw new TaskControlError("任务未指定代码仓，无法核对最终 MR 的归属");
    const mr = await readFinalDeliveryMr({ platformUrl, url, credential: this.options.gitCredential?.(task.summary.luban_account) });
    if (repositoryIdentity(repo) !== repositoryIdentity(mr.repo))
      throw new TaskControlError("最终 MR 必须属于本任务的代码仓");
    return mr;
  }

  private refreshFinalMr(task: TaskState, linked: FinalDeliveryMr): Promise<void> {
    return refreshLinkedFinalMr(task, linked, {
      read: url => this.readFinalMr(task, url),
      current: () => !this.shuttingDown && this.tasks.get(task.summary.id) === task,
      stop: () => this.stopMrExecution(task),
      settle: final => this.settleMergeState(task, "merged", final.head ?? final.merge_commit_sha, final),
      persist: () => this.persist(task),
      log: this.options.log,
    });
  }

  async refreshRemoteDelivery(id: string, actor?: string, selected?: string,
    access?: { administrator?: boolean }) {
    const task = this.tasks.get(id); if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    const owner = task.summary.luban_account ?? "本地用户";
    if (owner !== (actor ?? "本地用户") && access?.administrator !== true) {
      throw new AnnotationPermissionError(`只有任务责任人 ${owner} 或管理员可以刷新 MR 状态`);
    }
    const final = task.summary.delivery?.final_mr;
    if (final) {
      await this.refreshFinalMr(task, final);
      this.ensureMergeWatch(task);
      return { message: task.summary.detail ?? "已刷新最终 MR", proceed: false };
    }
    const epoch = task.controlEpoch;
    const result = await reconcileRemoteDelivery(this.remoteDeliveryHost(task, epoch), selected);
    if (this.current(task, epoch) && result.proceed && !task.driver && task.summary.status === "verifying")
      this.bypass(task, "远端核验后接续交付", this.tryDeliver(task, epoch));
    return result;
  }

  private fetchGates(task: TaskState, requireExisting = false,
    onFailure?: (reason: string) => void, signal?: AbortSignal): Promise<GateView | undefined> {
    return fetchMrGates({ platformUrl: this.effectivePlatformUrl(), onFailure, signal,
      delivery: task.summary.delivery, requireExisting,
      repo: task.summary.repo_url ?? this.effectiveDefaultRepo() ?? "",
      headers: this.platformIdentity(task),
      log: (error) => this.options.log?.(`任务 ${task.summary.id} 门禁查询失败: ${error}`),
    });
  }

  /** 平台人工合入是可信终态，优先停止旧 writer 并交给内核登记。
   * 旧 SHA 的验证结果保留原样；完成依据是平台合入，不冒充流水线 PASS。 */
  private async settleMergeState(
    task: TaskState,
    state: "merged" | "closed",
    observedSourceSha?: string,
    final?: FinalDeliveryMr,
  ): Promise<void> {
    const scope = publicationScope(task.summary);
    while (task.mergeSettlement) await task.mergeSettlement;
    if (!samePublication(scope, publicationScope(task.summary))) return;
    if (this.shuttingDown || this.tasks.get(task.summary.id) !== task
        || ["completed", "canceled"].includes(task.summary.status)) return;
    if (task.summary.delivery?.final_mr !== final) return;
    const settlement = this.applyMergeState(task, state, observedSourceSha);
    task.mergeSettlement = settlement;
    try { await settlement; }
    finally { if (task.mergeSettlement === settlement) task.mergeSettlement = undefined; }
  }

  private async settleAfterTakeover(task: TaskState, state: "merged" | "closed"): Promise<void> {
    if (task.summary.delivery?.takeover_remote_end !== state) return;
    await this.settleMergeState(task, state, task.summary.delivery.merged_sha);
    this.ensureMergeWatch(task);
  }

  private async stopMrExecution(task: TaskState): Promise<string[]> {
    task.controlEpoch += 1;
    this.removeFromQueue(task.summary.id); this.removePrePushBuildWaiter(task);
    discardRetainedSession(task);
    task.connectingDriverCancel?.();
    const driver = task.driver, container = task.container;
    const activePrepush = task.prepushActive, abort = task.prepushAbort;
    task.pendingMainSteers = [...(task.pendingMainSteers ?? []), ...(driver?.takeUndeliveredSteers?.() ?? [])];
    abort?.abort();
    const cleanup = await Promise.allSettled([
      Promise.all([activePrepush, task.pipelineEvidenceWrite]),
      task.summary.delivery?.final_mr
        ? Promise.all([driver?.abort(), abortAuxiliarySessions(task), task.assistantActive, task.kernelBootstrap?.catch(() => {})])
        : driver?.abort() ?? Promise.resolve(), container?.stop() ?? Promise.resolve(),
      // 已发出的 Git 命令可能因换代失败；等其退出后才可核对合入的 HEAD。
      Promise.allSettled([task.transportActive, task.branchWriteActive, ...(task.inFlightHostToolOps ?? [])]),
    ]);
    if (cleanup[1].status === "fulfilled" && task.driver === driver) { task.driver = undefined; driver?.dispose(); }
    if (cleanup[2].status === "fulfilled" && task.container === container) task.container = undefined;
    if (task.prepushActive === activePrepush) task.prepushActive = undefined;
    if (task.prepushAbort === abort) task.prepushAbort = undefined;
    return stopFailures(cleanup);
  }

  private recordMrDuringTakeover(task: TaskState, state: "merged" | "closed", observedSourceSha?: string): boolean {
    const delivery = task.summary.delivery!;
    if (!this.takeoverOwnsWorkspace(task) || delivery.final_mr) return false;
    const sha = state === "merged" ? observedSourceSha?.trim() || delivery.merged_sha : undefined;
    if (delivery.takeover_remote_end !== state || delivery.merged_sha !== sha) {
      delivery.takeover_remote_end = state;
      delivery.merged_sha = sha;
      delivery.mr_state = state === "merged" ? "已合入" : CLOSED_MR_WRITE.mr_state;
      this.persist(task, true);
    }
    return true;
  }

  private async applyMergeState(
    task: TaskState,
    state: "merged" | "closed",
    observedSourceSha?: string,
  ): Promise<void> {
    const delivery = task.summary.delivery!;
    const scope = publicationScope(task.summary);
    const changedOwner = () => this.shuttingDown || this.tasks.get(task.summary.id) !== task
      || task.summary.status === "canceled" || !samePublication(scope, publicationScope(task.summary))
      || this.recordMrDuringTakeover(task, state, observedSourceSha);
    if ((state === "closed" && delivery.takeover_remote_end === "merged") || changedOwner()) return;
    if (state === "merged") {
      const observed = observedSourceSha?.trim() || (delivery.takeover_remote_end === "merged" ? delivery.merged_sha : undefined);
      if (delivery.takeover_remote_end) {
        if (delivery.takeover_remote_end !== "merged" || delivery.merged_sha !== observed) {
          delivery.takeover_remote_end = "merged";
          delivery.merged_sha = observed;
          delivery.mr_state = "已合入";
          this.persist(task, true);
        }
        const epoch = task.controlEpoch;
        const reason = await this.mergeWorkspaceHoldReason(task);
        if (changedOwner() || !this.current(task, epoch) || task.summary.delivery !== delivery) return;
        if (reason) {
          this.markVerificationStalled(task, `MR 已合入，交回的工作区已保留：${reason}。请核对未交付的改动后重试`, "safety");
          return;
        }
      }
      delivery.mr_state = "已合入（内核终态待对账）";
      delivery.merged_sha = observed;
      delivery.stalled = undefined;
      delivery.stall_class = undefined;
      task.summary.status = "verifying";
      task.summary.detail = "MR 已合入，正在停止本地修复并登记完成";
      this.persist(task);
      // 合入是最终抢占事件：先让任何在途 writer 失去写状态权并停止，
      // 再核对本地提交是否已包含于合入版本，避免把未交付代码标成完成。
      const failures = await this.stopMrExecution(task);
      if (changedOwner()) return;
      if (failures.length) {
        this.markVerificationStalled(task,
          `MR 已合入，但在途执行者未能确认停止：${failures.join("；")}`, "infrastructure");
        return;
      }
      // writer 已停止，再检查最终 HEAD；检查期间只取对象，不改工作树或分支。
      if (task.cwd && !delivery.final_mr) {
        const sandbox = this.prepareHostGitSandbox(this.options.gitCredential?.(task.summary.luban_account));
        let included = false;
        try {
          included = await mergedIncludesLocalHead({ cwd: task.cwd,
            repo: task.summary.repo_url ?? this.effectiveDefaultRepo() ?? "",
            sha: observed, sandbox, run: runGitProcess });
        } catch (error) {
          this.options.log?.(`任务 ${task.summary.id} 合入版本核对失败: ${String(error)}`);
        } finally { this.cleanupHostGitCredential(sandbox); }
        if (changedOwner()) return;
        if (!included) {
          this.markVerificationStalled(task,
            "平台报告的合入版本未确认包含当前本地提交，保留工作区与待推送代码，不登记任务完成；请核对 MR 归属及未交付改动", "evidence_missing");
          return;
        }
      }
      if (this.continuousReviewTask(task)) {
        if (!observed) {
          this.markVerificationStalled(task,
            delivery.final_mr ? "最终 MR 已合入，代码平台尚未返回源版本或合入提交；将继续查询，取得版本后登记完成"
              : "平台已报告 MR 合入，但没有返回实际源提交 SHA；无法登记合入版本",
            "evidence_missing");
          return;
        }
        try {
          closeKernelDelivery({
            host: { ...this.options.host!, flowEngine: task.summary.flow_engine },
            cwd: task.cwd!,
            workspace: task.summary.workspace,
            taskId: task.summary.id,
            mrUrl: delivery.final_mr?.url ?? delivery.mr_url, mrId: delivery.final_mr?.id ?? delivery.mr_id,
            sha: observed,
            eventId: `mr-merged:${task.summary.id}:${observed}`,
          });
        } catch (error) {
          this.markVerificationStalled(task,
            `MR 已合入，但内核未能登记可信 close：${String(error)}`,
            stallClassForError(error, "contract"));
          return;
        }
      }
      const attestation = this.taskCompletionAttestation(task);
      if (attestation && !attestation.complete) {
        // 等待可信 close 落盘，避免投影先完成而重启后内核仍在修复。
        const pending = mergedPendingAttestationWrite(attestation.reason);
        delivery.mr_state = pending.mr_state;
        delivery.waiting_on = pending.waiting_on;
        task.summary.status = "verifying";
        task.summary.detail = pending.detail;
        this.persist(task);
        return;
      }
      if (delivery.loop) delivery.loop.state = "merged";
      this.syncFeedbackStoreFromKernel(task, true);
      delivery.mr_state = "已合入";
      delivery.takeover_remote_end = undefined;
      delivery.waiting_on = undefined;
      delivery.stalled = undefined;
      delivery.stall_class = undefined;
      delivery.skipped = undefined;
      delivery.verify_deadline = undefined;
      task.summary.status = "completed";
      const closeEvent = this.continuousReviewTask(task)
        ? this.latestKernelCloseEvent(task) : undefined;
      const unpushedCommits = Array.isArray(closeEvent?.unpushed_local_commits)
        ? closeEvent.unpushed_local_commits.length : 0;
      const unpushedPaths = Array.isArray(closeEvent?.unpushed_local_paths)
        ? closeEvent.unpushed_local_paths.length : 0;
      task.summary.detail = delivery.final_mr ? "最终 MR 已合入，需求已交付" : mergedCompletionDetail(unpushedCommits, unpushedPaths);
      if (!delivery.final_mr && task.pendingOwnerMessages?.length) {
        task.summary.detail = "已有提交已合入，最新修改要求仍待处理";
      }
      if (delivery.final_mr?.merged_at) task.summary.completed_at = delivery.final_mr.merged_at;
      if (delivery.final_mr) this.finalMrSamples.schedule(task);
      this.persist(task);
      this.bypass(undefined, "依赖任务解锁", this.pump());
      const account = task.summary.luban_account;
      if (this.options.notifier && account) {
        this.bypass(task, "收口通知", this.options.notifier.notifyOutcome({
          taskId: task.summary.id,
          account,
          status: "merged",
          summary: `MR 已合入`
            + (delivery.final_mr?.url || delivery.mr_url ? `:${delivery.final_mr?.url ?? delivery.mr_url}` : ""),
          link: personalTaskLink(
            this.notificationLinkBase(), account, task.summary.id),
        }));
      }
      return;
    }
    const changed = delivery.mr_state !== CLOSED_MR_WRITE.mr_state
      || delivery.waiting_on !== CLOSED_MR_WRITE.waiting_on;
    const interrupted = (delivery.takeover_remote_end === "closed" && changed) || ["running", "queued", "verifying"].includes(task.summary.status)
      || [CLOUD_PUSH_CONFIRM_STEP, HOST_PUSH_CONFIRM_STEP].includes(task.summary.waiting?.step ?? "");
    delivery.mr_state = CLOSED_MR_WRITE.mr_state;
    delivery.waiting_on = CLOSED_MR_WRITE.waiting_on;
    task.summary.detail = CLOSED_MR_WRITE.detail;
    if (interrupted) {
      task.summary.status = "await_merge";
      delivery.loop = { ...delivery.loop, round: delivery.loop?.round ?? 0, state: "halted", diagnosis: CLOSED_MR_WRITE.waiting_on };
      const waiting = task.summary.waiting;
      if (waiting && [CLOUD_PUSH_CONFIRM_STEP, HOST_PUSH_CONFIRM_STEP].includes(waiting.step)) {
        task.humanGate.supersede(waiting.waiting_id, { stateVersion: waiting.state_version, notes: CLOSED_MR_WRITE.waiting_on });
        task.summary.waiting = undefined;
      }
      this.persist(task);
      const failures = await this.stopMrExecution(task);
      if (this.shuttingDown || this.tasks.get(task.summary.id) !== task || task.summary.status !== "await_merge") return;
      if (failures.length) {
        delivery.loop.diagnosis = `MR 已关闭，但停止执行失败：${failures.join("；")}`;
        delivery.waiting_on = delivery.loop.diagnosis;
        task.summary.status = "failed"; task.summary.detail = delivery.loop.diagnosis;
      }
    }
    if (changed || interrupted) this.persist(task);
  }

  private hasUnansweredMergeFeedback(task: TaskState): boolean {
    const loop = task.summary.delivery?.loop;
    if (loop?.kind === "review" && loop.review_source === "platform") {
      const answered = new Set(loop.replied_ids?.split(","));
      if (loop.review_ids?.split(",").some(id => id && !answered.has(id))) return true;
    }
    return !!pendingReviewProcessing(this.annotations(task).list()).length || !!this.activeFeedbackResult(task);
  }

  private async mergeWorkspaceHoldReason(task: TaskState, sha?: string): Promise<string | undefined> {
    try {
      if (this.hasUnansweredMergeFeedback(task)) {
        return "还有已交办的反馈没有答复";
      }
      if (!task.cwd) return "没有可核对的代码工作区";
      const repositories = [{ cwd: task.cwd, sha }];
      const auxiliary = task.summary.auxiliary_repositories ?? [];
      if (auxiliary.length) {
        const operations = new TaskHostLedger(task.summary).read().operations;
        for (const repo of auxiliary) {
          const push = operations.findLast(op => op.repo_url === repo.url && op.push_receipt);
          repositories.push({ cwd: taskRepositoryPath(task.cwd, repo.url, "auxiliary"), sha: push?.push_receipt?.sha ?? repo.base_sha });
        }
      }
      for (const repo of repositories) {
        const paths = await this.prePushDirtyPaths(task, repo.cwd);
        if (paths.length) return `工作区有未提交改动或无法读取：${paths.slice(0, 3).join("、")}`;
        // 仓库本身已跟踪的 Skill 或配置也可能由人修改，不能因为路径被平台用于注入而忽略。
        const tracked = await runSafeWorktreeGitAsync(repo.cwd, ["status", "--porcelain=v1", "--untracked-files=no"], { timeoutMs: 30_000 });
        if (tracked.status !== 0 || String(tracked.stdout).trim()) return "仍有已跟踪文件的修改，或无法核对暂存区";
        const head = await runSafeWorktreeGitAsync(repo.cwd, ["rev-parse", "--verify", "HEAD"], { timeoutMs: 30_000 });
        if (head.status !== 0 || (repo.sha !== undefined && String(head.stdout).trim() !== repo.sha)) return "本地 HEAD 与已知远端版本不一致";
      }
    } catch (error) { return `核对工作区失败：${String(error)}`; }
  }

  /** 等待合入只监控远端。仍有人使用的环境由使用者交还。 */
  private async releaseIdleMergeContainer(task: TaskState): Promise<void> {
    const container = task.container;
    const driver = task.driver;
    const epoch = task.controlEpoch;
    const sha = task.summary.delivery?.git_push?.sha;
    const available = () => this.current(task, epoch) && task.summary.status === "await_merge"
      && task.container === container && task.driver === driver && !task.retainedSession
      && task.summary.waiting?.status !== "waiting" && (!driver || (driver.isIdle && task.settlingDriver !== driver && !driver.pendingSteers().length))
      && !task.containerReopen && !task.mergeContainerStop && !container?.hasActiveProcesses
      && !task.assistantActive && !task.prepushActive && !task.hostActionActive && !task.deliveryActive
      && !task.transportActive && !task.pendingMainSteers?.length && !task.mission
      && task.summary.delivery?.sha === sha && task.summary.delivery?.git_push?.sha === sha;
    if (!container || !sha || !available()) {
      task.mergeIdle = undefined;
      return;
    }
    const now = Date.now();
    const previous = task.mergeIdle;
    const idle = previous?.container === container && previous.driver === driver && previous.epoch === epoch && previous.sha === sha
      ? previous : (task.mergeIdle = { container, driver, epoch, sha, since: now, reason: undefined });
    if (now - Math.max(idle.since, container.lastCommandAt ?? 0) < MERGE_CONTAINER_IDLE_MS) return;
    const reason = await this.mergeWorkspaceHoldReason(task, sha);
    if (task.mergeIdle !== idle || !available()
        || Date.now() - (container.lastCommandAt ?? 0) < MERGE_CONTAINER_IDLE_MS) return;
    if (!reason && this.hasUnansweredMergeFeedback(task)) {
      task.mergeIdle = undefined;
      return;
    }
    if (reason) {
      if (idle.reason !== reason) this.options.log?.(`任务 ${task.summary.id} 保留编码容器：${reason}`);
      idle.reason = reason;
      idle.since = Date.now();
      return;
    }
    task.mergeIdle = undefined;
    if (driver) {
      task.driver = undefined;
      driver.dispose();
    }
    task.mergeContainerStop = this.stopTaskContainer(task, "等待合入且工作区持续空闲时");
    try { await task.mergeContainerStop; }
    finally { task.mergeContainerStop = undefined; }
  }

  private ensureMergeWatch(task: TaskState, createdMr = false): void {
    if (this.shuttingDown || !this.effectivePlatformUrl()
        || (process.env.MAE_FLOW_UI_FIXTURE_MODE === "1" && task.summary.ui_fixture === true)
        || ["completed", "canceled"].includes(task.summary.status)
        || (!task.summary.delivery?.final_mr && !task.summary.delivery?.mr_url && task.summary.delivery?.mr_id === undefined)) return;
    this.finalMrSamples.captureInitialBase(task, createdMr);
    this.bypass(task, "合入监控", this.watchMerge(task, task.controlEpoch, true));
  }

  /** MR 生命周期监听：冲突不依赖流水线结果，修复中也持续观察合入事实。 */
  private async watchMerge(task: TaskState, _epoch: number, deferFirst = false): Promise<void> {
    if (task.mergeWatchActive) return; // 防重入:一任务一环
    task.mergeWatchActive = true;
    try {
      const knobs = this.options.settings?.runtime() ?? {};
      const interval = (knobs.poll_interval_s !== undefined
        ? knobs.poll_interval_s * 1000 : undefined)
        ?? this.options.delivery?.pollIntervalMs ?? 30_000;
      // 交付入口已经查过一次；后台下一拍接棒，避免立即重复请求。
      if (deferFirst) await new Promise((tick) => setTimeout(tick, interval).unref());
      let observedMr: string | undefined;
      while (true) {
        try {
        // 合入监听属于任务生命周期，不属于某一轮 writer 的 controlEpoch。
        // 人工反馈抢占 Build-Fix 会换 epoch，但 MR 仍可能在这段时间被合入；
        // 监听若随旧 epoch 退出，就再也没人停止在途 Agent 或执行 close。
        if (this.shuttingDown
            || ticketCorrectionBlocks(task.summary.ticket_correction)
            || this.tasks.get(task.summary.id) !== task
            || ["completed", "canceled"].includes(task.summary.status)
            || (!task.summary.delivery?.final_mr && !task.summary.delivery?.mr_url && task.summary.delivery?.mr_id === undefined)) return;
        if (task.container && task.summary.status === "await_merge") {
          await this.releaseIdleMergeContainer(task);
          if (this.shuttingDown || this.tasks.get(task.summary.id) !== task || !task.summary.delivery
              || ["completed", "canceled"].includes(task.summary.status)) return;
        }
        const final = task.summary.delivery.final_mr;
        if (final) {
          task.mergeGateRetry = undefined;
          if (final.state === "closed" && !task.summary.delivery.stalled) return;
          await this.refreshFinalMr(task, final);
          await new Promise((tick) => setTimeout(tick, interval).unref());
          continue;
        }
        const scope = publicationScope(task.summary);
        const run = task.summary.delivery.pipeline_run_id;
        const currentMr = () => !task.summary.delivery?.final_mr && samePublication(scope, publicationScope(task.summary));
        const mrKey = JSON.stringify([task.summary.delivery.mr_url, task.summary.delivery.mr_id]);
        if (mrKey !== observedMr) task.mergeGateRetry = undefined;
        observedMr = mrKey;
        const view = await this.fetchGates(task, true);
        if (this.shuttingDown
            || ticketCorrectionBlocks(task.summary.ticket_correction)
            || this.tasks.get(task.summary.id) !== task
            || ["completed", "canceled"].includes(task.summary.status)) return;
        if (!currentMr()) continue;
        if (!view) {
          const retry = nextDeliveryQueryRetry(task.mergeGateRetry, interval);
          task.mergeGateRetry = retry;
          // MR can be replaced or closed by another action during the wait.
          while (!this.shuttingDown && this.tasks.get(task.summary.id) === task
              && !["completed", "canceled"].includes(task.summary.status) && !task.summary.delivery?.final_mr
              && currentMr()
              && Date.now() < retry.nextAt) {
            const delay = Math.min(Math.max(1, interval), retry.nextAt - Date.now());
            await new Promise((tick) => setTimeout(tick, delay).unref());
          }
          continue;
        }
        task.mergeGateRetry = undefined;
        // 合入和关闭是远端事实，可以在原会话仍在运行时发生。
        let step = nextWatchStep({
          view, status: task.summary.status,
          verifiedSha: task.summary.delivery?.sha, pipeline: task.summary.delivery?.pipeline,
        });
        if (step.kind === "settle_merged") {
          await this.settleMergeState(task, "merged", step.sourceSha);
          if (task.summary.delivery?.takeover_remote_end === "merged" && !task.summary.delivery.merged_sha) {
            await new Promise(tick => setTimeout(tick, interval).unref());
            continue;
          }
          return;
        }
        if (task.summary.delivery?.takeover_remote_end === "merged") {
          await new Promise(tick => setTimeout(tick, interval).unref());
          continue;
        }
        if (step.kind === "settle_closed") {
          await this.settleMergeState(task, "closed");
          await new Promise((tick) => setTimeout(tick, interval).unref()); continue;
        }
        if (task.summary.delivery?.mr_state === CLOSED_MR_WRITE.mr_state) {
          const delivery = task.summary.delivery;
          const resume = task.summary.status === "await_merge" && delivery.loop?.state === "halted"
            && delivery.loop.diagnosis === CLOSED_MR_WRITE.waiting_on;
          delivery.takeover_remote_end = undefined;
          delivery.mr_state = REOPENED_MR_WRITE.mr_state; delivery.waiting_on = undefined;
          if (!this.takeoverOwnsWorkspace(task)) task.summary.detail = REOPENED_MR_WRITE.detail;
          this.persist(task);
          if (this.takeoverOwnsWorkspace(task)) this.observeDuringTakeover(task);
          if (resume) {
            delivery.loop!.diagnosis = undefined;
            task.pendingMainSteers = [...(task.pendingMainSteers ?? []), "MR 已重新打开，继续当前任务。"];
            this.queueMainSession(task, REOPENED_MR_WRITE.detail);
            continue;
          }
        }
        if (this.takeoverOwnsWorkspace(task)) {
          await new Promise(tick => setTimeout(tick, interval).unref());
          continue;
        }
        if (run !== task.summary.delivery?.pipeline_run_id) continue;
        const gates = view.gates;
        const { repairs, waiting } = classifyGates(gates);
        if (!repairs.length) task.gateNotice = undefined;
        if (step.kind === "observe_repairs") await this.observeActiveGateFailures(task, view, repairs);
        const discussions = view.mrState === "opened"
          ? await this.fetchDiscussions(task) : undefined;
        if (this.shuttingDown || this.tasks.get(task.summary.id) !== task
            || ticketCorrectionBlocks(task.summary.ticket_correction)
            || ["completed", "canceled"].includes(task.summary.status)) return;
        if (!currentMr() || this.takeoverOwnsWorkspace(task) || run !== task.summary.delivery?.pipeline_run_id) continue;
        if (discussions?.kind === "available") {
          try { confirmMrReplyResolutions(task.summary, this.deliveryOutbox(task), discussions.items); }
          catch (error) { this.markReviewReplyOutboxUnreadable(task, error); }
          const open = discussions.items.filter(item => !item.resolved);
          const observedNewVersion = observeMrDiscussions(task.summary.workspace, view.sourceSha ?? task.summary.delivery?.sha, open);
          importStoredExternalReviews(this.annotations(task), task.summary.workspace, task.summary.delivery?.mr_url ?? mrKey,
            task.summary.luban_account ?? "本地用户", { items: open });
          if (observedNewVersion) this.reconcileWorkspaceFeedbackAuthority(task);
          this.bypass(task, "MR 新意见通知", notifyExternalReviews({ store: this.annotations(task), workspace: task.summary.workspace,
            scope: task.summary.delivery?.mr_url ?? mrKey, owner: task.summary.luban_account ?? "", taskId: task.summary.id,
            link: personalTaskLink(this.notificationLinkBase(), task.summary.luban_account ?? "", task.summary.id), notifier: this.options.notifier }));
          this.refreshOwnerInputs(task);
        }
        // 回复走已有单飞发送，平台慢响应不能拖住下一拍合入观察。
        this.bypass(task, "检视回复发送", this.flushReviewReplyOutbox(task));
        if (this.reviewReplyOutboxStalled(task)) {
          await new Promise((tick) => setTimeout(tick, interval).unref());
          continue;
        }
        if (this.shuttingDown
            || ["completed", "canceled"].includes(task.summary.status)) return;
        // 查询期间用户可能接管/取消，不能沿用 await 前的派单许可。
        step = nextWatchStep({ view, status: task.summary.status, verifiedSha: task.summary.delivery?.sha, pipeline: task.summary.delivery?.pipeline });
        if (step.kind === "wait" || step.kind === "observe_repairs") {
          await new Promise((tick) => setTimeout(tick, interval).unref());
          continue;
        }
        if (step.kind === "stall_drift") {
          this.markVerificationStalled(task, step.reason, "safety");
          await new Promise((tick) => setTimeout(tick, interval).unref());
          continue;
        }
        // 门禁按平台事实分类；原始意见只同步批注，不合成自动修复门禁。
        if (discussions?.kind === "unavailable") waiting.push(`MR 检视意见查询失败，正在重试：${discussions.reason}`);
        if (discussions?.kind === "available" && !discussions.items.length && gates.some((gate) =>
          gate.name === "resolve_discussion_passed" && gate.passed)) {
          // 关闭时别把 Agent 的逐条回复冲掉:批注与检视里的 CodeHub 意见
          // 列表要一直能看到"回了什么",平台确认只是状态变了。
          this.resolveFeedbackRecords(task,
            (record) => record.source === "mr_discussion",
            "closed", (record) => record.resolution
              || "MR 检视门禁已由平台确认通过");
        }
        if (repairs.length) {
          const max = this.repairBudget(task);
          if (max === 0) waiting.push(autoRepairDisabledText(repairs));
          else if (await this.dispatchGateRepairs(task, repairs, task.summary.delivery?.sha ?? "", max, task.controlEpoch)) {
            await new Promise(tick => setTimeout(tick, interval).unref());
            continue;
          }
        }
        if (task.summary.status !== "await_merge" || !currentMr() || this.takeoverOwnsWorkspace(task)
            || run !== task.summary.delivery?.pipeline_run_id) continue;
        if (repairs.some(item => item.kind === "conflict") && this.repairBudget(task) !== 0) {
          waiting.push("等待平台刷新冲突门禁");
        }
        const write = waitingWrite(waiting, task.summary.delivery?.mr_url);
        if ((write.waiting_on ?? "") !== (task.summary.delivery?.waiting_on ?? "")) {
          task.summary.delivery!.waiting_on = write.waiting_on;
          task.summary.detail = write.detail;
          this.persist(task);
          // 等人的事要告诉人(幂等键=门禁集合,同一批等待只提醒一次;
          // 换了一批等待项才再响)。
          const account = task.summary.luban_account;
          if (write.notice && this.options.notifier && account
              && waiting.some(item => item !== "等责任人处理 MR 检视意见")) {
            this.bypass(task, "等待通知",
              this.options.notifier.notifyOutcome({
              taskId: task.summary.id,
              account,
              status: write.notice.status,
              summary: write.notice.summary,
              link: personalTaskLink(
                this.notificationLinkBase(), account, task.summary.id),
            }));
          }
        }
        await new Promise((tick) => setTimeout(tick, interval).unref());
        } catch (error) {
          // 单拍故障不能销毁生命周期监听；下一拍仍先核对真实合入状态。
          this.options.log?.(`任务 ${task.summary.id} MR 监听本轮失败，将重试：${String(error)}`);
          await new Promise((tick) => setTimeout(tick, interval).unref());
        }
      }
    } finally {
      task.mergeGateRetry = undefined;
      task.mergeWatchActive = false;
    }
  }

  /** 当前反馈批次绑定的代码事实。内核会再次校验，Cloud 侧读取失败时
   * 直接停在派单前，不能拿 delivery.sha 或空串猜一个版本。 */
  private feedbackBaseSha(task: TaskState): string {
    if (!task.cwd) throw new TaskControlError("任务没有代码工作区，不能打开反馈批次");
    const result = runSafeWorktreeGit(task.cwd, ["rev-parse", "HEAD"]);
    const sha = result.status === 0 ? String(result.stdout ?? "").trim() : "";
    if (!sha) {
      throw new TaskControlError(
        `无法读取当前 HEAD，反馈尚未派给 Agent：${String(result.stderr ?? "").trim()}`,
      );
    }
    return sha;
  }

  private openOwnerMessageFeedback(task: TaskState): void {
    const message = task.pendingOwnerMessages?.find(entry => entry.feedback);
    if (!message || !this.atHostDeliveryWait(task) || !this.continuousReviewTask(task)) return;
    const sourceId = ownerFeedbackSource(message);
    if (new FeedbackStore(join(task.summary.workspace, "feedback", "index.jsonl"))
      .list().some(row => row.source === "scope" && row.source_id === sourceId)) return;
    this.openFeedbackBatch(task, "scope", [{
      id: sourceId, source: "scope", source_id: sourceId, source_revision: 0, kind: "delivery_scope",
      summary: message.text.slice(0, 1000),
      verification: task.summary.luban_account ?? "本地用户",
    }]);
  }

  private async resumePublishedAfterOwnerReply(task: TaskState, epoch: number): Promise<boolean> {
    const ready = this.deliveryReadyAttestation(task), delivery = task.summary.delivery;
    if (ready?.kind !== "delivery_watch" || !delivery || !ready.head || ready.head !== delivery.git_push?.sha
        || ready.head !== delivery.sha || task.pendingOwnerMessages?.length || delivery.stalled
        || delivery.mr_state === CLOSED_MR_WRITE.mr_state || !this.hasDeliveryMr(task)) return false;
    if (ready.complete && delivery.pipeline === "success") {
      task.summary.status = "await_merge";
      task.summary.detail = "当前提交的流水线已通过，等待合入";
      delivery.mr_state = "等待合入";
    } else if (this.waitForPublishedPipeline(task, { ...ready, complete: false })) {
      this.persist(task);
      // 反馈结束后生命周期收据已变化。用保存的同 SHA 流水线事实重新登记，不重跑流水线。
      if (delivery.pipeline === "success") {
        await this.pipelineVerdict(task, ready.head, "success", "", delivery.checks, epoch);
      } else this.bypass(task, "继续监听原提交流水线", this.pollPipeline(task, epoch, { immediately: true }));
    } else return false;
    this.persist(task);
    this.ensureMergeWatch(task);
    return true;
  }

  /** 批 3 的最小正式接线：先让内核接纳这批反馈，再改变 Cloud 派单状态。
   * batch_id 只由来源版本和 HEAD 决定，服务重启/轮询重放天然幂等。 */
  private openFeedbackBatch(
    task: TaskState,
    source: FeedbackSource,
    items: Array<KernelFeedbackBatch["items"][number] & { author?: string }>,
  ): KernelFeedbackBatch {
    if (!this.options.host || !task.cwd) {
      throw new TaskControlError("当前部署没有持续检视内核，反馈未派单");
    }
    const baseSha = this.feedbackBaseSha(task);
    if (source === "workspace") {
      const annotations = new Map(this.annotations(task).list().map(item => [item.id, item]));
      items = items.filter(item => !resolvedWorkspaceFeedback(item, annotations.get(item.source_id)));
    }
    // 生产身份固定为来源+来源对象+来源版本+观察 HEAD。调用方传入的
    // 可读 id 只用于构造 source_id；不能再让 MR 编辑或跨 HEAD 复用时
    // 覆盖旧反馈、也不能让相同 batch_id 吞掉变化后的正文。
    // author 只留在 Cloud 索引给人看(批注与检视里的 CodeHub 意见列表),
    // 不进内核批次:内核契约不认这个字段,批次摘要也不该因排版事实变化。
    const authors = new Map<string, string>();
    const normalizedItems = items.map(({ author, ...item }) => {
      const id = feedbackIdentity({
        source,
        source_id: item.source_id,
        source_revision: item.source_revision,
        observed_sha: baseSha,
      });
      if (author) authors.set(id, author);
      return { ...item, id };
    });
    const batch: KernelFeedbackBatch = {
      schema: "mae-flow-feedback-batch/1",
      batch_id: feedbackBatchId(task.summary.id, baseSha, normalizedItems),
      task_id: task.summary.id,
      base_sha: baseSha,
      opened_at: new Date().toISOString(),
      items: normalizedItems,
    };
    // 仅供旧测试/嵌入式调用保持原契约；正式 serve 启动已经在批 2
    // fail-closed 探测并显式写入 continuousReview=true，不会走这里。
    if (!normalizedItems.length || (this.options.host.continuousReview !== true && !this.isTsTaskFlow(task))) return batch;
    const store = new FeedbackStore(
      join(task.summary.workspace, "feedback", "index.jsonl"));
    const knownBatch = store.list().some((record) =>
      record.batch_id === batch.batch_id);
    const opened = openKernelFeedback({
      host: { ...this.options.host, flowEngine: task.summary.flow_engine },
      cwd: task.cwd,
      workspace: task.summary.workspace,
      batch,
    });
    const now = new Date().toISOString();
    store.upsert(normalizedItems.map((item) => ({
        id: item.id,
        batch_id: batch.batch_id,
        source,
        source_id: item.source_id,
        source_revision: item.source_revision,
        observed_sha: baseSha,
        summary: item.summary,
        ...(item.material ? { material: item.material } : {}),
        ...(item.file ? { file: item.file } : {}),
        ...(item.line !== undefined ? { line: item.line } : {}),
        ...(authors.has(item.id) ? { author: authors.get(item.id)! } : {}),
        verification: item.verification,
        status: opened.status === "queued" ? "open" : "repairing",
        updated_at: now,
      })));
    const account = task.summary.luban_account;
    if (!knownBatch && source !== "scope" && this.options.notifier && account) {
      const labels: Record<FeedbackSource, string> = {
        workspace: "工作台批注",
        build_fix: "Build-Fix",
        pipeline: "流水线",
        mr_discussion: "MR 检视",
        conflict: "合并冲突",
        scope: "负责范围裁决",
        push_confirmation: "推送前复检",
      };
      const verification = source === "workspace" ? "批注作者"
        : source === "mr_discussion" ? "MR 检视人"
        : source === "push_confirmation" ? "任务责任人"
        : "对应机器门禁";
      const next = opened.status === "queued"
        ? "已排入当前任务，前一批处理完后自动接续"
        : "已交给当前任务的唯一修复会话处理";
      this.bypass(task, "持续检视反馈通知",
        this.options.notifier.notifyOutcome({
          taskId: task.summary.id,
          account,
          status: `feedback:${batch.batch_id}`,
          summary: `收到 ${labels[source]} ${normalizedItems.length} 条；${next}。`
            + `处理后由${verification}核验，不会另开任务。`,
          link: personalTaskLink(
            this.notificationLinkBase(), account, task.summary.id),
        }));
    }
    return batch;
  }

  /** 把当前唯一反馈批次的逐条处理结果交给内核。总体回复只用于人话
   * 摘要，条目集合始终来自内核已接纳的 batch，不能少报或夹带。 */
  private feedbackResultPath(task: TaskState, batchId: string): string {
    const digest = createHash("sha256").update(batchId).digest("hex").slice(0, 24);
    return resolve(task.summary.workspace, "feedback", `result-${digest}.json`);
  }

  private activeFlowFeedbackBatch(state: Record<string, any>) {
    const loop = state?.delivery_loop;
    if (state?.engine === "ts") return loop?.active_batch;
    const batchId = String(loop?.active_batch_id ?? "");
    return batchId && Array.isArray(loop?.batches)
      ? loop.batches.find((item: any) => String(item?.batch_id ?? "") === batchId)
      : undefined;
  }

  private feedbackBatchDeferrals(state: Record<string, any>): Record<string, unknown> {
    if (state?.engine === "ts") {
      const deferred = state.delivery_loop?.active_batch?.deferred;
      return Array.isArray(deferred) ? Object.fromEntries(deferred.map(item => [item.feedback_id, item])) : {};
    }
    return state?.delivery_loop?.deferred_feedback ?? {};
  }

  private feedbackResultInput(task: TaskState, batch: KernelFeedbackBatch, deferred: Record<string, unknown>): ActiveFeedbackReceipt {
    const items = (Array.isArray(batch.items) ? batch.items : []);
    const ignoredIds = new Set(items.filter(item => deferred[item.id]
      || historicalPipelineFeedback(task.summary, item)).map(item => item.id));
    return { batchId: batch.batch_id, path: this.feedbackResultPath(task, batch.batch_id),
      items: items.filter(item => !ignoredIds.has(item.id)), ignoredIds };
  }

  private activeFeedbackResult(task: TaskState): ActiveFeedbackReceipt | undefined {
    if (!task.cwd) return undefined;
    let state: any;
    try {
      state = JSON.parse(readFileSync(
        join(task.cwd, ".mae-flow.json"), "utf-8"));
    } catch { return undefined; }
    const batch = this.activeFlowFeedbackBatch(state);
    if (!batch || batch.result_digest) return undefined;
    const deferred = state.engine === "ts" ? this.feedbackBatchDeferrals(state)
      : taskDeferredFeedback(this.taskHostRuntime(task));
    const active = this.feedbackResultInput(task, batch, deferred);
    if (state.engine !== "ts" && (active.items.every(item => item.source === "workspace")
        || active.items.every(item => item.source === "mr_discussion"))) return undefined;
    return active;
  }

  private activeFeedbackReceiptInstructions(task: TaskState): string {
    const active = this.activeFeedbackResult(task);
    if (this.isTsTaskFlow(task)) return active?.items.length
      ? "查询 task_context(view=feedback) 核对当前意见，处理后逐条调用 task_feedback_reply。"
      : "";
    if (!active) {
      const batch = this.activeKernelFeedback(task);
      if (!batch?.items.length || !batch.items.every((item) => item.source === "mr_discussion")) return "";
      return this.mrReplyInstructions(task, batch.items.map(item => item.source_id!));
    }
    return feedbackReceiptInstructions(active);
  }

  private mrReplyInstructions(task: TaskState, discussionIds: string[]): string {
    return [
      `把本批 MR 逐条回复写入 ${JSON.stringify(resolve(task.summary.workspace, "review_replies.md"))}。`,
      "使用原始讨论 ID。每个方括号标题单独一行，下一行填写回复。保留已有的有效回复。",
      ...discussionIds.map(id => `[${id}]\n<填写这条的回复：改了什么或为什么不改>`),
      "只补回复，不要重复修改或提交代码。",
    ].join("\n\n");
  }

  private mrReplyDraftProblem(parsed: ReturnType<typeof parseReviewReplies>): string | undefined {
    return [
      parsed.duplicate_ids.length ? `MR 逐条回复的讨论 ID 重复：${parsed.duplicate_ids.join("、")}。每条只保留一份回复` : "",
      parsed.missing_ids.length ? `MR 逐条回复不完整，缺 ${parsed.missing_ids.join("、")}。请补充对应讨论的答复` : "",
    ].filter(Boolean).join("\n") || undefined;
  }

  private claimFeedbackReceiptRepair(task: TaskState, batchId: string, reason: string): boolean {
    const delivery = task.summary.delivery ??= {};
    const loop = delivery.loop ??= { round: 0, state: "repairing" };
    if (loop.feedback_receipt_retry_for === batchId) return false;
    loop.feedback_receipt_retry_for = batchId;
    loop.diagnosis = reason;
    loop.state = "repairing";
    return true;
  }

  private feedbackReceiptRepairPrompt(reason: string): string {
    return [
      reason,
      "先核对当前工作区和已登记结果。保留已做的修改和有效回执，补齐或纠正工具指出的条目。只有实际修改尚未完成时才继续修改，已提交的工作不要重复提交。",
    ].join("\n\n");
  }

  private recordActiveFeedbackResult(task: TaskState): string | undefined {
    if (!this.options.host || !task.cwd
        || (!this.options.host.continuousReview && !this.isTsTaskFlow(task))) return undefined;
    let state: any;
    try {
      state = JSON.parse(readFileSync(
        join(task.cwd, ".mae-flow.json"), "utf-8"));
    } catch {
      return "内核状态不可读，无法登记逐条反馈回执";
    }
    const batch = this.activeFlowFeedbackBatch(state);
    if (!batch) return undefined;
    const batchId = String(batch.batch_id);
    // 新 SHA 已交给流水线，旧批次可保留未填回执的历史事实；不能在
    // 人的新插话/会话恢复收口时，再把旧批次派成一次补交或修复任务。
    if (batch.items?.length && batch.items.every((item: any) =>
      historicalPipelineFeedback(task.summary, item))) return undefined;
    const host = { ...this.options.host, flowEngine: task.summary.flow_engine };
    // 内核暂时不可用 ≠ 收据缺失:前者返回以 KERNEL_UNAVAILABLE 开头的
    // 原因,调用方据此挂起自愈、不叫 Agent 补回执也不停摆。
    try {
      if (!trustedKernelHostFeedback({
        host, cwd: task.cwd, state,
      })) {
        return `反馈批次 ${batchId} 缺少 Cloud 宿主权威收据，已拒绝使用可篡改状态`;
      }
      if (batch.result_digest) {
        // 上面已核验同一快照的全部反馈事实（含历史结果和调度决定）。
        // 正常重放复用快照；旧任务交还步骤后重新读盘核验，再补齐索引。
        const resumed = resumeRecordedFeedback({ host, cwd: task.cwd, workspace: task.summary.workspace,
          taskId: task.summary.id, state, batch });
        this.syncFeedbackStoreFromKernel(task, false, resumed ? undefined : state);
        return batch.status === "needs_human" ? humanFeedbackReason(batch.items, batch.results) : undefined;
      }
    } catch (error) {
      if (error instanceof KernelUnavailableError) {
        return `${error.message}；反馈批次 ${batchId} 的回执登记尚未确认，将自动重试`;
      }
      throw error;
    }
    const head = this.feedbackBaseSha(task);
    const annotations = new Map(this.annotations(task).list()
      .map((item) => [item.id, item]));
    const active = this.feedbackResultInput(task, batch, this.feedbackBatchDeferrals(state));
    const store = new FeedbackStore(join(task.summary.workspace, "feedback", "index.jsonl"));
    const mrNotes = active.items.some(item => item.source === "mr_discussion")
      ? distinctReviewNotes([...annotations.values()]) : [];
    const mrRecords = new Map((mrNotes.length ? store.list() : []).map(record => [record.id, record]));
    const resolvedMirrors = active.items.flatMap(item => {
      if (item.source !== "mr_discussion") return [];
      const result = resolvedWorkspaceFeedback(item, mrFeedbackNote(mrRecords.get(item.id) ?? item, mrNotes, task.summary.delivery?.mr_url));
      return result ? [result] : [];
    });
    const resolvedIds = new Set(resolvedMirrors.map(result => result.id));
    const batchItems = active.items.filter(item => !resolvedIds.has(item.id));
    const ownerFeedback = batchItems.some(item => item.source === "scope"
      && task.pendingOwnerMessages?.some(message => message.feedback && ownerFeedbackSource(message) === item.source_id));
    const published = task.summary.delivery?.git_push?.sha;
    const changed = head !== String(batch.base_sha ?? "") || (ownerFeedback && !!published && head !== published);
    let results: Array<{
      id: string;
      status: "fixed" | "explained" | "needs_human" | "not_applicable";
      summary: string;
      evidence?: string;
    }>;
    let projected: ReturnType<typeof readTaskFeedbackReceipt> | undefined;
    try {
      if (state.engine === "ts" && batchItems.some(item => item.source !== "workspace")) {
        projected = readTaskFeedbackReceipt({ ...active, items: batchItems, ignoredIds: new Set([...(active.ignoredIds ?? []), ...resolvedIds]) });
      }
    } catch (error) { return `无法读取本批意见的处理结果：${String(error)}`; }
    if (!projected?.results.length && batchItems.every((item: any) => item?.source === "workspace")) {
      results = [];
      for (const item of batchItems) {
        const annotation = annotations.get(String(item.source_id ?? ""));
        const resolved = resolvedWorkspaceFeedback(item, annotation);
        if (resolved) { results.push(resolved); continue; }
        const response = annotation?.response;
        if (!response || response.revision !== Number(item.source_revision ?? 0)) {
          return `工作台反馈 ${String(item.id)} 缺少当前版本的逐条回执`;
        }
        results.push({
          id: String(item.id),
          status: response.outcome === "fixed" ? "fixed"
            : response.outcome === "needs_clarification" ? "needs_human"
            : "explained",
          summary: response.summary,
          evidence: response.evidence?.join("；") || undefined,
        });
      }
    } else if ((!projected || projected.missing) && batchItems.every((item: any) => item?.source === "mr_discussion")) {
      const path = resolve(task.summary.workspace, "review_replies.md");
      let parsed: ReturnType<typeof parseReviewReplies>;
      try {
        parsed = parseReviewReplies(readFileSync(path, "utf-8"),
          batchItems.map(item => item.source_id),
          active.items.filter(item => item.source === "mr_discussion").map(item => item.source_id));
      } catch (error) {
        return `Agent 没有留下 MR 逐条回复：${String(error)}`;
      }
      const problem = this.mrReplyDraftProblem(parsed);
      if (problem) return problem;
      const byId = new Map(parsed.replies.map((item) => [item.id, item.body]));
      results = batchItems.map((item: any) => ({
        id: String(item.id),
        status: "explained" as const,
        summary: byId.get(String(item.source_id ?? ""))!.slice(0, 4000),
        evidence: resolve(task.summary.workspace, "review_replies.md"),
      }));
    } else {
      let receipt: ReturnType<typeof readTaskFeedbackReceipt>;
      try {
        receipt = projected ?? readTaskFeedbackReceipt({ ...active, items: batchItems,
          ignoredIds: new Set([...(active.ignoredIds ?? []), ...resolvedIds]) });
      } catch (error) {
        return `宿主反馈回执路径异常（${basename(active.path)}）：${String(error)}`;
      }
      if (receipt.missing) {
        return `${FEEDBACK_RESULT_MISSING}（${basename(active.path)}）：本批尚未登记逐条处理结果`;
      }
      results = receipt.results;
      const missing = missingFeedbackResults({ ...active, items: batchItems }, results);
      const problems = [...receipt.problems];
      if (missing.length) problems.push(`还需登记：${missing.join("、")}`);
      const fixed = results.filter(item => item.status === "fixed").map(item => item.id);
      if (ownerFeedback && !changed && runSafeWorktreeGit(task.cwd, ["diff", "--quiet", "HEAD", "--"]).status !== 0) {
        problems.push("工作区还有未提交的修改，请先核对处理结果和实际改动，再登记反馈");
      }
      if (!changed && fixed.length) problems.push(
        `${fixed.join("、")} 标为 fixed，但当前 HEAD 未变化。若修改已做好请提交；若无需修改或需要人工决定，请按实际结果重新登记`);
      if (problems.length) return `${FEEDBACK_RESULT_INVALID}：${problems.join("；")}`;
    }
    results.push(...resolvedMirrors);
    try {
      const record = recordKernelFeedbackResult({
        host: { ...this.options.host, flowEngine: task.summary.flow_engine },
        cwd: task.cwd,
        workspace: task.summary.workspace,
        taskId: task.summary.id,
        batchId,
        changed,
        results,
      });
      for (const result of results) {
        if (this.isTsTaskFlow(task) && !resolvedIds.has(result.id)) continue; // TS 各条状态从已保存的批次投影。
        store.resolve(result.id,
          resolvedIds.has(result.id) ? "closed" : result.status === "needs_human" ? "needs_human"
            : record.status === "awaiting_verification" || record.status === "needs_human"
              ? "awaiting_verification" : "closed",
          result.summary);
      }
      this.syncFeedbackStoreFromKernel(task);
      return humanFeedbackReason(batchItems, results);
    } catch (error) {
      if (error instanceof KernelUnavailableError) {
        return `${error.message}；反馈批次 ${batchId} 的回执登记尚未确认，将自动重试`;
      }
      return `内核拒绝逐条反馈回执：${String(error)}`;
    }
  }

  /** §10.3 事故迁移：旧 Cloud 已经把原始意见落盘，只需把同一批事实
   * 补登给刚恢复的内核。材料缺失时拒绝启动，不拿 mission 文本猜条目。 */
  private openPersistedReviewFeedback(task: TaskState): void {
    const source = task.summary.delivery?.loop?.review_source;
    const reviewsDir = join(task.summary.workspace, "reviews");
    if (source === "workspace") {
      const value = JSON.parse(readFileSync(
        join(reviewsDir, "local-annotations.json"), "utf-8"));
      const annotations = Array.isArray(value?.annotations)
        ? value.annotations as Annotation[] : [];
      if (!annotations.length) {
        throw new ContinuousReviewMigrationError(
          "工作台检视事故现场缺少 local-annotations.json 条目",
        );
      }
      this.openFeedbackBatch(task, "workspace", annotations.map((item) => ({
        id: `workspace:${item.id}:r${item.rework ?? 0}`,
        source: "workspace",
        source_id: item.id,
        source_revision: item.rework ?? 0,
        kind: "code_review",
        summary: String(item.note ?? "工作台检视意见").slice(0, 1000),
        material: resolve(task.summary.workspace, "reviews", "local-annotations.json"),
        verification: item.author || "author",
        ...(item.file ? { file: item.file } : {}),
        ...(item.line !== undefined ? { line: item.line } : {}),
      })));
      return;
    }
    const discussions = JSON.parse(readFileSync(
      join(reviewsDir, "discussions.json"), "utf-8"));
    if (!Array.isArray(discussions) || !discussions.length) {
      throw new ContinuousReviewMigrationError(
        "MR 检视事故现场缺少 discussions.json 条目",
      );
    }
    this.openFeedbackBatch(task, "mr_discussion",
      (discussions as DiscussionItem[]).map((item) => ({
        id: `mr:${item.id}`,
        source: "mr_discussion",
        source_id: item.id,
        source_revision: discussionRevision(item),
        kind: "code_review",
        summary: String(item.body ?? "MR 检视意见").slice(0, 1000),
        material: resolve(task.summary.workspace, "reviews", "discussions.json"),
        verification: "reviewer",
        ...(item.file ? { file: item.file } : {}),
        ...(item.line !== undefined ? { line: item.line } : {}),
        ...(item.author ? { author: String(item.author).slice(0, 120) } : {}),
      })));
  }

  /** 工作台本地检视修复：用户点“提交并继续修改”本身就是逐条修复授权，
   * 与“MR 上别人留了一条意见、需要责任人先裁决”不是同一种输入。
   * 仍走内核 review 正路，但不让 Agent 再问一遍“这些意见接不接纳”。 */
  private dispatchWorkspaceReviewRepair(
    task: TaskState,
    annotations: Annotation[],
    mission: string,
  ): void {
    const delivery = task.summary.delivery!;
    const max = this.repairBudget(task);
    const previousFailure = delivery.loop?.state === "green" ? undefined : delivery.loop?.failure;
    const failureSha = delivery.loop?.kind === "ci" ? delivery.loop.last_sha : undefined;
    const loop = delivery.loop
      ?? (delivery.loop = { round: 0, max, state: "repairing" as const });
    loop.kind = "review";
    loop.review_source = "workspace";
    loop.workspace_review_pending = true;
    loop.workspace_review_recheck_required = true;
    loop.workspace_review_annotation_ids = [...new Set([
      ...(loop.workspace_review_annotation_ids ?? []),
      ...annotations.map((item) => item.id),
    ])];
    loop.round = 0;
    loop.max = max;
    loop.review_ids = `workspace:${annotations.map((item) =>
      `${item.id}:r${item.rework ?? 0}`).sort().join(",")}:${Date.now()}`;
    loop.replied_ids = undefined;
    loop.state = "repairing";
    loop.diagnosis = undefined;

    // 旧 SHA 的取证/停机状态不能卡住人的新修改。旧失败摘要留在使命里，
    // 让这一轮能顺手一起处理；最终结论只认新提交重新跑出的流水线。
    delivery.waiting_on = undefined;
    delivery.stalled = undefined;
    delivery.stall_class = undefined;
    delivery.verify_deadline = undefined;
    delivery.evidence_gap = undefined;

    const priorPipeline = previousFailure
      ? [
          `- 先前记录的流水线报错${failureSha ? `（提交 ${failureSha}）` : ""}如下。按责任人的最新要求和实际关联决定本轮处理哪些问题，修改可以分别提交。`,
          previousFailure,
          REPAIR_CROSS_REPO_SEARCH,
          `  完整流水线材料若存在，仍在 ${resolve(task.summary.workspace, "pipeline")}；新提交会重新跑权威流水线。`,
        ]
      : [];
    this.enqueueRepair(task, [mission, ...priorPipeline].join("\n\n"), `收到 ${annotations.length} 条本地检视意见，正在修改当前 MR`);
  }

  /** 分支上的外来提交对 Agent 的披露。它们是人直接推上来的,默认可信;
   * 但任何一轮修复会话若不知情,很容易把别人的改动当成脏东西"整理"掉
   * (reset/revert/squash 都够呛),所以派单时必须点名。 */
  private foreignCommitNotice(task: TaskState): string {
    const foreign = task.summary.delivery?.foreign_commits;
    if (!foreign?.count) return "";
    return [
      `注意:本任务分支上有 ${foreign.count} 条不是本任务产生的提交`
        + "(有人直接往分支推了代码),它们已经在你的历史里:",
      ...foreign.subjects.slice(0, 8).map((line) => `- ${line}`),
      "它们默认可信:不要回滚、改写、squash 或\"整理\"掉。"
        + "你的修改接在它们之后即可;确有冲突就如实说明,不要自己替人决定。",
    ].join("\n");
  }

  private repairTaskGitOwnership(task: TaskState, repository: string, onlyIfRootOwned = false): void {
    let detail: string;
    try {
      const repaired = repairContainerTaskGitOwnership({ workspace: task.summary.workspace,
        repository, user: this.options.isolation?.user, onlyIfRootOwned });
      if (!repaired || !onlyIfRootOwned) return;
      detail = `已修复 Git 属主：${repository}`;
    } catch (error) {
      detail = `Git 属主交还失败：${repository}：${String(error)}`;
    }
    try { this.options.log?.(`[container-ownership] 任务 ${task.summary.id} ${detail}`); }
    catch { /* 日志失败也保留原 Git 结果。 */ }
  }

  private checkTaskGitOwnership(task: TaskState): void {
    const cwd = task.cwd;
    if (!cwd || !this.options.isolation?.user || process.platform !== "linux" || process.getuid?.() !== 0) return;
    this.repairTaskGitOwnership(task, cwd, true);
    if (this.isRequirementAnalysis(task)) {
      for (const [index, repo] of (task.summary.repositories ?? []).entries()) {
        this.repairTaskGitOwnership(task, join(cwd, analysisRepositoryName(repo, index)), true);
      }
    }
  }

  private taskGitWorktreeHandoff(task: TaskState, repository: string, onlyIfRootOwned = false) {
    const user = this.options.isolation?.user;
    if (!user || process.platform !== "linux" || process.getuid?.() !== 0) return undefined;
    return (paths: readonly string[]) => {
      this.repairTaskGitOwnership(task, repository, onlyIfRootOwned);
      this.repairTaskGitWorktreeOwnership(task, repository, paths);
    };
  }

  private repairTaskGitWorktreeOwnership(task: TaskState, repository: string, paths: readonly string[]): void {
    try {
      repairContainerGitWorktreeOwnership({ workspace: task.summary.workspace,
        repository, paths, user: this.options.isolation?.user });
    } catch (error) {
      try { this.options.log?.(`[container-ownership] 任务 ${task.summary.id} 工作区属主交还失败：${repository}：${String(error)}`); }
      catch { /* 保留 Git 的原结果。 */ }
    }
  }

  private branchSync(task: TaskState, epoch = task.controlEpoch, stillOwnsWork = () => true, gateFacts?: string): TaskBranchSync {
    const stalledAtStart = task.summary.delivery?.stalled;
    return new TaskBranchSync({
      summary: task.summary, cwd: task.cwd, enabled: !!this.options.host,
      defaultRepository: () => this.effectiveDefaultRepo(), validateRepository: validateRepositoryAddress,
      credential: () => this.options.gitCredential?.(task.summary.luban_account),
      prepareGit: credential => this.prepareHostGitSandbox(credential),
      cleanupGit: sandbox => this.cleanupHostGitCredential(sandbox),
      repairOwnership: cwd => this.repairTaskGitOwnership(task, cwd),
      repairWorktreeOwnership: this.options.isolation?.user && process.platform === "linux" && process.getuid?.() === 0
        ? (cwd, paths) => this.repairTaskGitWorktreeOwnership(task, cwd, paths) : undefined,
      current: () => this.current(task, epoch) && stillOwnsWork() && task.summary.delivery?.stalled === stalledAtStart, persist: () => this.persist(task),
      lastReply: () => task.lastReply, feedbackBaseSha: () => this.feedbackBaseSha(task),
      enqueueRepair: (message, detail) => this.enqueueRepair(task, [message, gateFacts].filter(Boolean).join("\n\n"), detail),
      stall: (message, kind) => this.markVerificationStalled(task, message, kind),
      openFeedback: items => { this.openFeedbackBatch(task, "conflict", items); },
      notifyStopped: () => this.notifyRepairStopped(task),
      deliver: () => this.tryDeliver(task, epoch), log: this.options.log,
    });
  }

  private async runBranchWrite<T>(task: TaskState, write: () => Promise<T>): Promise<T> {
    while (task.branchWriteActive) await Promise.allSettled([task.branchWriteActive]);
    const work = write();
    task.branchWriteActive = work;
    try { return await work; }
    finally { if (task.branchWriteActive === work) task.branchWriteActive = undefined; }
  }

  private absorbForeignRemoteCommits(task: TaskState, branch: string, dispatchRepair = true, epoch = task.controlEpoch) {
    const sync = this.branchSync(task, epoch);
    return this.runBranchWrite(task, () => sync.absorb(branch, dispatchRepair));
  }

  private gateNoticeFor(task: TaskState, sha: string, repairs: GateRepair[]): string {
    return JSON.stringify([publicationScope(task.summary), sha, task.summary.delivery?.pipeline_run_id,
      task.summary.delivery?.target_branch, repairs.map(({ gate }) => JSON.stringify([gate.name, gate.detail])).sort()]);
  }

  private async observeActiveGateFailures(task: TaskState, view: GateView, repairs: GateRepair[]): Promise<void> {
    if (this.repairBudget(task) === 0 || ["paused", "pausing"].includes(task.summary.status) || task.assistantActive
        || task.prepushActive || task.deliveryActive || task.transportActive || task.branchWriteActive
        || new TaskHostLedger(task.summary).pending()) return;
    const sha = view.sourceSha ?? task.summary.delivery?.sha ?? "";
    const restriction = this.ciRepairRestriction(task, sha);
    const current = restriction ? repairs.filter(item => item.kind === "conflict") : repairs;
    if (!current.length) return;
    const conflict = current.some(item => item.kind === "conflict");
    const facts = gateRepairFacts(current);
    const notice = this.gateNoticeFor(task, sha, current);
    if (task.gateNotice === notice) return;
    const message = [conflict ? "MR 已报告与目标分支存在代码冲突。可用 task_control(action=\"sync_branch\") 同步远端任务分支与最新目标分支。" : "",
      facts, ...(!restriction && task.summary.delivery?.sha === sha ? summarizeFailedChecks(task.summary.delivery.checks) : []),
      "结合当前目标与已交办意见，自行安排处理顺序，按影响验证改动。"].filter(Boolean).join("\n");
    if (task.driver) {
      await task.driver.steer(message);
    } else if (task.summary.status === "queued" || task.summary.status === "running") {
      task.pendingMainSteers = [...(task.pendingMainSteers ?? []), message];
    } else if (task.summary.status === "verifying") {
      // 使旧流水线回调失效，再复用当前任务的修复入口。
      task.controlEpoch += 1;
      this.enqueueRepair(task, [task.mission, message].filter(Boolean).join("\n\n"),
        "MR 存在冲突，正在同步分支并自动修复");
    } else return;
    task.gateNotice = notice;
    this.persist(task);
  }

  private syncTargetBeforePush(task: TaskState, target: string, epoch: number) {
    const sync = this.branchSync(task, epoch);
    return this.runBranchWrite(task, () => sync.syncBeforePush(target));
  }

  private async dispatchConflictRepair(task: TaskState, sha: string, max: number | undefined,
    epoch: number, sync?: BranchSyncRequest, gateFacts?: string) {
    const scope = publicationScope(task.summary);
    const run = task.summary.delivery?.pipeline_run_id;
    const ownsWork = () => samePublication(scope, publicationScope(task.summary))
      && run === task.summary.delivery?.pipeline_run_id;
    const owner = sync ? ownsWork : verificationOwner(task, sha);
    const runner = this.branchSync(task, epoch, owner, gateFacts);
    return this.runBranchWrite(task, () => runner.repair(sha, max, sync));
  }

  private deliveryOutbox(task: TaskState): DeliveryOutbox {
    return new DeliveryOutbox(
      join(task.summary.workspace, "delivery-outbox.jsonl"));
  }

  /** 逐条回复绑定实际推送的提交，供后续发送；原始讨论继续由平台跟踪。 */
  private async stageReviewReplies(task: TaskState, publishedSha?: string, previewOnly = false): Promise<{
    ok: boolean;
    detail?: string;
    draftIds?: string[];
  }> {
    const loop = task.summary.delivery?.loop;
    const platformReview = loop?.kind === "review" && loop.review_source !== "workspace";
    const sources = mrReplySources(task.summary);
    const ts = this.isTsTaskFlow(task);
    if (!platformReview && !ts && !sources.tracked) return { ok: true };
    const repliesPath = resolve(task.summary.workspace, "review_replies.md");
    const alreadyReplied = new Set(loop?.replied_ids?.split(",").filter(Boolean) ?? []);
    const known = knownMrDiscussionVersions(task.summary, ts || sources.tracked)
      .filter(item => platformReview || sources.current.some(row => row.id === item.id));
    const expected = known.filter(item => !alreadyReplied.has(item.key));
    if (!expected.length) return { ok: true };
    let sourceSha: string;
    try {
      if (!task.cwd) throw new Error("代码现场不可用");
      sourceSha = publishedSha ?? (previewOnly ? this.feedbackBaseSha(task) : (await this.prePushRevision(task)).sha);
    } catch (error) {
      return {
        ok: false,
        detail: `MR 回复无法绑定最终提交：${String(error)}`,
      };
    }
    const outbox = this.deliveryOutbox(task);
    const staged = new Set(outbox.list()
      .filter(item => item.kind === "review_reply"
        && matchesOutboxMr(task.summary, item.payload)
        && (publishedMrReply(item) || (item.payload.expected_sha === sourceSha && !staleOutboxMrReply(task.summary, item.payload))))
      .map((item) => discussionKeyFromParts(
        item.payload.discussion_id, item.payload.source_revision)));
    const uncovered = expected.filter((item) => !staged.has(item.key));
    if (!uncovered.length) return { ok: true };
    const draftIds = uncovered.map(item => item.id);
    if (!lstatSync(repliesPath, { throwIfNoEntry: false })?.isFile()) {
      return {
        ok: false,
        detail: `Agent 没有留下 MR 逐条回复（缺 ${
          draftIds.join("、")}）。`,
        draftIds,
      };
    }
    let text: string;
    try {
      text = readFileSync(repliesPath, "utf-8");
    } catch (error) {
      return { ok: false, detail: `读取 MR 逐条回复失败：${String(error)}` };
    }
    const parsed = parseReviewReplies(text, draftIds, known.map((item) => item.id));
    const problem = this.mrReplyDraftProblem(parsed);
    if (problem) return { ok: false, detail: problem, draftIds };
    const revisionById = new Map(uncovered.map(item => [item.id, item.revision]));
    const stale = ts || sources.tracked ? parsed.replies.filter(reply =>
      !matchesMrReply(sources.current, reply.id, revisionById.get(reply.id)!, reply.body)).map(reply => reply.id) : [];
    if (stale.length) return { ok: false, detail: `MR 讨论 ${stale.join("、")} 已更新到新版本，需按最新意见重新答复。`, draftIds: stale };
    if (previewOnly) return { ok: true };
    const repo = task.summary.repo_url ?? this.effectiveDefaultRepo() ?? "";
    try {
      for (const reply of parsed.replies) {
        outbox.enqueueReviewReply({
          discussion_id: reply.id,
          source_revision: revisionById.get(reply.id) ?? 0,
          body: reply.body,
          repo,
          mr: task.summary.delivery?.mr_id, mr_url: task.summary.delivery?.mr_url,
          resolve: this.options.delivery?.resolveDiscussions === true,
          expected_sha: sourceSha,
        });
      }
    } catch (error) {
      return {
        ok: false,
        detail: `MR 回复未能加入发送队列，已保留回复草稿：${String(error)}`,
      };
    }
    try { writeFileSync(repliesPath, ""); } catch {
      // outbox 已是权威事实；残留草稿下次会幂等入同一动作，不会重复。
    }
    return { ok: true };
  }

  /** 只在宿主拿到推送收据后发送。临时失败由监控重试，需要人工处理的条目保留原因和已有结果。 */
  private reviewReplyOutboxStalled(task: TaskState): boolean {
    const stalled = task.summary.delivery?.stalled;
    return stalled?.startsWith("检视回复发送账不可读") === true
      || stalled?.startsWith("检视回复投递账不可读") === true;
  }

  private markReviewReplyOutboxUnreadable(
    task: TaskState,
    error: unknown,
  ): false {
    if (task.mergeSettlement || ["completed", "canceled"].includes(task.summary.status)) return false;
    const detail = "检视回复发送账不可读，已停止自动回复；"
      + "请管理员修复任务现场中的 delivery-outbox.jsonl 后重试。"
      + `原因：${String(error).slice(0, 500)}`;
    task.summary.detail = detail;
    task.summary.delivery = {
      ...task.summary.delivery,
      stalled: detail,
      stall_class: "infrastructure",
      waiting_on: detail,
    };
    if (!["await_merge", "waiting_for_human", "paused", "canceled"]
      .includes(task.summary.status)) {
      task.summary.status = "verifying";
    }
    this.persist(task);
    this.options.log?.(`任务 ${task.summary.id} ${detail}`);
    return false;
  }

  private async flushReviewReplyOutbox(task: TaskState): Promise<boolean> {
    if (task.reviewOutboxFlush) return task.reviewOutboxFlush;
    const running = this.flushReviewReplyOutboxOnce(task);
    task.reviewOutboxFlush = running;
    try {
      return await running;
    } finally {
      if (task.reviewOutboxFlush === running) {
        task.reviewOutboxFlush = undefined;
      }
    }
  }

  private async flushReviewReplyOutboxOnce(task: TaskState): Promise<boolean> {
    const platformUrl = this.effectivePlatformUrl();
    const pushedSha = task.summary.delivery?.git_push?.sha;
    if (!platformUrl || !pushedSha) return true;
    const outbox = this.deliveryOutbox(task);
    let pending: DeliveryOutboxItem[];
    let published: ReturnType<typeof publishedMrReplies>;
    try {
      const items = outbox.list();
      pending = items.filter(item => item.state === "pending").sort((a, b) => a.attempts - b.attempts);
      published = publishedMrReplies(task.summary, items);
    } catch (error) {
      return this.markReviewReplyOutboxUnreadable(task, error);
    }
    const budget = AbortSignal.timeout(10_000);
    for (const item of pending) {
      if (budget.aborted || this.shuttingDown || task.mergeSettlement
          || ["completed", "canceled"].includes(task.summary.status)
          || task.summary.delivery?.git_push?.sha !== pushedSha) break;
      const prior = published.get(reviewReplyKey(item));
      if (prior && matchesOutboxMr(task.summary, prior.payload) && matchesOutboxMr(task.summary, item.payload)) {
        try { reusePublishedMrReply(outbox, item, prior); }
        catch (error) { return this.markReviewReplyOutboxUnreadable(task, error); }
        continue;
      }
      if (item.payload.expected_sha !== pushedSha) {
        const reason = `拒绝发送：回复绑定 ${item.payload.expected_sha.slice(0, 12)}`
          + `，当前远端推送收据是 ${pushedSha.slice(0, 12)}`;
        try {
          if (item.last_error !== reason) {
            outbox.markFailed(item.id, reason);
          }
        } catch (error) {
          return this.markReviewReplyOutboxUnreadable(task, error);
        }
        this.options.log?.(
          `任务 ${task.summary.id} 检视回复 SHA 不匹配，${reason}`);
        continue;
      }
      try {
        if (staleOutboxMrReply(task.summary, item.payload)) {
          const reason = "MR 讨论已更新，旧回复已停止发送";
          outbox.markManual(item.id, reason);
          continue;
        }
        if (item.payload.source_revision === undefined) throw new MrReplyNeedsReview("旧回复缺少原评论版本，请在 MR 上核对并处理");
        outbox.markAttempt(item.id);
        const receipt = await postMrDiscussionReply({
          platformUrl,
          discussionId: item.payload.discussion_id,
          repo: item.payload.repo,
          body: item.payload.body,
          resolve: item.payload.resolve,
          expectedRevision: item.payload.source_revision,
          idempotencyKey: item.id,
          mr: item.payload.mr ?? task.summary.delivery?.mr_id,
          headers: this.platformIdentity(task),
          signal: budget,
        });
        outbox.markDelivered(item.id, undefined, receipt?.resolved);
        published.set(reviewReplyKey(item), { ...item, state: "delivered", resolved: receipt?.resolved });
        this.bypass(task, "投影动作", this.options.projection?.recordAction({
          taskId: task.summary.id,
          idemKey: item.id,
          kind: "review_reply",
          request: {
            id: item.payload.discussion_id,
            body: item.payload.body.slice(0, 500),
          },
          startedAt: item.created_at,
          finishedAt: new Date().toISOString(),
        }));
      } catch (error) {
        try {
          if (error instanceof MrReplyNeedsReview) {
            outbox.markManual(item.id, error.message, error.replied);
            if (error.replied) published.set(reviewReplyKey(item), { ...item, state: "manual", replied: true });
          } else outbox.markFailed(item.id, String(error));
        } catch (ledgerError) {
          // 其他恢复链可能已发送成功；先读账区分落账冲突与真正损坏。
          try {
            const current = outbox.list().find((one) => one.id === item.id);
            if (current && current.state !== "pending") continue;
          } catch (readError) {
            return this.markReviewReplyOutboxUnreadable(task, readError);
          }
          return this.markReviewReplyOutboxUnreadable(task, ledgerError);
        }
        this.options.log?.(
          `任务 ${task.summary.id} 检视回复未完成(讨论 ${
            item.payload.discussion_id}): ${String(error)}`);
      }
    }
    // 迟到响应仍如实记入发送账，但不能覆盖合入/取消终态。
    if (task.mergeSettlement || ["completed", "canceled"].includes(task.summary.status)) return true;
    let delivered: string[];
    try {
      const items = outbox.list();
      if (updateMrReplyWait(task.summary, items)) this.persist(task);
      delivered = items.filter((item) => publishedMrReply(item) && matchesOutboxMr(task.summary, item.payload))
        .map(reviewReplyKey);
    } catch (error) {
      return this.markReviewReplyOutboxUnreadable(task, error);
    }
    const loop = task.summary.delivery?.loop;
    if (loop?.kind === "review" && delivered.length) {
      const current = new Set(loop.review_ids?.split(",").filter(Boolean) ?? []);
      const existing = (loop.replied_ids?.split(",").filter(Boolean) ?? [])
        .filter((id) => current.has(id));
      const next = [...new Set([...existing,
        ...delivered.filter((id) => current.has(id))])]
        .sort().join(",");
      const normalizedNext = next || undefined;
      if (normalizedNext !== loop.replied_ids) {
        loop.replied_ids = normalizedNext;
        this.persist(task);
      }
    }
    const stalled = task.summary.delivery?.stalled;
    if (stalled?.startsWith("检视回复发送账不可读")
      || stalled?.startsWith("检视回复投递账不可读")) {
      delete task.summary.delivery!.stalled;
      delete task.summary.delivery!.stall_class;
      if (task.summary.delivery?.waiting_on === stalled) {
        task.summary.delivery.waiting_on = undefined;
      }
      if (task.summary.detail === stalled) {
        task.summary.detail = task.summary.status === "await_merge"
          ? "检视回复发送账已恢复，继续等待 MR 检视与合入"
          : "检视回复发送账已恢复，继续交付验证";
      }
      this.persist(task);
    }
    return true;
  }

  /** 流水线证据口:终态时把平台事实(sha/status/可选 checks/来源)写成文件喂给
   * 内核仓的 `pipeline record`,内核绑工作区当前 HEAD 裁决并把结论写
   * 进 .mae-flow.json 的 quality.external_verification——判定一行不在
   * 本仓(红线:内核唯一权威;宿主只递事实)。delivery.attested 是那份
   * 现场记录的镜像戳。30s 预算；登记失败返回 undefined，总体绿灯
   * 必须 fail-closed 留在 verifying，红灯仍可进入轻量修复环。 */
  private async recordPipelineEvidence(
    task: TaskState,
    sha: string,
    status: "success" | "failed",
    checks: PipelineCheck[] | undefined,
    retryDeadline?: number,
    current = () => true,
  ): Promise<PipelineAttestation | { conflict: string } | undefined> {
    const kernelRoot = this.options.host?.kernelRoot;
    const delivery = task.summary.delivery;
    if (!kernelRoot || !task.cwd || !delivery) return undefined;
    const factsPath = join(task.summary.workspace, "pipeline-facts.json");
    try {
      const facts = {
        sha,
        status,
        ...(checks !== undefined ? { checks } : {}),
        ...(delivery.git_push ? { git_push: delivery.git_push } : {}),
        source: this.effectivePlatformUrl() ?? "",
        url: delivery.mr_url ?? "",
      };
      writeFileSync(factsPath, JSON.stringify(facts, null, 2));
      if (this.isTsTaskFlow(task)) {
        const tsVerdict = recordTsPipelineEvidence({
          cwd: task.cwd, workspace: task.summary.workspace, taskId: task.summary.id,
          sha,
          status,
          checks,
          source: this.effectivePlatformUrl() ?? "",
          url: delivery.mr_url ?? "",
        });
        task.progressPulse = undefined;
        if (tsVerdict) {
          delivery.attested = `${tsVerdict.verdict}@${tsVerdict.sha.slice(0, 12)}`;
          return {
            verdict: tsVerdict.verdict,
            sha: tsVerdict.sha,
            reason: tsVerdict.reason,
            checks: tsVerdict.checks,
          };
        }
      }
      const proof = this.continuousReviewTask(task)
        ? createKernelHostProof({
            cwd: task.cwd,
            workspace: task.summary.workspace,
            taskId: task.summary.id,
            action: "pipeline-record",
            payload: facts,
          })
        : undefined;
      const gitView = createSafeGitView(task.cwd);
      const result = await new Promise<
        { code: number | null; out: string; err: string }>(
        (resolve) => {
          const child = spawn(this.options.host!.python ?? "python3",
            [join(kernelRoot, "scripts", "mae-flow.py"),
             "pipeline", "record", "--file", factsPath,
             ...(proof ? ["--host-proof", proof.path] : [])],
            {
              cwd: task.cwd!,
              stdio: ["ignore", "pipe", "pipe"],
              env: gitView.environment(),
            });
          let out = "";
          let err = "";
          child.stdout.setEncoding("utf-8");
          child.stderr.setEncoding("utf-8");
          child.stdout.on("data", (chunk: string) => (out += chunk));
          child.stderr.on("data", (chunk: string) => (err += chunk));
          const timeout = Math.min(30_000, (retryDeadline ?? Infinity) - Date.now());
          const timer = setTimeout(() => child.kill("SIGKILL"), Math.max(1, timeout));
          timer.unref();
          child.on("close", (code) => {
            clearTimeout(timer);
            resolve({ code, out, err });
          });
          child.on("error", () => {
            clearTimeout(timer);
            resolve({ code: null, out, err });
          });
        }).finally(() => {
          gitView.cleanup();
          proof?.cleanup();
        });
      if (!current() || !task.summary.delivery) return undefined;
      // 内核约定:末行是机器可读的裁决 JSON(quality.pipeline 原文)。
      const lastLine = result.out.trim().split("\n").at(-1) ?? "";
      let record: Record<string, unknown> | undefined;
      try {
        record = JSON.parse(lastLine);
      } catch {
        record = undefined;
      }
      if (result.code === 0 && typeof record?.verdict === "string") {
        task.summary.delivery.attested =
          `${record.verdict}@${String(record.sha ?? sha).slice(0, 12)}`;
        return {
          verdict: record.verdict,
          sha: typeof record.sha === "string" ? record.sha : sha,
          reason: typeof record.reason === "string" ? record.reason : undefined,
          checks: record.checks && typeof record.checks === "object"
            ? record.checks as Record<string, unknown> : undefined,
        };
      } else {
        const conflict = ownerDecisionConflict(result.err);
        if (conflict) return { conflict };
        if (retryDeadline !== undefined && Date.now() >= retryDeadline) return undefined;
        task.summary.delivery.attested = "未裁决(内核登记失败,详见服务日志)";
        this.options.log?.(
          `任务 ${task.summary.id} 流水线证据登记失败(code `
          + `${result.code ?? "spawn-error"}): ${result.out.slice(0, 2_000)} `
          + result.err.slice(0, 4_000));
      }
    } catch (error) {
      if (!current() || !task.summary.delivery) return undefined;
      task.summary.delivery.attested = "未裁决(登记异常,详见服务日志)";
      this.options.log?.(
        `任务 ${task.summary.id} 流水线证据登记异常: ${String(error)}`);
    }
    return undefined;
  }

  private pipelineMaterialSource(task: TaskState): PipelineEvidenceSource {
    return { ...publicationScope(task.summary), run_id: task.summary.delivery?.pipeline_run_id };
  }

  private isCurrentPipelineMaterial(task: TaskState, source: PipelineEvidenceSource): boolean {
    return samePublication(source, publicationScope(task.summary))
      && task.summary.delivery?.pipeline_run_id === source.run_id;
  }

  /** Agent 和后台共用当前流水线的一次下载。旧会话或其他交付的结果不会写入当前目录。 */
  private async mirrorPipelineArtifacts(task: TaskState, timeoutMs = 120_000, current?: () => boolean, generation?: string): Promise<string[]> {
    const platformUrl = this.effectivePlatformUrl();
    const source = this.pipelineMaterialSource(task);
    const dir = join(task.summary.workspace, "pipeline");
    const epoch = task.controlEpoch;
    if (!platformUrl || !source.sha || (current && !current())) return [];
    try {
      const active = task.pipelineArtifactRead;
      generation ??= scopePipelineArtifacts(dir, source.sha, !active, source);
      if (active?.generation === generation && active.epoch === epoch) {
        const files = await withRemoteReadTimeout(() => active.files, timeoutMs);
        return current && !current() ? [] : files;
      }
      const files = withRemoteReadTimeout(signal => mirrorPipelineArtifactsShared({
        platformUrl, sha: source.sha, verifyRun: { id: source.run_id }, repo: source.repo || this.effectiveDefaultRepo() || "",
        current: () => !signal.aborted && this.current(task, epoch) && this.isCurrentPipelineMaterial(task, source),
        timeoutMs, generation, dir, mrUrl: task.summary.delivery?.mr_url, headers: this.platformIdentity(task),
        log: message => this.options.log?.(`[pipeline-mirror] 任务 ${task.summary.id}: ${message}`),
      }), timeoutMs);
      const read = task.pipelineArtifactRead = { epoch, generation, files };
      try {
        const written = await files;
        return current && !current() ? [] : written;
      } finally {
        if (task.pipelineArtifactRead === read) task.pipelineArtifactRead = undefined;
      }
    } catch (error) {
      this.options.log?.(
        `任务 ${task.summary.id} 流水线材料镜像失败(走摘要通道): `
        + String(error));
      return [];
    }
  }

  private fetchDiscussions(task: TaskState): Promise<DiscussionFetch> {
    return fetchMrDiscussions({ platformUrl: this.effectivePlatformUrl(),
      repo: task.summary.repo_url ?? this.effectiveDefaultRepo() ?? "",
      delivery: task.summary.delivery, headers: this.platformIdentity(task) });
  }

  private enqueueRepair(task: TaskState, mission: string, detail: string): void {
    if (task.summary.delivery?.final_mr) return;
    const context = [mission, this.foreignCommitNotice(task), this.activeFeedbackReceiptInstructions(task)].filter(Boolean).join("\n\n");
    task.mission = context;
    if (task.retainedSession) task.retainedSession.message = context;
    this.queueMainSession(task, detail);
  }

  /** 重新排队只调度执行。工具结果和插话在原会话或恢复会话中各交付一次。 */
  private queueMainSession(task: TaskState, detail: string): void {
    task.summary.status = "queued";
    task.summary.detail = detail;
    task.resume = true;
    this.persist(task, true);
    if (!this.queue.includes(task.summary.id)) this.queue.push(task.summary.id);
    setImmediate(() => this.bypass(undefined, "任务泵", this.pump()));
  }

  private moonlightEnabledFor(task: TaskState, force = false): boolean {
    if (task.summary.approval_mode === "manual") return false;
    if (task.summary.approval_mode === "moonlight") return true;
    if (force) return true;
    return this.options.moonlight?.(task.summary.luban_account) ?? false;
  }

  /** 修复轮已有责任人授权时允许继续内核的单一确认节点。业务问题交给人回答。 */
  private async workspaceReviewNodeAnswer(task: TaskState): Promise<{
    why: string;
    answers: Record<string, string>;
    notes: string;
  } | undefined> {
    const waiting = task.summary.waiting;
    const loop = task.summary.delivery?.loop;
    if (!waiting || tsStageConfirmationContext(waiting.question) || loop?.kind !== "review" || loop.review_source !== "workspace"
        || !loop.workspace_review_recheck_required || loop.state !== "repairing") {
      return undefined;
    }
    if ([HOST_PUSH_CONFIRM_STEP, CLOUD_PUSH_CONFIRM_STEP, ANALYSIS_REPOSITORY_STEP,
      CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP, CLOUD_SPLIT_PROPOSAL_STEP].includes(waiting.step)) {
      return undefined;
    }
    // 澄清卡是 Agent 缺信息在问人,不是流程节点,平台不代答。
    if ((waiting.question as Record<string, unknown>)?.purpose === "clarification") {
      return undefined;
    }
    const questions = ((waiting.question as any)?.questions ?? []) as Array<{
      question?: string;
      options?: string[];
    }>;
    if (questions.length !== 1) return undefined;
    if (this.unresolvedAnnotations(task)
        .some((item) => item.sent_via !== "review_repair")) {
      return undefined;
    }
    const closing = stepChoiceEffects(
      this.options.host?.kernelRoot,
      this.reviewContractStep(task, waiting),
    ).filter((effect) => effect.closesFeedback);
    const item = questions[0];
    const chosen = item.options?.find(option => closing.some(effect => matchesStepChoice(effect, option)));
    if (!chosen || !item.question) return undefined;
    const answers = { [item.question]: chosen };
    let receiptNote: string;
    try {
      const receipts = await this.consumeWorkspaceReviewReceipts(task);
      receiptNote = receipts.ok
        ? receipts.clarifications?.length
          ? `逐条回执已登记,${receipts.clarifications.length} 条需意见作者补充说明(已通知作者)`
          : "逐条回执已登记齐全"
        : `逐条回执尚未齐全(${receipts.detail ?? "缺回执"}),会话结束前必须补齐`;
    } catch (error) {
      receiptNote = `读取逐条回执失败:${String(error)}`;
    }
    this.persist(task);
    return {
      why: `工作台修复轮内部确认节点,${receiptNote}`,
      answers,
      notes: `系统自动交卷(工作台修复轮的内部确认节点;${receiptNote})。`
        + "任务责任人可以在检视看板逐条核对。",
    };
  }

  /** 重送真实的下单选择或同一份配置的原答复。月光模式另可放行已授权的明确审批。 */
  private autoAnswerFor(task: TaskState, forceMoonlight = false): {
    why: string;
    answers: Record<string, string>;
    notes: string;
  } | undefined {
    const waiting = task.summary.waiting;
    const questions = ((waiting?.question as any)?.questions ?? []) as Array<{
      question?: string;
      options?: string[];
    }>;
    if (!waiting || questions.length === 0 || tsStageConfirmationContext(waiting.question)) return undefined;
    // push 前确认卡是用户**显式开启**的"我要亲自看一眼",月光免审批
    // 不得代答它——两者都是用户意志,更具体的那个赢。
    // 拆分提议同理:拆不拆是责任人的一票,月光不代答。
    if (waiting.step === ANALYSIS_REPOSITORY_STEP || waiting.step === HOST_PUSH_CONFIRM_STEP
        || waiting.step === CLOUD_PUSH_CONFIRM_STEP
        || waiting.step === CLOUD_REQUIREMENT_ANALYSIS_CONFIRM_STEP
        || waiting.step === CLOUD_SPLIT_PROPOSAL_STEP) {
      return undefined;
    }
    // 最终方案卡同时决定拆不拆分；月光模式不能替责任人同意 Agent 的建议。
    if (this.isRequirementGraphReviewWaiting(task, waiting)) return undefined;
    // 澄清卡(Agent 处理检视意见时缺信息,单独问人)只能由人答:月光免审批、
    // 下单预选都不代答——代答等于机器替人编造缺失的信息。
    if ((waiting.question as Record<string, unknown>)?.purpose === "clarification") {
      return undefined;
    }
    const moonlight = this.moonlightEnabledFor(task, forceMoonlight);
    const hasUnresolvedAnnotations = this.unresolvedAnnotations(task).length > 0;
    const contractStep = this.reviewContractStep(task, waiting);
    const effects = stepChoiceEffects(
      this.options.host?.kernelRoot,
      contractStep,
    );
    const lane = task.summary.lane;
    if (contractStep === "config_confirm" && task.summary.delivery?.loop?.review_source === "workspace"
        && task.summary.delivery.loop.state === "repairing" && (waiting.context?.trim() || waiting.preface?.trim())) {
      const previous = task.humanGate.resolved().findLast(record => record.step === waiting.step && !!record.decided_by);
      // 只重送责任人看过同一份完整材料时的原选择和附言；历史机器代答没有责任人身份。
      if (previous?.decided_by && previous.decided_by === (task.summary.luban_account ?? "本地用户")
          && previous.resolved_at <= waiting.created_at
          && previous.preface === waiting.preface && previous.context === waiting.context
          && JSON.stringify(previous.question) === JSON.stringify(waiting.question)
          && previous.answers && questions.every(item => item.options?.includes(previous.answers![String(item.question ?? "")]))) {
        return { why: "沿用责任人对同一份配置的答复", answers: previous.answers,
          notes: [`沿用责任人已提交的配置答复（${previous.waiting_id}）`, previous.notes].filter(Boolean).join("\n") };
      }
    }
    const workflowMenu = !contractStep || ["workflow_select", "config_confirm"].includes(contractStep);
    const kernelRoot = lane && workflowMenu ? this.options.host?.kernelRoot ?? discoverKernelRoot(resolve(process.cwd())) : undefined;
    const reasons = new Set<string>();
    const answers: Record<string, string> = {};
    for (const item of questions) {
      const text = String(item.question ?? "");
      const preselected = lane && workflowMenu ? preselectedWorkflow(kernelRoot, lane, item.options) : undefined;
      if (preselected) {
        answers[text] = preselected;
        reasons.add(`下单预选交付方式:${lane}`);
      } else if (moonlight) {
        // 有检视意见时绝不自动放行；开放题也必须由人明确填写。月光只
        // 能提交真实选项，不能再拿一段自由文本冒充内核分支值。
        if (hasUnresolvedAnnotations || !(item.options?.length)) {
          return undefined;
        }
        const closing = effects.filter((effect) => effect.closesFeedback);
        const chosen = item.options.find((option) => closing.some((effect) =>
          matchesStepChoice(effect, option)))
          ?? simpleApprovalOption(item.options);
        if (!chosen) {
          // 兜底选第一项曾在这里:选项顺序一变就可能替人选中"打回"
          // 之类的反向分支(2026-08-30 审计)。月光只代答认得出的
          // "通过"类选项;认不出=形状漂移,整卡退回人,不猜。
          this.options.log?.(
            `任务 ${task.summary.id} 月光模式认不出明确的通过类选项`
            + `(${(item.options ?? []).join("/")}),整卡退回等人`);
          return undefined;
        }
        answers[text] = chosen;
        reasons.add(`月光模式选择:${chosen}`);
      } else {
        // 答不上,整卡留给人。但有一种"答不上"必须留明账:问题**正文**
        // 里带着用户选的交付方式,选项里却没有——十有八九是模型自造了
        // "是否选择局部修改?"式的是/否卡(私有网络实测)。宿主不替内核判
        // 是/否算不算数,但要把"预答为什么没接住"写清楚,不然现场只看到
        // "又在等人",查不到为什么。
        if (lane && text.includes(lane)) {
          this.options.log?.(
            `任务 ${task.summary.id} 交付方式卡不是标准形状:问题提到`
            + `「${lane}」但选项(${(item.options ?? []).join("/")})里没有`
            + `它,预答无法命中,退回等人——多半是模型自造了是/否确认卡`);
        }
        return undefined; // 有答不上的问题,整卡留给人
      }
    }
    return {
      why: [...reasons].join(" + "),
      answers,
      notes: `系统自动交卷(${[...reasons].join(";")}),非人工现场答复；`
        + "已提交结构化选项，供事后人工复盘",
    };
  }

  /** 自动交卷:走人工决定同一条通路(decide),内核台账、事件、
   * 竞态语义一字不差;人若抢先答了(409/状态翻篇)就当没发生。 */
  private async autoDecide(
    task: TaskState,
    auto: { answers: Record<string, string>; notes: string },
    waiting: WaitingRecord,
    repairNodeWaitingId?: string,
  ): Promise<void> {
    if (task.summary.status !== "waiting_for_human" || task.summary.waiting?.waiting_id !== waiting.waiting_id
        || task.summary.waiting.state_version !== waiting.state_version) return;
    try {
      const questions = (((waiting.question as any)?.questions ?? []) as Array<{
        question?: string;
        options?: string[];
      }>);
      const selectedOptions: Record<string, string> = {};
      const freeResponses: Record<string, string> = {};
      for (const question of questions) {
        const key = String(question.question ?? "");
        const answer = auto.answers[key];
        if (!answer) continue;
        if (question.options?.includes(answer)) selectedOptions[key] = answer;
        else freeResponses[key] = answer;
      }
      await this.decide(task.summary.id, {
        state_version: waiting.state_version,
        selected_options: selectedOptions,
        free_responses: freeResponses,
        comment: auto.notes,
        waiting_id: waiting.waiting_id,
      }, repairNodeWaitingId === waiting.waiting_id ? "workspace_review" : "preauthorized");
    } catch (error) {
      this.options.log?.(
        `任务 ${task.summary.id} 自动交卷未生效(可能人已答): ${String(error)}`);
    }
  }

  previewMoonlight(account: string): {
    waiting: number;
    eligible: number;
    blocked_annotations: number;
    blocked_other: number;
  } {
    let waiting = 0;
    let eligible = 0;
    let blockedAnnotations = 0;
    for (const task of this.tasks.values()) {
      if (task.summary.status !== "waiting_for_human"
          || task.summary.luban_account !== account) continue;
      waiting += 1;
      if (this.unresolvedAnnotations(task).length) {
        blockedAnnotations += 1;
        continue;
      }
      if (this.autoAnswerFor(task, true)) eligible += 1;
    }
    return {
      waiting,
      eligible,
      blocked_annotations: blockedAnnotations,
      blocked_other: waiting - eligible - blockedAnnotations,
    };
  }

  private releasePushDecisionAnnotations(task: TaskState): void {
    try {
      this.annotations(task).releaseQueuedDecision();
    } catch (error) {
      this.options.log?.(`任务 ${task.summary.id} 恢复待交办意见失败：${String(error)}`);
    }
  }

  private lastLegacyHostPushDecision(task: TaskState): WaitingRecord | undefined {
    return task.humanGate.resolved().findLast(record => record.step === HOST_PUSH_CONFIRM_STEP);
  }

  private legacyHostPushOperation(ledger: TaskHostLedger, waiting: WaitingRecord) {
    return ledger.read().operations.find(operation => operation.input.action === "push"
      && (operation.id === waiting.call_id || operation.push_waiting_id === waiting.waiting_id));
  }

  private legacyPushReviewText(task: TaskState, waiting: WaitingRecord): string {
    const text = legacyPushAdjustmentText(waiting);
    if (text || !legacyPushAdjustmentSelected(waiting)) return text;
    const ids = waiting.continuation?.annotation_ids;
    return this.annotations(task).list().filter(item =>
      (item.status === "sent" || pendingReviewAnnotation(item)) && item.route !== "memory"
      && (Array.isArray(ids) && ids.length ? ids.includes(item.id) : item.author === waiting.decided_by))
      .map(item => item.note.trim()).filter(Boolean).join("\n");
  }

  private legacyPushDeferred(task: TaskState, waiting: WaitingRecord, review = this.legacyPushReviewText(task, waiting)): boolean {
    return !review && legacyPushAdjustmentSelected(waiting);
  }

  /** 沿用任务暂停。旧卡只保留作恢复原推送入口的依据。 */
  private pauseLegacyPush(task: TaskState, waiting: WaitingRecord): void {
    this.releasePushDecisionAnnotations(task);
    if (task.mission?.startsWith(LEGACY_HOST_PUSH_REPAIR)) task.mission = undefined;
    task.summary.waiting = waiting;
    task.summary.status = "paused";
    task.summary.detail = "已暂缓推送，请补充调整要求或检视意见后继续";
    task.summary.control = { last_action: "pause", actor: waiting.decided_by ?? task.summary.luban_account ?? "系统",
      at: new Date().toISOString(), paused_from: "waiting_for_human" };
    this.persist(task);
  }

  /** 旧待办退役后回到原推送入口；已经落盘的修改决定仍按原话恢复。 */
  private continueRetiredPushWaiting(task: TaskState, save = () => this.persist(task)): boolean {
    const waiting = task.summary.waiting;
    if (!waiting || ![CLOUD_PUSH_CONFIRM_STEP, HOST_PUSH_CONFIRM_STEP].includes(waiting.step)) return false;
    const record = task.humanGate.get(waiting.waiting_id);
    const resumed = task.summary.status === "paused";
    if (record?.status === "resolved" && (!resumed || !legacyPushAdjustmentSelected(record) || legacyPushAdjustmentText(record))) return false;
    const hostPush = waiting.step === HOST_PUSH_CONFIRM_STEP;
    let pendingHostPush = false;
    if (hostPush) {
      const ledger = new TaskHostLedger(task.summary);
      const operation = this.legacyHostPushOperation(ledger, waiting);
      if (!resumed && record?.status === "waiting" && operation?.sha && operation.branch) {
        const last = this.lastLegacyHostPushDecision(task);
        const declined = last && this.legacyPushDeferred(task, last) && this.legacyHostPushOperation(ledger, last);
        if (declined && declined.branch === operation.branch && declined.sha === operation.sha) {
          this.pauseLegacyPush(task, record);
          return true;
        }
      }
      if (resumed && operation?.state === "failed" && operation.result === "用户要求调整本次推送"
          && !ledger.pending()) {
        ledger.update({ ...operation, state: "queued", result: undefined });
      }
      pendingHostPush = ledger.pending()?.input.action === "push";
    }
    if (record?.status === "waiting") task.humanGate.supersede(record.waiting_id, {
      stateVersion: record.state_version,
      notes: "推送确认已取消，任务继续交付",
    });
    this.releasePushDecisionAnnotations(task);
    task.summary.waiting = undefined;
    if (task.summary.delivery) delete task.summary.delivery.push_review;
    task.summary.status = pendingHostPush ? "running" : "verifying";
    task.summary.detail = "正在接续交付";
    save();
    this.bypass(task, "恢复自动推送", pendingHostPush ? this.finishHostAction(task) : this.tryDeliver(task, task.controlEpoch));
    return true;
  }

  setTaskApprovalMode(
    id: string,
    mode: "inherit" | "manual" | "moonlight",
    includeCurrent = false,
  ): { task: TaskSummary; swept: number; blocked_annotations: number } {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError(`任务 ${id} 不存在`);
    task.summary.approval_mode = mode === "inherit" ? undefined : mode;
    this.persist(task);
    const blockedAnnotations = this.unresolvedAnnotations(task).length;
    let swept = 0;
    if (mode === "moonlight" && includeCurrent
        && task.summary.status === "waiting_for_human"
        && !blockedAnnotations) {
      const auto = this.autoAnswerFor(task);
      if (auto && task.summary.waiting) {
        swept = 1;
        void this.autoDecide(task, auto, task.summary.waiting);
      }
    }
    return {
      task: { ...task.summary },
      swept,
      blocked_annotations: blockedAnnotations,
    };
  }

  /** 仅在调用方明确选择“同时处理当前待办”后清场。默认启用月光模式
   * 不会调用这里，因此只影响后续节点。 */
  sweepMoonlight(account: string): number {
    let swept = 0;
    for (const task of this.tasks.values()) {
      if (task.summary.status !== "waiting_for_human") continue;
      if (task.summary.luban_account !== account) continue;
      const auto = this.autoAnswerFor(task);
      if (auto && task.summary.waiting) {
        swept += 1;
        void this.autoDecide(task, auto, task.summary.waiting);
      }
    }
    return swept;
  }

  /** 待办 → 小协作平台。发送失败不改流程状态;结果回填 summary.notify
   * 供页面标红。未配置通知器或未填账号时静默跳过(演示模式)。 */
  private notifyWaiting(task: TaskState): void {
    const { notifier } = this.options;
    const waiting = task.summary.waiting;
    const account = task.summary.luban_account;
    if (!notifier || !waiting || !account) return;
    if (isFinalCodeReview(waiting) && !hasCurrentReviewReport(deliveryReportView(task.summary.workspace), waiting.waiting_id)) return;
    const questions = (((waiting.question as any)?.questions ?? []) as Array<{
      question?: string;
      options?: string[];
    }>).map((item): NotifyQuestion => ({
      question: String(item.question ?? ""),
      options: Array.isArray(item.options) ? item.options.map(String) : [],
    }));
    const subject = task.summary.title ?? task.summary.requirement;
    const clarifying = (waiting.question as Record<string, unknown>)?.purpose
      === "clarification";
    const deliver = (
      recipient: string, waitingId: string, stateVersion?: number,
    ) => notifier.notifyWaiting({
      waitingId,
      stateVersion,
      taskId: task.summary.id,
      subject,
      account: recipient,
      step: waiting.step,
      context: waiting.context,
      questions,
      summary: waiting.step === MR_DESCRIPTION_STEP ? "待填写 MR 标题" : clarifying ? "Agent 处理检视意见时缺少信息,需要你补充" : "需要你确认",
      link: personalTaskLink(
        this.notificationLinkBase(),
        recipient,
        task.summary.id,
      ),
    });
    this.bypass(task, "待办通知",
      deliver(account, waiting.waiting_id, waiting.state_version)
        .then((record) => {
          if (task.summary.luban_account !== account || !notifier.list().includes(record)) return;
          task.notifyRecord = record;
          // 发送结果(尤其"没送到")要活过重启:不落盘的话,重启后页面
          // 红旗消失,"通知失败"从可见事实变成不可见事实(2026-08-29
          // 部署审计实锤)。写盘失败由 writeTaskState 自己记日志,纯旁路。
          this.writeTaskState(task);
        }));
    // 受邀参与讨论的人能回答分析期的问题卡,不通知等于邀请了不喊人。
    // 拍板类卡只认责任人,不扰。键按人分开:通知器按 waiting_id 幂等,
    // 复用同一个键第二个人永远收不到;不带 state_version——手机短码
    // 审批只给责任人,参与人在页面上答。页面上的通知红旗只跟责任人
    // 那条走,参与人的发送结果不覆盖它。
    if (this.ownerOnlyWaiting(waiting)) return;
    for (const participant of this.discussionParticipants(task)) {
      this.bypass(task, "讨论邀请通知",
        deliver(participant, `${waiting.waiting_id}#${participant}`));
    }
    // 澄清卡问的是意见作者:被追问的人不是责任人时也要喊到(他能在页面
    // 上答这张卡;答复权限见 server 的 canAnswerClarification)。
    if (clarifying) {
      for (const author of this.clarificationRespondents(task, waiting)) {
        if (author === account) continue;
        this.bypass(task, "追问作者通知",
          deliver(author, `${waiting.waiting_id}#${author}`));
      }
    }
  }

  /** 澄清卡追问的那些意见的作者——除责任人外,他们也能答这张卡。 */
  clarificationRespondents(task: TaskState, waiting: WaitingRecord): string[] {
    const question = (waiting.question ?? {}) as Record<string, unknown>;
    if (question.purpose !== "clarification") return [];
    const ids = new Set(Array.isArray(question.annotation_ids)
      ? question.annotation_ids.map(String) : []);
    if (!ids.size) return [];
    return [...new Set(this.annotations(task).list()
      .filter((item) => ids.has(item.id)).map((item) => item.author))];
  }

  /** HTTP 层问:这个人能不能答当前这张澄清卡(意见作者 ≠ 责任人的情形)。 */
  canAnswerClarification(id: string, username: string | undefined): boolean {
    const task = this.tasks.get(id);
    const waiting = task?.summary.waiting;
    if (!task || !waiting || !username) return false;
    return this.clarificationRespondents(task, waiting).includes(username);
  }

  private prepareHostGitSandbox(credential: { username: string; password: string } | undefined) {
    return new HostGitSandbox(this.options.dataDir, this.options.log).prepare(credential);
  }

  private cleanupHostGitCredential(prepared: { dir: string } | undefined): void {
    new HostGitSandbox(this.options.dataDir, this.options.log).cleanup(prepared);
  }

  private registerAgentPlatformLocalExcludes(cwd: string, deliveryExcludedPaths: string[] = [], task?: TaskState): void {
    try {
      registerAgentPlatformLocalExcludes(cwd, deliveryExcludedPaths,
        () => [...this.tasks.values()].find(task => task.cwd === cwd)?.summary.delivery_selection, message => this.options.log?.(message));
    } finally {
      if (task) this.repairTaskGitOwnership(task, cwd, true);
    }
  }

  private hardenAgentGitBoundary(agentDir: string, cwd?: string, task?: TaskState): void {
    hardenAgentGitBoundary(agentDir, cwd, repository => this.registerAgentPlatformLocalExcludes(repository),
      task && (repository => this.repairTaskGitOwnership(task, repository, true)));
  }

  /** Agent 会话已释放后由宿主完成唯一一次传输，并立刻从远端反查 SHA。
   * 返回值既是 TaskSummary 现场，也是 `pipeline record` 的内核收据。 */
  private async readPushFileList(task: TaskState, branch: string, head: string): Promise<PushFileList> {
    const unavailable = (reason: string): PushFileList => ({ branch, head_sha: head, unavailable_reason: reason });
    if (!task.cwd) return unavailable("工作区不可读，暂时不能计算本次推送清单");
    let sandbox: ReturnType<TaskService["prepareHostGitSandbox"]> | undefined;
    try {
      const configured = task.summary.repo_url ?? this.effectiveDefaultRepo();
      if (!configured) return unavailable("未配置权威代码仓，暂时不能计算本次推送清单");
      validateRepositoryAddress(configured);
      if (!/^[a-z]:[\\/]/i.test(configured) && /^[a-z][a-z\d+.-]*:/i.test(configured)
          && !/^(?:https?|file):\/\//i.test(configured)) return unavailable("代码仓传输协议不受支持");
      const remote = /^(?:https?|file):\/\//i.test(configured) ? configured : resolve(configured);
      let target = task.summary.delivery?.target_branch ?? task.summary.baseline;
      try {
        const state = JSON.parse(readFileSync(join(task.cwd, ".mae-flow.json"), "utf8"));
        target = task.summary.delivery?.target_branch ?? state.config?.["基线分支"] ?? target;
      } catch { /* 旧现场仍可使用任务保存的目标分支。 */ }
      sandbox = this.prepareHostGitSandbox(this.options.gitCredential?.(task.summary.luban_account));
      const sourceRef = `refs/heads/${branch}`, targetRef = target ? `refs/heads/${target}` : undefined;
      const observed = await runGitProcess([...sandbox.args, "ls-remote", "--heads", remote,
        sourceRef, ...(targetRef ? [targetRef] : [])], { timeoutMs: 30_000, env: sandbox.env });
      if (observed.status !== 0) return unavailable("远端分支查询失败，未把全量 MR 文件冒充本次增量");
      const refs = new Map(observed.stdout.trim().split(/\r?\n/).map(line => {
        const [sha, ref] = line.split(/\s+/); return [ref, sha];
      }));
      return await pendingPushFiles(task.cwd, branch, head, refs.get(sourceRef) ?? null, targetRef ? refs.get(targetRef) : undefined);
    } catch {
      return unavailable("本次推送差异读取失败，请查看代码改动；没有生成文件过滤或新的审批");
    } finally {
      if (sandbox) this.cleanupHostGitCredential(sandbox);
    }
  }

  private presentPushFileList(task: TaskState, manifest: PushFileList): void {
    // 只记展示事实；历史清单不成为下一次推送的授权或比较起点。
    const payload = { ...manifest };
    const driver = task.driver ?? task.retainedSession?.driver;
    if (driver) { driver.notePushFileList(payload); return; }
    const log = new EventLog(this.eventLogPath(task.summary.id), event => this.bypass(
      task, "记录推送清单", this.options.projection?.appendEvent(event)));
    log.append({ eventId: log.lastEventId() + 1, taskId: task.summary.id, sessionId: "main",
      ts: new Date().toISOString(), kind: "push_file_list", payload });
  }

  private async pushFromHost(task: TaskState, branch: string, expectedSha?: string, auxiliary?: AuxiliaryRepository): Promise<GitPushReceipt> {
    if (task.transportActive) throw new TaskControlError("已有宿主传输正在执行");
    const work = this.pushFromHostTransport(task, branch, expectedSha, undefined, auxiliary);
    task.transportActive = work;
    try { return await work; } finally { if (task.transportActive === work) task.transportActive = undefined; }
  }

  private async pushFromHostTransport(
    task: TaskState,
    branch: string,
    expectedSha?: string,
    metadataOnlySha?: string,
    auxiliary?: AuxiliaryRepository,
  ): Promise<GitPushReceipt> {
    if (task.driver) {
      throw new Error("安全拒绝：Agent 会话仍在，不能执行宿主 Git 推送");
    }
    if (!task.cwd) throw new Error("任务没有代码工作区，不能推送");
    const epoch = task.controlEpoch;
    const cwd = auxiliary ? taskRepositoryPath(task.cwd, auxiliary.url, "auxiliary") : task.cwd;
    if (auxiliary && (branch !== auxiliary.branch
        || readCheckoutGit(cwd, ["symbolic-ref", "--quiet", "HEAD"]) !== `refs/heads/${branch}`
        || (await runSafeWorktreeGitAsync(cwd, ["merge-base", "--is-ancestor", auxiliary.base_sha, "HEAD"],
          { timeoutMs: 30_000 })).status !== 0)) {
      throw new TaskControlError("辅助仓 HEAD 必须位于已绑定工作分支，并保留登记时的基线提交");
    }
    const deliverySnapshot = await deliveryChangeSnapshot(cwd, auxiliary?.base_sha);
    if (auxiliary && !deliverySnapshot) throw new TaskControlError("无法读取辅助仓待推送改动");
    if (!metadataOnlySha && deliverySnapshot?.added_agent_platform_paths.length) {
      throw new Error(
        "安全拒绝：待推送提交历史包含 Agent 平台本地目录 "
        + describeDirtyPaths(deliverySnapshot.added_agent_platform_paths));
    }
    // 交付目标是下单/部署事实，不是 Agent 可改的 remote.origin.url。
    // 无 scheme 的本地演示仓按服务进程 cwd 解析，避免切到临时 bare 仓
    // 后相对路径含义漂移。
    const configuredRemote = auxiliary?.url ?? task.summary.repo_url
      ?? this.effectiveDefaultRepo();
    if (!configuredRemote) throw new Error("任务没有权威代码仓地址，拒绝推送");
    validateRepositoryAddress(configuredRemote);
    // Windows 盘符路径(C:\…)长得像 "scheme:" 会撞上下面的协议白名单
    // 正则——先按本地路径放行(2026-08-25 开发者模式通了 symlink 后,
    // 本机 Windows 首次真跑宿主推送时在这里被误杀)。
    const windowsDrive = /^[a-z]:[\\/]/i.test(configuredRemote);
    if (!windowsDrive
        && /^[a-z][a-z\d+.-]*:/i.test(configuredRemote)
        && !/^(?:https?|file):\/\//i.test(configuredRemote)) {
      throw new Error("代码仓传输协议不受支持，宿主只允许 HTTPS 或本地仓");
    }
    const remoteUrl = /^(?:https?|file):\/\//i.test(configuredRemote)
      ? configuredRemote : resolve(configuredRemote);
    const credential = this.options.gitCredential?.(
      task.summary.luban_account);
    const sandbox = this.prepareHostGitSandbox(credential);
    let gitView: ReturnType<typeof createSafeGitView> | undefined;
    const ref = `refs/heads/${branch}`;
    try {
      gitView = createSafeGitView(cwd);
      const transportGit = (
        args: string[], extraEnv?: NodeJS.ProcessEnv,
      ) => runGitProcess([...sandbox.args, ...args], {
          timeoutMs: 30_000,
          env: { ...sandbox.env, ...extraEnv },
        });
      const worktreeGit = (args: string[]) => runGitProcess(
        [...sandbox.args, ...args], {
          cwd,
          timeoutMs: 30_000,
          env: gitView!.environment(sandbox.env),
        });
      const checked = await transportGit(["check-ref-format", "--branch", branch]);
      if (checked.status !== 0) {
        throw new Error(`分支名不合法，拒绝推送: ${branch}`);
      }
      // 只从工作区读取要交付的对象/HEAD；传输在新建 bare 仓中进行，
      // 因而工作区 hooks、origin、url.*、protocol.*、helper 全部不生效。
      const head = await worktreeGit(["rev-parse", "--verify", "HEAD"]);
      const sha = metadataOnlySha ?? String(head.stdout ?? "").trim();
      if (head.status !== 0 || !sha) {
        throw new Error(`读取待推送 HEAD 失败: ${String(head.stderr ?? "")}`);
      }
      if (expectedSha && sha !== expectedSha) {
        throw new Error(
          `传输准备后 HEAD 从 ${expectedSha.slice(0, 12)} 变为 ${sha.slice(0, 12)}，`
          + "本次未发送；请刷新待推送提交后继续，已有文件范围确认保留");
      }
      // 提交说明属于编码指导，传输层只核对授权目标与真实 SHA。
      // 平台远端自身拒绝时仍如实回报，不在这里另设格式否决权。
      // 组件知识检查只观察不裁决(mode=observe)：它自身的任何故障都不能
      // 变成推送失败——旁路一律 fail-open,原因进日志。
      if (!metadataOnlySha && !auxiliary) {
        try { await this.componentKnowledge(task)?.check({ target: sha, trigger: "mr" }); }
        catch (error) {
          this.options.log?.(`任务 ${task.summary.id} 组件知识检查未完成（不影响推送）：${String(error)}`);
        }
      }
      const objects = gitView.objectDirectory;
      const staging = join(sandbox.dir, "transport.git");
      const initialized = await transportGit(["init", "--quiet", "--bare", staging]);
      if (initialized.status !== 0) {
        throw new Error(`创建宿主传输仓失败: ${String(initialized.stderr ?? "")}`);
      }
      const objectEnv = { GIT_ALTERNATE_OBJECT_DIRECTORIES: objects };
      const objectCheck = await transportGit([
        `--git-dir=${staging}`, "cat-file", "-e", `${sha}^{commit}`,
      ], objectEnv);
      if (objectCheck.status !== 0) {
        throw new Error("待推送 HEAD 不是可读取的提交对象");
      }
      if (!auxiliary) {
        const manifest = await this.readPushFileList(task, branch, sha);
        try { this.presentPushFileList(task, manifest); }
        catch (error) { this.options.log?.(`任务 ${task.summary.id} 推送清单记录失败：${String(error)}`); }
      }
      if (this.shuttingDown || task.controlEpoch !== epoch || task.summary.status === "canceled"
          || (!metadataOnlySha && ticketCorrectionBlocks(task.summary.ticket_correction))) {
        throw new TaskControlError(task.summary.delivery?.waiting_on ?? "任务执行权已变化，未推送");
      }
      if (!auxiliary && !metadataOnlySha) this.syncWorkspaceReviewResolutions(task, true);
      // 已登记为新要求的责任人消息仍须经过当前提交的代码检视。
      if (!auxiliary && !metadataOnlySha && task.pendingOwnerMessages?.some(message => message.feedback) && this.hasDeliveryMr(task)
          && this.continuousReviewTask(task) && sha !== task.summary.delivery?.git_push?.sha) {
        const state = JSON.parse(readFileSync(join(cwd, ".mae-flow.json"), "utf8"));
        if (!["push", "external_verify"].includes(state.current) || state.step_heads?.push !== sha) {
          throw new TaskControlError("请先完成当前提交的代码检视，再推送到原 MR");
        }
      }
      const pushed = await runGitProcess([
        ...sandbox.args, `--git-dir=${staging}`, "push", "--no-verify",
        ...(metadataOnlySha ? [`--force-with-lease=${ref}:`] : []),
        "--porcelain", remoteUrl, `${sha}:${ref}`,
      ], {
        timeoutMs: GIT_TRANSFER_TIMEOUT_MS,
        env: { ...sandbox.env, ...objectEnv },
      });
      if (pushed.status !== 0) {
        if (!metadataOnlySha && rejectedByBranchAdvance(String(pushed.stdout ?? ""))) {
          throw new RemoteBranchAdvancedError("远端任务分支在同步后又有新提交，当前提交尚未推送；需要重新同步后再试");
        }
        const stderrText = pushed.timedOut
          ? `超过 ${GIT_TRANSFER_TIMEOUT_MS / 60_000} 分钟传输预算，已终止 git/ssh 进程组`
          : String(pushed.stderr || pushed.stdout || pushed.error);
        throw new Error(`宿主推送失败: ${stderrText}`);
      }
      const verified = await runGitProcess([
        ...sandbox.args, `--git-dir=${staging}`,
        "ls-remote", "--heads", remoteUrl, ref,
      ], {
        timeoutMs: 60_000,
        env: sandbox.env,
      });
      const remoteSha = String(verified.stdout ?? "").trim().split(/\s+/)[0];
      let included = verified.status === 0 && remoteSha === sha;
      if (!included && verified.status === 0 && /^[a-f0-9]{40,64}$/i.test(remoteSha)) {
        // 推送成功后别人又追加了提交，不应把真实成功误报为失败并重复推送。
        const fetched = await transportGit([`--git-dir=${staging}`, "fetch", "--no-tags", "--no-recurse-submodules",
          remoteUrl, `+${ref}:refs/heads/observed`], objectEnv);
        included = fetched.status === 0 && (await transportGit([`--git-dir=${staging}`,
          "merge-base", "--is-ancestor", sha, "refs/heads/observed"], objectEnv)).status === 0;
      }
      if (!included) {
        throw new Error(
          `远端 SHA 复核失败: 本地 ${sha.slice(0, 12)}，远端 `
          + `${remoteSha ? remoteSha.slice(0, 12) : "缺失"}`);
      }
      await publishGitAiNotes({ cwd, sha, remote: remoteUrl, staging,
        args: sandbox.args, env: { ...sandbox.env, ...objectEnv }, log: this.options.log });
      return { sha, ref, remote: "origin", url: cleanRemoteUrl(remoteUrl) };
    } finally {
      gitView?.cleanup();
      this.cleanupHostGitCredential(sandbox);
    }
  }

  private requirementAnalysisPrompt(task: TaskState, cwd: string, requirementPath?: string): string {
    return requirementAnalysisPrompt(task.summary, this.options.host, cwd, requirementPath);
  }

  private async cloneRepo(
    workspace: string,
    sandbox?: { helper?: string; args: string[]; env: NodeJS.ProcessEnv },
    identity?: { username: string; email?: string },
    repoUrl?: string,
    /** 下单时明确的代码基线。新克隆必须直接检出它，不能先落到远端
     * 默认分支再让后续流程纠正：仓内 Skill 会在内核 bootstrap 前
     * 物化，错一拍就会把“已选择”变成 digest 不符而静默跳过。 */
    baseline?: string,
    targetName?: string,
    /** 分析现场禁用 push，辅助仓另以只读卷挂载。 */
    readonly = false,
    shallow = false,
    isolated?: { signal?: AbortSignal },
  ): Promise<string> {
    // 任务级仓(正式下单)> 部署 --repo(仅单仓试跑);都没有就如实失败，
    // 不猜一个仓出来。任务仓记在 summary，重启续跑仍使用同一地址。
    const source = repoUrl ?? this.effectiveDefaultRepo();
    if (!source) {
      throw new Error(
        "这单没有代码仓：请在发起任务时填写「交付代码仓」");
    }
    const checkoutBaseline = baseline?.trim() || undefined;
    if (checkoutBaseline && (checkoutBaseline.length > 255
        || checkoutBaseline.startsWith("-")
        || /[\0\r\n\s\\]/.test(checkoutBaseline))) {
      throw new Error(`基线分支格式不合法，无法克隆：${checkoutBaseline}`);
    }
    // 裸仓 origin.git → 工作区目录名去掉 .git 后缀,免得像个裸仓。
    const target = join(
      workspace, targetName ?? (basename(source).replace(/\.git$/, "") || "repo"));
    // 普通仓有 .git 子目录;裸仓自己就是 git 目录(HEAD+objects)。
    // 只认 .git 会把裸仓误判成普通目录,把仓库内脏拷贝成"工作区"(实测)。
    const isGit = existsSync(join(source, ".git"))
      || (existsSync(join(source, "HEAD"))
          && existsSync(join(source, "objects")));
    // 凭据只对 http(s) 远端有意义;本地路径克隆(演示/试跑)不掺和。
    const useCredential = !!sandbox?.helper && /^https?:\/\//i.test(source);
    if (isGit || /^(?:https?|ssh|git|file):\/\//i.test(source)) {
      // 空 helper 在前=清空继承的 helper 列表(系统钥匙串之流):
      // 个人令牌只从我们的脚本来,也不许被别的 helper 顺手存走
      // (git 会对列表里所有 helper 广播 store——实测令牌进过
      // macOS 钥匙串,测试负例因此假绿)。没有个人凭据时不动列表,
      // 部署机自己的服务账号 helper 照常工作。
      //
      // 带个人令牌时还必须走 push/ls-remote 同一套加固沙箱。理由是
      // 我们的 helper 是"问什么都答"的——它不看 git 传进来的 host。
      // 部署机 ~/.gitconfig 或 /etc/gitconfig 里一条
      // `url.<别处>.insteadOf` 就能把这次 clone 改道到另一台主机,
      // 而 helper 会照样把用户的个人 CodeHub 令牌交出去。沙箱把
      // HOME/全局/系统配置全部换成空的,改道的配置来源就不存在了;
      // 顺带关掉 ext 传输、仓库 hooks 与交互式 askpass。
      const hardened = useCredential || isolated ? sandbox : undefined;
      // 异步 + 预算(2026-08-25 卡死事故的同病类):同步克隆私有网络大仓
      // 会把整个事件循环冻住几分钟——每发起一单,全站页面/SSE/审批
      // 全部无响应。runGitProcess 超时杀整个进程组,ssh/credential
      // 子进程不残留。
      const cloned = await runGitProcess(
        [
          ...(hardened?.args ?? []),
          // --no-local:本地路径 clone 默认 hardlink 复用 .git/objects,
          // 任务对象与源仓/兄弟任务共享 inode——任务 cwd 又整目录 RW
          // bind 进容器,任务侧 chmod/truncate 直接打在源仓对象上
          // (e2e-picky-20260830 实锤:任务对象 nlink=2452,容器内
          // mmap EACCES)。URL 仓不受此 flag 影响,统一加无副作用。
          "clone", "--quiet", "--no-local",
          ...(shallow ? ["--depth", "1"] : []),
          ...(checkoutBaseline ? ["--branch", checkoutBaseline] : []),
          "--", source, target,
        ],
        {
          timeoutMs: GIT_TRANSFER_TIMEOUT_MS,
          signal: isolated?.signal,
          // 子进程没有终端,git 想问密码只会把任务挂死——明令禁问,
          // 缺凭据就地失败,错误如实上浮(不卡死红线)。
          env: hardened
            ? { ...hardened.env, GIT_TERMINAL_PROMPT: "0" }
            : { ...process.env, GIT_TERMINAL_PROMPT: "0" },
        });
      if (cloned.status !== 0) {
        const detail = cloned.timedOut
          ? "克隆超过 30 分钟已终止"
          : String(cloned.stderr || cloned.error || "").trim().slice(0, 500);
        if (checkoutBaseline) {
          throw new Error(
            `仓库克隆失败：代码仓基线「${checkoutBaseline}」不存在或不可访问`
            + (detail ? `：${detail}` : ""));
        }
        throw new Error(`仓库克隆失败${detail ? `：${detail}` : ""}`);
      }
    } else {
      cpSync(source, target, {
        recursive: true,
        filter: (path) => !path.includes(".mae-flow-work")
          && !path.endsWith(".mae-flow.json"),
      });
    }
    // clone 一落地就登记，早于任何 Agent 会话和构建预热。中心服务随后
    // 往这些目录注入 Skill 时，普通 `git add .` 天然看不见它们。
    if (existsSync(join(target, ".git"))) {
      this.registerAgentPlatformLocalExcludes(target);
    }
    // 只读现场的推送硬禁用:pushurl 指向必然不存在的路径,git push
    // 走到传输层就死,与是否配了 helper 无关(本地路径克隆连凭据都
    // 不需要,所以只拦 helper 拦不住)。fetch/log/grep 一概不受影响。
    if (readonly && existsSync(join(target, ".git"))) {
      await runGitProcess(
        ["config", "remote.origin.pushurl", "/dev/null/mae-flow-readonly"],
        { cwd: target, timeoutMs: 30_000 });
    }
    // 每次克隆写入个人署名；复用旧克隆时也刷新，个人邮箱更新不必重新拉仓。
    if (existsSync(join(target, ".git"))) await applyGitCommitIdentity(target, identity);
    return target;
  }

  /** 自动修复停下(halted/exhausted)→ 小协作平台。这是修复环里唯一
   * 真正需要人的时刻,必须主动喊人,不能等人自己来看页面。
   * 幂等键带 loop 状态,与早先发过的"验证中"收口通知不同键——
   * 那条说的是"机器在干活",这条说的是"机器干不动了,该你了"。 */
  private notifyRepairStopped(task: TaskState): void {
    const { notifier } = this.options;
    const account = task.summary.luban_account;
    const loop = task.summary.delivery?.loop;
    if (!notifier || !account || !loop) return;
    const why = loop.state === "halted"
      ? (loop.diagnosis
          ? `修复会话判断需人工处理:${loop.diagnosis.slice(0, 200)}`
          : "修复会话未产生新提交,请人工查看流水线日志")
      : `${loop.max} 轮修复预算用完,流水线仍红` + (loop.diagnosis ? `；最近会话记录:${loop.diagnosis.slice(0, 200)}` : "");
    this.bypass(task, "修复停摆通知", notifier.notifyOutcome({
      taskId: task.summary.id,
      account,
      status: `repair_${loop.state}`,
      summary: `流水线自动修复已停,需要你介入——${why}`,
      link: personalTaskLink(
        this.notificationLinkBase(), account, task.summary.id),
    }));
  }

  /** 这一版意见首次有可核对的结果时提醒有处置权的人。 */
  private async notifyReviewResult(task: TaskState, item: Annotation, previous?: AnnotationResponse): Promise<void> {
    const notifier = this.options.notifier;
    const owner = task.summary.luban_account;
    const response = item.response;
    if (!notifier || !owner || item.status !== "sent" || !response || response.revision !== (item.rework ?? 0)
        || response.outcome === "needs_clarification"
        || (previous?.revision === response.revision && previous.outcome !== "needs_clarification")) return;
    const closure = annotationClosure(item, this.annotationClosureFacts(task), {
      username: owner, can_override: false, can_route_others: true,
    });
    if (!closure.can_resolve) return;
    const title = (task.summary.title ?? taskTitle(task.summary.requirement)).slice(0, 80);
    const note = item.note.replace(/\s+/g, " ").trim();
    const excerpt = note.length > 80 ? `${note.slice(0, 80)}…` : note;
    const result = response.outcome === "fixed" ? "修改结果" : "未修改说明";
    await notifier.notifyReviewReady({
      taskId: task.summary.id,
      senderAccount: owner,
      account: owner,
      summary: `「${title}」的检视意见“${excerpt}”已有${result}，请核对。`,
      link: `${personalTaskLink(this.notificationLinkBase(), owner, task.summary.id)}#thread=${encodeURIComponent(item.id)}`,
      revisionKey: `annotation-result:${item.id}:r${response.revision}`,
    });
  }

  /** 任务收口 → 小协作平台(说人话)。语义同待办通知:失败不改流程,
   * 同任务同状态幂等。没配通知器或没填账号静默跳过。 */
  private notifyOutcome(task: TaskState): void {
    const { notifier } = this.options;
    const account = task.summary.luban_account;
    if (!notifier || !account) return;
    const { status, delivery, detail, id } = task.summary;
    const text: Record<string, string> = {
      await_merge: `已提合入请求,流水线通过,等待合入`
        + (delivery?.mr_url ? `:${delivery.mr_url}` : ""),
      verifying: "代码已提交,流水线验证中",
      completed: "已完成"
        + (delivery?.skipped ? `(${delivery.skipped})` : ""),
      failed: `出错了:${detail || "原因见任务页"}`,
    };
    if (!text[status]) return;
    this.bypass(task, "收口通知", notifier.notifyOutcome({
      taskId: id,
      account,
      status,
      summary: text[status],
      link: personalTaskLink(this.notificationLinkBase(), account, id),
    }));
  }

  /** 压缩锚点:内核状态文件的 current/config 原文;没有内核现场
   * 就退到需求原话——锚永远来自权威,不由云端编造。 */
  private kernelAnchor(task: TaskState): string {
    try {
      const statePath = join(task.cwd ?? "", ".mae-flow.json");
      if (task.cwd && existsSync(statePath)) {
        const state = JSON.parse(readFileSync(statePath, "utf-8"));
        return `内核当前步骤: ${state.current}\n`
          + `已确认配置: ${JSON.stringify(state.config ?? {})}\n`
          + `需求: ${requirementContext(
            task.summary.requirement,
            task.summary.requirement_document,
            AGENT_REQUIREMENT_DOCUMENT,
          )}`;
      }
    } catch {
      // 读不到就用需求兜底,不为锚编内容。
    }
    return `需求: ${requirementContext(
      task.summary.requirement,
      task.summary.requirement_document,
      AGENT_REQUIREMENT_DOCUMENT,
    )}`;
  }

  /** 升级前 Cloud 自己曾把分析任务误催进 init。只修复同时满足三项的
   * 窄事故形态：分析单、候选仓出现未跟踪内核状态、当前又在问内核配置。
   * 正常的需求澄清卡和仓库自带的受控文件都不会被碰。 */
  private recoverMisroutedRequirementAnalysisWaiting(
    task: TaskState,
    waiting: WaitingRecord | undefined,
  ): boolean {
    if (!waiting || waiting.status !== "waiting"
        || task.summary.status !== "waiting_for_human"
        || !this.isRequirementAnalysis(task) || !task.cwd
        || this.isRequirementGraphReviewWaiting(task, waiting)) {
      return false;
    }
    const question = JSON.stringify(waiting.question ?? {});
    if (!/(?:配置确认|交付方式|基线分支|工号|单号)/.test(question)) {
      return false;
    }
    const polluted: string[] = [];
    for (const [index, repository] of
      (task.summary.repositories ?? []).entries()) {
      const repo = join(task.cwd,
        `${index + 1}-${basename(repository).replace(/\.git$/, "") || "repo"}`);
      for (const name of [
        ".mae-flow.json", ".mae-flow.json.exited", ".mae-flow-history.jsonl",
      ]) {
        const path = join(repo, name);
        if (!existsSync(path)) continue;
        const tracked = spawnSync("git", ["-C", repo, "ls-files", "--error-unmatch", name],
          { stdio: "ignore" }).status === 0;
        if (!tracked) polluted.push(path);
      }
    }
    if (!polluted.length) return false;
    const superseded = task.humanGate.supersede(waiting.waiting_id, {
      stateVersion: waiting.state_version,
      notes: "平台升级自动撤销：需求分析被错误引导进入了内核配置流程",
    });
    for (const path of polluted) rmSync(path, { force: true });
    task.pendingResume = {
      ...superseded,
      status: "resolved",
      decision: "这张内核配置问题由平台误触发，现已撤销；不要回答或继续内核流程。",
      notes: "请读取现有全局 Story（旧现场可读 CHAIN）与 requirement-graph.json，从当前需求分析现场继续，"
        + "完成后发起拆分方案确认卡。",
    };
    task.summary.waiting = undefined;
    task.summary.status = "queued";
    task.summary.detail = "已撤销误触发的内核配置问题，正从现有需求分析现场继续";
    task.resume = true;
    this.persist(task);
    this.options.log?.(
      `任务 ${task.summary.id} 已自愈分析流程串线，清理 ${polluted.length} 个未跟踪内核状态文件`);
    return true;
  }

  private hostWorkflowStep(task: TaskState): string | undefined {
    if (!task.cwd) return undefined;
    try { return JSON.parse(readFileSync(join(task.cwd, ".mae-flow.json"), "utf8"))?.current; }
    catch { return undefined; }
  }

  private atExternalVerificationWait(task: TaskState): boolean {
    return this.hostWorkflowStep(task) === "external_verify";
  }

  private atHostDeliveryWait(task: TaskState): boolean {
    return ["external_verify", "delivery_watch", "end"].includes(this.hostWorkflowStep(task) ?? "");
  }

  private markCompletedRequirementHandoff(task: TaskState, epoch: number): void {
    const saved = task.retainedSession;
    if (!saved || saved.epoch !== epoch || !this.current(task, epoch) || task.driver
        || !["running", "verifying"].includes(task.summary.status) || task.summary.waiting
        || task.pendingResume || task.pendingAssistantHandoff || task.pendingMainSteers?.length) return;
    saved.driver.markRequirementTurnCompleted?.();
  }

  /** 远端已确认本次提交且宿主接管，提前验证仍由原会话继续。 */
  private markPublishedRequirementHandoff(task: TaskState, epoch: number, sha?: string): void {
    const delivery = task.summary.delivery;
    const receipt = delivery?.git_push;
    if (!task.retainedSession || !validPushReceipt(receipt) || receipt.sha !== sha
        || delivery?.loop?.workspace_review_pending) return;
    try {
      if (!pendingReviewProcessing(this.annotations(task).list()).length) {
        this.markCompletedRequirementHandoff(task, epoch);
      }
    } catch (error) {
      this.options.log?.(`任务 ${task.summary.id} 未记录本次需求会话交接：${String(error)}`);
    }
  }

  /** 旁路的即发即忘统一走这里:**抛了就记账,绝不带走进程**。
   *
   * `void 某个异步旁路()` 是本仓的常用写法(通知、投影、流水线轮询、
   * 合入监控、容器清理),但 Node 从 15 起未处理的 rejection 默认终止
   * 进程——于是"PG 抖一下""docker 没了""平台 502"这类旁路故障,后果
   * 是整台服务连着所有在跑的任务一起没。红线写得很清楚:旁路一律
   * fail-open。这个壳子就是那条红线在代码里的落点,别再裸 void。 */
  private bypass(
    task: TaskState | undefined,
    what: string,
    work: Promise<unknown> | undefined,
  ): void {
    if (!work) return;
    void work.catch((error) => {
      const who = task ? `任务 ${task.summary.id} ` : "";
      this.options.log?.(
        `${who}旁路「${what}」出错(fail-open,流程照走): ${String(error)}`);
    });
  }

  /** outcome → 任务状态。等待人工不占并发额度之外的资源,会话原地挂起。
   * 自动续跑共享本次执行已经提醒过的事项。人工答复或重跑从新一轮开始。
   *
   * **一整条链都在 try 里**,这不是防御性编程的洁癖:decide 那头是
   * `void this.settle(...)`——人点了"通过",模型跑一轮,这条链上任何
   * 一处抛异常都是一个没人接的 Promise,Node 默认直接杀进程。私有网络反复
   * 报的"serve 莫名其妙挂了、一点错误输出都没有",症状(人工审批通过、
   * 模型跑完一轮后进程退出)与它严丝合缝。
   *
   * 进程级兜底(serve 的 guardProcess)拦得住"死",拦不住"哑":异常
   * 被吞了,任务会永远停在 running,人在页面上等一个不会来的结果。所以
   * 这里如实收口——任务 failed,原因写进 detail,通知照发。 */
  private async settle(
    task: TaskState,
    turn: Promise<Outcome>,
    epoch = task.controlEpoch,
    reminders = new Set<string>(),
  ): Promise<void> {
    const driver = task.driver;
    task.settlingDriver = driver;
    try {
      await this.settleTurn(task, turn, epoch, reminders);
    } catch (error) {
      if (!this.current(task, epoch)) return;
      const driver = task.driver;
      if (task.driver === driver) task.driver = undefined;
      driver?.dispose();
      const cleanupFailure = await this.stopTaskContainer(task, "收口异常后");
      if (!this.current(task, epoch)) return;
      task.summary.status = "failed";
      task.summary.detail = `本轮收口时出错: ${String(error)}`
        + (cleanupFailure ? `；${cleanupFailure}` : "");
      this.persist(task);
      this.notifyOutcome(task);
      this.options.log?.(
        `任务 ${task.summary.id} 收口时抛异常(任务如实 failed,服务继续): `
        + String(error));
    } finally {
      if (task.settlingDriver === driver) task.settlingDriver = undefined;
      if (task.retainedSession && (!this.current(task, task.retainedSession.epoch)
          || !["queued", "running", "waiting_for_human"].includes(task.summary.status))) {
        discardRetainedSession(task);
      }
    }
  }

  private retireCompletedAnalysisQuestion(task: TaskState, waiting?: WaitingRecord): boolean {
    const graph = task.summary.requirement_graph;
    if (waiting?.status !== "waiting" || !this.isRequirementAnalysis(task) || graph?.stage !== "confirmed"
        || !graph.repositories.every(repository => repository.task_id)) return false;
    task.humanGate.supersede(waiting.waiting_id, { stateVersion: waiting.state_version,
      notes: "需求分析已经确认，当前分析会话结束。" });
    task.summary.waiting = undefined;
    this.bypass(task, "结束已确认的需求分析", this.finishRequirementAnalysis(task));
    return true;
  }

  private async presentWaiting(task: TaskState, waiting: WaitingRecord, epoch: number): Promise<void> {
    task.summary.waiting = waiting;
    if (task.summary.status === "pausing") {
      await this.finishPause(task, "waiting_for_human");
      return;
    }
    if (this.retireCompletedAnalysisQuestion(task, waiting)) return;
    task.summary.status = "waiting_for_human";
    task.summary.detail = waitingTaskDetail(waiting);
    // 文件写完并真正举出最终方案卡，才锁定这轮给人看的版本。
    // 放在 persist 前，确保服务一旦重启仍记得检视对象是哪一份。
    if (this.isRequirementGraphReviewWaiting(task, waiting)) {
      this.sealRequirementGraphReview(task, waiting);
    } else {
      this.refreshRequirementGraph(task);
    }
    this.persist(task);
    if (waiting.question.purpose === "clarification") this.reconcileResolvedDecisionAnnotations(task);
    // 只有可代答的卡才会使用下单预选或已有授权。
    const reviewNode = await this.workspaceReviewNodeAnswer(task);
    if (!this.current(task, epoch) || task.summary.waiting?.waiting_id !== waiting.waiting_id
        || task.summary.waiting.state_version !== waiting.state_version) return;
    const auto = reviewNode ?? this.autoAnswerFor(task);
    if (auto) {
      this.options.log?.(
        `任务 ${task.summary.id} 人工节点自动交卷(${auto.why})`);
      // 自动交卷=马上就要接着跑,别做"停了再开"的无用功。
      const repairNodeWaitingId = reviewNode ? waiting.waiting_id : undefined;
      setImmediate(() => void this.autoDecide(task, auto, waiting, repairNodeWaitingId));
    } else {
      // 真·等人时会话与容器是一个连续执行现场。8g 是上限而非预占；
      // 为省空闲资源销毁容器会丢 HOME、/tmp，并让续跑撞上重建竞态。
      this.notifyWaiting(task);
    }
  }

  private async settleTurn(
    task: TaskState,
    turn: Promise<Outcome>,
    epoch = task.controlEpoch,
    reminders = new Set<string>(),
  ): Promise<void> {
    const outcome = await turn;
    if (!this.current(task, epoch)) return;
    this.checkTaskGitOwnership(task);
    switch (outcome.status) {
      case "waiting_for_human": {
        if (!outcome.waiting) throw new Error("人工决定缺少待办记录");
        await this.presentWaiting(task, outcome.waiting, epoch);
        break;
      }
      case "turn_finished": {
        reconcileQueuedInterventions(task, () => this.annotations(task), () => this.writeTaskState(task, true), true);
        if (await this.finishHostAction(task, epoch)) break;
        if (!this.current(task, epoch)) break;
        // TS 流程每阶段独立一轮 Turn：advance_stage 进入或回退到 open/story/build 后结束本轮，
        // 宿主在此自动拉起下一阶段为独立新 Turn（激活 iCode 原生 per-turn mutations / rollback / retry）。
        if (task.pendingStageTurn && task.driver && this.isTsTaskFlow(task)) {
          const nextStage = task.pendingStageTurn;
          task.pendingStageTurn = undefined;
          if (task.summary.status === "pausing") {
            await this.finishPause(task, "running");
            break;
          }
          const tsState = task.cwd ? readTsFlowState(task.cwd) : undefined;
          if (tsState && tsState.current === nextStage
              && (nextStage === "open" || nextStage === "story" || nextStage === "build")) {
            const lateSteers = task.driver.takeUndeliveredSteers();
            const stageTitle = TS_REQUIREMENT_STAGES[nextStage].title;
            task.summary.status = "running";
            task.summary.detail = `正在执行「${stageTitle}」阶段`;
            this.persist(task);
            this.options.log?.(`任务 ${task.summary.id} 阶段推进至 ${nextStage}（${stageTitle}），开启独立新轮次（Turn）`);
            const stagePrompt = [
              this.requirementStageGuidance(task, tsState),
              ...(lateSteers.length
                ? ["【责任人本轮补充要求】\n" + lateSteers.join("\n\n")]
                : []),
            ].join("\n\n");
            await this.settle(task, task.driver.continueWith(stagePrompt), epoch, reminders);
            break;
          }
        }
        // Pi 回合结束后不再消费插话队列。检查回执期间也可能收到补充，
        // 所以继续工作或结束任务前要再取一次，不能丢掉刚到的消息。
        const continueUndeliveredSteers = (): Promise<void> | undefined => {
          const driver = task.driver;
          const late = driver?.takeUndeliveredSteers() ?? [];
          if (!driver || (!late.length && !hasSendableIntervention(task))) return undefined;
          this.options.log?.(
            `任务 ${task.summary.id} 接续尚未送达的消息`);
          return this.settle(task, driver.continueWith(late.join("\n\n") || "请处理本次收到的补充消息。"), epoch, reminders);
        };
        const late = continueUndeliveredSteers();
        if (late) {
          await late;
          break;
        }
        // 插话也可能在 Agent 即将交付时送达。完成本轮工具后，再检查是否需要按新要求检视。
        if (task.driver) this.openOwnerMessageFeedback(task);
        const ownerMessages = [...(task.pendingOwnerMessages ?? [])];
        // 交接宿主前仍登记回执。代码到达交付点后，余下的意见留在看板。
        const readyForDelivery = this.atHostDeliveryWait(task);
        const reviewGap = await this.reviewProcessingGap(task);
        if (!this.current(task, epoch)) break;
        const lateReview = continueUndeliveredSteers();
        if (lateReview) {
          await lateReview;
          break;
        }
        if (!readyForDelivery && !this.isTsTaskFlow(task) && reviewGap.pending.length && task.driver
            && task.summary.delivery?.loop?.review_source !== "workspace") {
          const key = reviewProcessingKey(reviewGap.pending);
          const nudge = task.reviewProcessingNudge?.key === key
            ? task.reviewProcessingNudge : { key, count: 0 };
          if (nudge.count < 2) {
            task.reviewProcessingNudge = { key, count: nudge.count + 1 };
            task.summary.detail =
              `还有 ${reviewGap.pending.length} 条检视意见未处理完成,Agent 正在继续处理`;
            this.persist(task);
            this.options.log?.(`任务 ${task.summary.id} 回合收口时 ${
              reviewGap.pending.length} 条检视意见未处理完成,催原会话继续(第 ${
              nudge.count + 1} 次)`);
            await this.settle(task, task.driver.continueWith(
              this.reviewProcessingPrompt(task, reviewGap.pending, reviewGap.error)),
              epoch, reminders);
            break;
          }
          this.options.log?.(
            `任务 ${task.summary.id} 检视意见 ${key} 催办两次仍未处理完成,按原路收口`);
        }
        if (this.isRequirementAnalysis(task)) {
          // 仅在主会话正常结束且没有待处理工作时提交。草稿合法本身不能触发人工检视。
          if (task.summary.status === "pausing") {
            await this.finishPause(task, "running");
            break;
          }
          const submission = reviewGap.pending.length
            ? this.reviewProcessingPrompt(task, reviewGap.pending, reviewGap.error)
            : outcome.reason === "empty_turn" ? "本轮没有分析内容，请核对当前方案后再送审。"
            : openCompletedRequirementReview(task, () => this.requirementPlanForReview(task), CLOUD_REQUIREMENT_PLAN_REVIEW_STEP);
          if (typeof submission !== "string") {
            await this.presentWaiting(task, submission, epoch);
            break;
          }
          if (task.driver && !reminders.has("analysis:draft")) {
            reminders.add("analysis:draft");
            this.options.log?.(`任务 ${task.summary.id} 需求方案尚不能送审：${submission}`);
            await this.settle(task, task.driver.continueWith([
              submission, "请根据已有人工答复修正问题，完成后结束本轮。需要业务决定时使用澄清卡。",
              "requirement-graph.json 字段示例：",
              `{"repository_assessments":[${REQUIREMENT_ASSESSMENT_EXAMPLE}],`
                + `"repositories":[${REQUIREMENT_UNIT_EXAMPLE}],"dependencies":[]}`,
              "送审时平台会填入 Story 摘要和版本。",
            ].join("\n")), epoch, reminders);
            break;
          }
          task.lastReply = task.driver?.finalReply();
          const analysisDriver = task.driver;
          if (task.driver === analysisDriver) task.driver = undefined;
          analysisDriver?.dispose();
          const cleanupFailure = await this.stopTaskContainer(
            task, "需求分析提前结束后");
          if (!this.current(task, epoch)) break;
          task.summary.status = "failed";
          task.summary.detail = `需求方案未能送审：${submission}。已保留分析产物，可重跑继续`
            + (cleanupFailure ? `；${cleanupFailure}` : "");
          this.persist(task);
          this.notifyOutcome(task);
          break;
        }
        const workspaceLoop = task.summary.delivery?.loop;
        if (workspaceLoop?.review_source === "workspace") {
          const receipts = await this.consumeWorkspaceReviewReceipts(task);
          if (!this.current(task, epoch)) break;
          const lateReceipt = continueUndeliveredSteers();
          if (lateReceipt) {
            await lateReceipt;
            break;
          }
          if (!receipts.ok) {
            workspaceLoop.diagnosis = receipts.detail;
            this.options.log?.(`任务 ${task.summary.id} 检视意见仍待答复：${receipts.detail ?? "逐条答复未齐"}`);
          }
        }
        // 收口发言先落袋:修复会话"判断修不了"时这就是给人的诊断,
        // 下面 tryDeliver→pipelineVerdict 的 halted 分支要用。
        task.lastReply = task.driver?.finalReply();
        let feedbackResultFailure = this.recordActiveFeedbackResult(task);
        const evidenceIncomplete = feedbackResultFailure && ["evidence_missing", "evidence_invalid"].includes(
          classifyDeliveryFailure(feedbackResultFailure, "receipt").stall_class);
        const activeFeedback = evidenceIncomplete ? this.activeKernelFeedback(task) : undefined;
        const workspaceOnly = !!activeFeedback?.items.length && activeFeedback.items.every(item => item.source === "workspace");
        const mrOnly = !!activeFeedback?.items.length && activeFeedback.items.every(item => item.source === "mr_discussion");
        let repair = feedbackResultFailure && activeFeedback && !(readyForDelivery && workspaceOnly)
          && (workspaceLoop?.review_source !== "workspace" || this.activeFeedbackResult(task))
          ? { id: activeFeedback.batchId, reason: feedbackResultFailure, mr: mrOnly,
            instructions: () => this.activeFeedbackReceiptInstructions(task) }
          : undefined;
        if (!this.isTsTaskFlow(task) && (!feedbackResultFailure || mrOnly) && readyForDelivery && task.driver
            && workspaceLoop?.kind === "review" && workspaceLoop.review_source === "platform") {
          const draft = await this.stageReviewReplies(task, undefined, true).catch(error => {
            this.options.log?.(`任务 ${task.summary.id} 未能检查 MR 回复草稿：${String(error)}`);
            return undefined;
          });
          if (!this.current(task, epoch)) break;
          const lateDraftCheck = continueUndeliveredSteers();
          if (lateDraftCheck) { await lateDraftCheck; break; }
          if (draft?.ok && workspaceLoop.review_ids) repair = undefined;
          if (draft?.detail && draft.draftIds?.length) {
            const ids = draft.draftIds;
            const key = createHash("sha256").update(workspaceLoop.review_ids ?? ids.join(",")).digest("hex").slice(0, 24);
            repair = { id: activeFeedback?.batchId ?? `mr-replies:${key}`, reason: draft.detail, mr: true,
              instructions: () => this.mrReplyInstructions(task, ids) };
          }
        }
        if (repair && !this.isTsTaskFlow(task) && task.driver && this.claimFeedbackReceiptRepair(task, repair.id, repair.reason)) {
          const reason = repair.mr ? repair.reason : this.feedbackReceiptRepairPrompt(repair.reason);
          const prompt = [reason, repair.instructions(), "完成后结束本轮。"].join("\n\n");
          if (repair.mr) {
            task.mission = [task.mission, prompt].filter(Boolean).join("\n\n");
          }
          task.summary.status = "running";
          task.summary.detail = "正在自动补齐逐条反馈回执";
          this.persist(task);
          await this.settle(task, task.driver.continueWith(prompt), epoch, reminders);
          break;
        }
        if (readyForDelivery && feedbackResultFailure && (workspaceOnly || mrOnly
            || (this.isTsTaskFlow(task) && evidenceIncomplete))) {
          if (workspaceLoop) workspaceLoop.diagnosis = feedbackResultFailure;
          this.options.log?.(`任务 ${task.summary.id} 检视意见保持待处理：${feedbackResultFailure}`);
          feedbackResultFailure = undefined;
        }
        // 只根据当前步骤、已备好的配置确认单或实现进度给出不同提醒。
        // 刷新同一份记录也会更新内核版本，因此不按版本号重复提醒。
        // 未到宿主等待点时，即使 Agent 结束发言也不能认定交付完成。
        if (!feedbackResultFailure && task.driver && this.hasDeliveryMr(task) && this.atHostDeliveryWait(task)
            && this.continuousReviewTask(task) && markOwnerFeedbackForUnreviewedHead(task)) {
          this.writeTaskState(task, true);
          this.openOwnerMessageFeedback(task);
        }
        const beforeDelivery = !feedbackResultFailure && this.options.host
          ? inspectKernelPosition(task.cwd, this.options.host.kernelRoot) : undefined;
        const stalled = beforeDelivery?.kind === "active" ? beforeDelivery.current
          : beforeDelivery?.uninitialized ? "init(尚未初始化)" : undefined;
        const milestone = stalled === "build" ? this.taskProgress(task)?.milestone : undefined;
        const reminder = JSON.stringify(["kernel", stalled, Boolean(beforeDelivery?.configReviewPrepared),
          milestone?.task_id, milestone?.event]);
        if (stalled && task.driver && !reminders.has(reminder)) {
          reminders.add(reminder);
          const tsState = this.isTsTaskFlow(task) ? readTsFlowState(task.cwd) : undefined;
          const confirmationAnswers = tsState ? [] : stepChoiceEffects(
            this.options.host?.kernelRoot, stalled)
            .filter(effect => effect.closesFeedback)
            .flatMap(effect => effect.answers);
          const reviewCardInstruction = confirmationAnswers.length
            ? `这是必须由责任人决定的检视步骤。材料准备好后必须调用 AskUserQuestion；确认选项原样使用“${confirmationAnswers[0]}”，另一项明确写“仍需调整（按当前检视意见修改）”。不要用普通文本代替卡片。`
            : "";
          const buildInstruction = milestone
            ? `实现任务 ${milestone.task_id} ${ { started: "已开始", completed: "已完成", blocked: "已记录受阻" }[milestone.event]}，按现场进度继续。`
            : "";
          this.options.log?.(
            `任务 ${task.summary.id} 催办续跑(流程停在 ${stalled})`);
          await this.settle(task, task.driver.continueWith(
            `本轮工作尚未走完:当前步骤是 ${stalled},还没到宿主等待点。` +
            (tsState
              ? `按以下阶段指引继续。\n\n${this.requirementStageGuidance(task, tsState)}`
              : beforeDelivery?.uninitialized ? "按开工引导先执行 init。"
                : beforeDelivery?.configReviewPrepared
                  ? "配置确认单已准备好。如果仍需责任人确认，使用现有确认单提问。"
                  : "按本步已有指引继续，只有缺少当前指引时才查询 current。") +
            `继续到 external_verify 或 delivery_watch。已答复过的确认项不要重复提问。${buildInstruction}${reviewCardInstruction}`), epoch, reminders);
          break;
        }
        if (beforeDelivery
            && beforeDelivery.kind !== "terminal"
            && beforeDelivery.kind !== "delivery_watch"
            && beforeDelivery.kind !== "external_verify") {
          // 执行位置异常先停下；模型结束发言不能代替内核流程完成。
          task.lastReply = task.driver?.finalReply();
          const earlyDriver = task.driver;
          if (task.driver === earlyDriver) task.driver = undefined;
          earlyDriver?.dispose();
          const cleanupFailure = await this.stopTaskContainer(
            task, "Agent 提前结束后");
          if (!this.current(task, epoch)) break;
          task.summary.status = "failed";
          task.summary.detail = `Agent 提前结束，${beforeDelivery.reason}`
            + (cleanupFailure ? `；${cleanupFailure}` : "");
          this.persist(task);
          this.notifyOutcome(task);
          break;
        }
        const monitorWorkspace = readyForDelivery && this.hasDeliveryMr(task)
          && !!task.summary.delivery?.git_push && !!this.effectivePlatformUrl();
        if (monitorWorkspace && task.driver && !reminders.has("published-workspace")) {
          const paths = await this.prePushDirtyPaths(task);
          if (!this.current(task, epoch)) break;
          const lateWork = continueUndeliveredSteers();
          if (lateWork) { await lateWork; break; }
          if (paths.length) {
            reminders.add("published-workspace");
            await this.settle(task, task.driver.continueWith(
              `已推送版本的流水线只覆盖那次提交。当前工作区尚有 ${paths.slice(0, 5).join("、")}。请核对责任人的最新要求，继续未完成的修改、验证或交付。只提交确实要交付的文件；应保留在本地的文件请保留并说明。`),
            epoch, reminders);
            break;
          }
        }
        if (this.atExternalVerificationWait(task)) {
          task.summary.status = "verifying";
          task.summary.detail = "Agent 已结束，正在交接宿主验证";
          this.persist(task);
        }
        // 先借出工作区，不销毁已结束本轮的会话。交付若马上派发继续工作，
        // 复用上下文；正式等待流水线或结束任务时由 settle finally 释放。
        if (task.driver?.isIdle) retainIdleSession(task);
        else task.driver?.dispose();
        // 已有 MR 的编码环境交给合入监控，在确认无人使用且代码都已发布后释放。
        task.driver = undefined;
        if (!monitorWorkspace) {
          const completedContainer = task.container;
          await completedContainer?.stop();
          if (task.container === completedContainer) task.container = undefined;
        }
        if (!this.current(task, epoch)) break;
        // 专项使命到这儿才算消费掉:会话真做完了。早清会让"修一半
        // 被重启"的重建会话拿不到使命。
        task.mission = undefined;
        // 回执材料 Agent 已经留在工作区文件里,只是内核这一下没答。这不是
        // Agent 的错也不是人的事:挂起带预算自愈,runDeliveryRecovery 会先
        // 补登记回执再交付(登记按结果摘要幂等)。原来一律 halted+stalled
        // 叫人,一次内核抖动就把整轮修复成果晾在那。
        if (feedbackResultFailure
            && classifyDeliveryFailure(feedbackResultFailure, "receipt")
              .disposition === "retry") {
          this.holdWithRecovery(task, feedbackResultFailure, epoch);
          break;
        }
        const conflict = ownerDecisionConflict(feedbackResultFailure);
        if (conflict) {
          this.markVerificationStalled(task, conflict, "safety");
          break;
        }
        if (feedbackResultFailure) {
          const loop = task.summary.delivery?.loop;
          if (loop) {
            loop.state = "halted";
            loop.diagnosis = feedbackResultFailure;
          }
          task.summary.status = "verifying";
          task.summary.detail = `${feedbackResultFailure}。代码现场已保留，等待明确处理。`;
          task.summary.delivery = {
            ...task.summary.delivery,
            stalled: task.summary.detail,
            waiting_on: feedbackResultFailure,
          };
          this.persist(task);
          this.notifyRepairStopped(task);
          break;
        }
        // 只有已核对回执并交给宿主验证的编码工作，才可在以后整理为历史。
        finishOwnerMessages(task, ownerMessages);
        if (task.pendingOwnerMessages?.length) {
          if (task.retainedSession) task.retainedSession.message = ownerMessagesForRecovery(task).join("\n\n");
          else task.pendingMainSteers = [...new Set([...(task.pendingMainSteers ?? []), ...ownerMessagesForRecovery(task)])];
          this.queueMainSession(task, "继续处理新收到的责任人消息");
          break;
        }
        if (ownerMessages.some(message => message.feedback) && await this.resumePublishedAfterOwnerReply(task, epoch)) break;
        if (beforeDelivery && !reviewGap.pending.length) {
          this.markCompletedRequirementHandoff(task, epoch);
        }
        // 终态在交付判定之后才定:先标 completed 再改,轮询会撞见
        // 中间态(实测竞态)。交付把状态升为 verifying/await_merge,
        // 没交付动作时才落 completed。
        const deliveryResult = await this.tryDeliver(task, epoch);
        if (deliveryResult === "review_reply_blocked") break;
        if (!this.current(task, epoch)) break;
        const afterDelivery = this.deliveryReadyAttestation(task);
        if (afterDelivery && !afterDelivery.complete
            && ["running", "completed", "await_merge"].includes(
              task.summary.status)) {
          // tryDeliver 是 I/O 编排，不拥有终态解释权。无论它从哪个旁路
          // 返回，只要内核还没 delivery_watch + PASS，就只能继续验证/显式失败。
          if (task.summary.status !== "completed" && this.waitForPublishedPipeline(task, afterDelivery)) {
            this.bypass(task, "流水线轮询", this.pollPipeline(task, epoch, { immediately: true }));
          } else if (afterDelivery.kind === "external_verify"
              || (afterDelivery.terminal && afterDelivery.external_required)) {
            // 这里是"交付这一轮没能把义务核销掉"的总收口——推送失败、
            // MR 建不起来、内核登记没成,最后都落到这一句。挂起必须带
            // 自愈预算:原来它只写个状态就散场,于是任务既没人再推它、
            // 重启也不管它、连重跑都被拒(实测的那潭死水)。
            this.holdWithRecovery(task, afterDelivery.reason, epoch);
          } else {
            task.summary.status = "failed";
            task.summary.detail = `不能完成任务：${afterDelivery.reason}`;
          }
        } else if (task.summary.status === "running") {
          task.summary.status = "completed";
        }
        this.persist(task);
        this.notifyOutcome(task);
        break;
      }
      case "session_ended":
        if (task.summary.status === "pausing") {
          await this.finishPause(task, "running");
          break;
        }
        const endedDriver = task.driver;
        if (task.driver === endedDriver) task.driver = undefined;
        endedDriver?.dispose();
        const cleanupFailure = await this.stopTaskContainer(task, "会话异常结束后");
        if (!this.current(task, epoch)) break;
        task.summary.status = "failed";
        task.summary.detail = (outcome.detail ?? outcome.reason)
          + (cleanupFailure ? `；${cleanupFailure}` : "");
        this.persist(task);
        this.notifyOutcome(task);
        break;
    }
  }
}

// 错误类型搬到 errors.ts(纯规则模块也要抛它们);这里原样再导出,调用方不动。
export { NotFoundError, TaskControlError } from "./errors.ts";

export type { SteerKnowledgeReference } from "./unifiedIntervention.ts";
