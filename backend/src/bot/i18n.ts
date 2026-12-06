import { Language, RegistrationStep } from '@prisma/client';

export interface BotMessages {
  languageName: string;
  religionMuslim: string;
  religionChristian: string;
  genderMale: string;
  genderFemale: string;
  askDisplayName: string;
  invalidDisplayName: string;
  askReligion: string;
  askGender: string;
  askDateOfBirth: string;
  invalidDateFormat: string;
  futureDateError: string;
  underAgeError: string;
  resumingRegistration: (stepLabel: string) => string;
  registrationComplete: (displayName: string) => string;
  welcomeBack: (displayName: string) => string;
  helpText: string;
  unexpectedMessageWhileRegistering: (step: RegistrationStep) => string;
  unexpectedMessageWhenRegistered: string;
  useStartFirst: string;
  genericError: string;
  stepLabels: Record<RegistrationStep, string>;
  askPartnerUsername: string;
  partnerNotFound: string;
  partnerSameUser: string;
  partnerSameGender: string;
  partnerUnderAgeOrInactive: string;
  partnerBlocked: string;
  askQuestionQuantity: string;
  quantityConfigUnavailable: string;
  askCustomOrConfirm: (count: number, customCount: number) => string;
  askCustomQuestionText: (slotNumber: number) => string;
  askCustomQuestionOptions: string;
  invalidCustomQuestionOptions: string;
  askTemplateName: string;
  invalidTemplateName: string;
  assessmentCreatedSummary: (
    assessmentId: string,
    questionCount: number,
    customCount: number,
  ) => string;
  assessmentCreationCancelled: string;
  noSavedTemplates: string;
  savedTemplatesHeader: string;
  templateDeleted: string;
  templateNotFoundOrForbidden: string;
  btnAddCustomQuestion: string;
  btnSaveTemplateAndCreate: string;
  btnCreateAssessment: string;
  btnCancel: string;
  btnUseTemplate: string;
  btnDeleteTemplate: string;
  askCustomQuestionTranslation: (slotNumber: number, targetLanguageName: string) => string;
  askCustomOptionTranslations: (optionCount: number, targetLanguageName: string) => string;
  invalidCustomOptionTranslationCount: (expectedCount: number) => string;
  missingCustomQuestionTranslation: (slotNumber: number, languageName: string) => string;
  missingCustomOptionTranslation: (
    slotNumber: number,
    optionOrder: number,
    languageName: string,
  ) => string;
  btnSendUsernameInvitation: string;
  btnCreateShareableLink: string;
  btnAcceptInvitation: string;
  btnDeclineInvitation: string;
  btnRevokeInvitation: string;
  btnSkipMessage: string;
  askInvitationPersonalMessage: (maxLength: number) => string;
  invitationMessageTooLong: (maxLength: number) => string;
  invitationSettingMissing: string;
  invitationCreatedWithLink: (linkOrToken: string, expiresAtIso: string) => string;
  invitationSentToUsername: (username: string, expiresAtIso: string) => string;
  invitationPreviewCard: (preview: {
    creatorDisplayName: string;
    creatorGender: string;
    creatorReligion: string;
    totalQuestionCount: number;
    estimatedCompletionMinutes: number;
    personalMessage: string | null;
    expiresAtIso: string;
  }) => string;
  invitationRecipientAlert: (creatorDisplayName: string) => string;
  invitationAcceptedCreator: (partnerDisplayName: string) => string;
  invitationAcceptedCreatorReceiverOnly: (partnerDisplayName: string) => string;
  invitationAcceptedRecipient: (creatorDisplayName: string) => string;
  invitationDeclinedCreator: string;
  invitationDeclinedRecipient: string;
  invitationRevokedCreator: string;
  invitationRevokedRecipient: string;
  invitationExpiredCreator: string;
  invitationExpiredRecipient: string;
  invitationInvalidOrUsed: string;
  invitationWrongRecipient: string;
  invitationSelfAcceptError: string;
  invitationAccountChangedInvalid: string;
  invitationRegisterFirst: string;
  noPendingInvitationsOrDrafts: string;
  pendingInvitationsHeader: string;
  draftAssessmentsReadyHeader: string;
  btnStartAnswering: string;
  btnConfirmSubmission: string;
  btnSubmissionStatus: string;
  btnViewResults: string;
  btnRevealMyAnswers: string;
  btnKeepAnswersPrivate: string;
  btnViewPartnerAnswers: string;
  btnRequestAnonymousReport: string;
  btnDeleteAssessmentCopy: string;
  noAssessmentsFound: string;
  yourAssessmentsHeader: string;
  answeringQuestionPrompt: (
    index: number,
    total: number,
    text: string,
    helpText: string | null,
  ) => string;
  answeringConfirmPrompt: (count: number) => string;
  answeringAlreadySubmitted: string;
  answeringCompletedWaitingPartner: (
    answeredCount: number,
    totalQuestions: number,
  ) => string;
  assessmentCompletedNotification: string;
  submissionStatusSummary: (params: {
    assessmentStatus: string;
    participantStatus: string;
    answeredCount: number;
    totalQuestions: number;
  }) => string;
  resultsSummaryMessage: (params: {
    assessmentType?: string;
    callerIndividualScore: string | null;
    partnerIndividualScore: string | null;
    pairwiseCompatibilityScore: string | null;
    averageIndividualScore: string;
    myAnswersShared: boolean;
    partnerAnswersShared: boolean;
    disclaimer: string;
  }) => string;
  visibilityUpdatedShared: string;
  visibilityUpdatedHidden: string;
  partnerAnswersHiddenNotice: string;
  partnerAnswersNotCompletedNotice: string;
  partnerAnswersHeader: (partnerName: string) => string;
  anonymousReportRequestedNotice: (
    channelTitle: string,
    pairwiseScore: string,
    averageScore: string,
  ) => string;
  assessmentCopyDeletedNotice: string;
  assessmentActiveCannotDeleteNotice: string;
  telegramAuthCodeIssued: (code: string, expiresInSeconds: number) => string;
  myPlanSummary: (params: {
    welcomeRemaining: number;
    monthlyRemaining: number;
    monthlyPeriodEnd: string | null;
    paidPackagesRemaining: number;
    adminAdjustmentRemaining: number;
    totalRemaining: number;
    activePackages: Array<{
      name: string;
      remainingAmount: number;
      expiresAt: string | null;
    }>;
  }) => string;
  noPackagesAvailable: string;
  packagesCatalogHeader: string;
  purchaseCreatedInstructions: (params: {
    purchaseReference: string;
    packageName: string;
    amountEtb: string;
    noRefundPolicy: string;
    paymentMethods: Array<{
      name: string;
      methodType: string;
      accountName: string;
      accountNumber: string;
      instructions: string | null;
    }>;
  }) => string;
  noPendingPurchasesForPayment: string;
  choosePurchaseForPayment: string;
  choosePaymentMethodForSubmission: (
    purchaseReference: string,
    amountEtb: string,
  ) => string;
  noPaymentMethodsAvailable: string;
  askPaymentTransactionId: (purchaseReference: string, methodName: string) => string;
  askPaymentAmountEtb: (expectedAmountEtb: string) => string;
  invalidPaymentAmountEtb: string;
  askPaymentProofReceipt: string;
  invalidPaymentProofReceipt: string;
  paymentSubmissionCreatedNotice: (
    purchaseReference: string,
    transactionId: string,
    amountPaidEtb: string,
  ) => string;
  paymentDuplicateFlaggedNotice: string;
  userHistorySummary: (params: {
    totalRemaining: number;
    transactions: Array<{
      type: string;
      delta: number;
      reason: string | null;
      date: string;
    }>;
    purchases: Array<{
      reference: string;
      packageName: string;
      amountEtb: string;
      status: string;
    }>;
    submissions: Array<{
      reference: string;
      transactionId: string;
      status: string;
      rejectionReason: string | null;
    }>;
  }) => string;
  reportChooseCategory: string;
  reportAskTargetOrSkip: string;
  reportAskExplanation: string;
  reportSubmittedNotice: (reportId: string, category: string) => string;
  contactAdminPrompt: string;
  contactAdminSubmittedNotice: (reportId: string) => string;
  askBlockTargetUsername: string;
  userBlockedNotice: (displayName: string, cancelledAssessments: number) => string;
  askUnblockTargetUsername: string;
  userUnblockedNotice: (displayName: string) => string;
  noBlockedUsersNotice: string;
  blockedUsersHeader: string;
  accountInactiveNotice: string;
  assessmentCreatedPendingModeration: (
    assessmentId: string,
    totalCount: number,
    customCount: number,
  ) => string;
  templateMissingTranslationNotice: (targetLangName: string) => string;
  btnCancelAssessment: string;
  assessmentCancelledSelfNotice: string;
  assessmentCancelledByPartner: (partnerName: string) => string;
  chooseAnonymousChannelPrompt: string;
  noAnonymousChannelsNotice: string;
  profileSummary: (params: {
    displayName: string;
    languageName: string;
    religion: string;
    gender: string;
  }) => string;
  btnEditDisplayName: string;
  btnChangeLanguage: string;
  btnRequestReligionChange: string;
  btnRequestGenderChange: string;
  btnRequestDobChange: string;
  askNewDisplayName: string;
  invalidDisplayNamePrompt: string;
  displayNameUpdatedNotice: (displayName: string) => string;
  chooseLanguagePrompt: string;
  languageUpdatedNotice: (languageName: string) => string;
  askNewReligion: string;
  askNewGender: string;
  askNewBirthDate: string;
  changeRequestSubmittedNotice: (requestId: string, requestType: string) => string;
  btnPreviewInvitation: string;
  btnSkip: string;
  btnSkipAndSubmit: string;
  btnBuyPackage: (packageName: string, priceEtb: string) => string;
  btnUnblockUser: (displayName: string) => string;
  reportCategoryLabel: (category: string) => string;
  notifPackageExpiredTitle: string;
  notifPackageExpiredBody: (packageName: string) => string;
  notifMonthlyRenewalTitle: string;
  notifMonthlyRenewalBody: (count: number, periodEndDate: string) => string;
  notifAllowanceUsedTitle: string;
  notifAllowanceUsedBody: (allowanceType: string, remaining: number) => string;
  notifLowBalanceTitle: string;
  notifLowBalanceBody: (remaining: number) => string;
  notifPaymentApprovedTitle: string;
  notifPaymentApprovedBody: (
    packageName: string,
    credits: number,
    expiryDate: string | null,
  ) => string;
  notifPaymentRejectedTitle: string;
  notifPaymentRejectedBody: (purchaseRef: string, reason: string) => string;
  notifModerationAccountTitle: (status: string) => string;
  notifModerationAccountBody: (status: string, reason?: string) => string;
  notifCustomQuestionModTitle: (decision: string) => string;
  notifCustomQuestionModBody: (decision: string, reason?: string) => string;
  notifReportUpdatedTitle: (status: string) => string;
  notifReportUpdatedBody: (status: string, reason?: string) => string;
  notifInvitationExpiryReminder: (hoursLeft: number) => string;
  notifAssessmentTimeoutCreator: string;
  notifAssessmentTimeoutPartner: string;
  receiverOnlyAssessmentNotice: string;
  assessmentTypeLabel: (assessmentType: string) => string;
  btnTypePartners: string;
  btnTypeGirlfriendBoyfriend: string;
  btnTypeGettingToKnow: string;
  btnAddAssessmentNotes: string;
  askAssessmentNotesPrompt: string;
  assessmentNotesSavedNotice: string;
  btnEditAiProfile: string;
  askAiPersonalSummary: string;
  askAiPersonalityTraits: string;
  askAiValuesAndPriorities: string;
  askAiRelationshipExpectations: string;
  aiProfileInputTooShort: string;
  aiProfileSavedNotice: string;
  aiProfileStatusLine: (isCompleted: boolean) => string;
  creatorProfileIncompleteNotice: string;
  partnerProfileIncompleteNotice: string;
  btnModePregenerated: string;
  btnModePersonalizedAi: string;
  btnSelectCategories: string;
  btnCategoriesDone: string;
  askSelectCategories: (selectedCount: number) => string;
  noActiveCategoriesNotice: string;
  generationModeSelectedNotice: (mode: string) => string;
  personalizedModerationBlockedNotice: string;
  personalizedAiUnavailableNotice: string;
  languageTemporarilyUnavailable: (languageLabel: string) => string;
  multiSelectPromptHint: string;
  multiSelectSelectAtLeastOne: string;
  btnDoneSelectingOptions: string;
  btnRegenerateQuestions: string;
  questionsRegeneratedSummary: (
    questionCount: number,
    previewLines: string[],
  ) => string;
  btnPlaySoloGames: string;
  soloMenuTitle: string;
  btnSoloQuickFire: string;
  btnSoloWouldYouRather: string;
  btnSoloDailyQuestion: string;
  btnSoloHistory: string;
  btnSoloPlayTogetherSoon: string;
  soloPlayTogetherComingSoon: string;
  soloGameLabelQuickFire: string;
  soloGameLabelWouldYouRather: string;
  soloGameLabelDailyQuestion: string;
  soloNoQuestionsInLanguage: (gameLabel: string, languageLabel: string) => string;
  soloQuickFireResumedNotice: string;
  soloQuickFireStartedNotice: (totalQuestions: number, timerSeconds: number) => string;
  soloQuickFirePrompt: (
    index: number,
    total: number,
    questionText: string,
    remainingSeconds: number,
  ) => string;
  soloQuickFireTimedOutNotice: string;
  soloQuickFireSavedNotice: string;
  soloQuickFireAlreadyProcessedNotice: string;
  soloQuickFirePlayfulNotes: string[];
  soloQuickFireSummary: (
    summary: {
      totalQuestions: number;
      answeredCount: number;
      skippedCount: number;
      timedOutCount: number;
    },
    playfulNote: string,
  ) => string;
  soloWouldYouRatherPrompt: (roundNumber: number, questionText: string) => string;
  soloWouldYouRatherReactions: string[];
  soloWouldYouRatherChosen: (choiceLabel: string, reaction: string) => string;
  soloWouldYouRatherExhausted: (answeredCount: number) => string;
  btnSoloPlayAgain: string;
  btnSoloViewAnswers: string;
  btnSoloBackToMenu: string;
  btnSoloSkip: string;
  btnSoloNextQuestion: string;
  soloDailyQuestionPrompt: (dateKey: string, questionText: string) => string;
  soloDailyQuestionAlreadyAnswered: (
    dateKey: string,
    questionText: string,
    savedAnswer: string,
  ) => string;
  btnSoloAnswerDailyQuestion: string;
  soloDailyAnswerAskText: (questionText: string) => string;
  soloDailyAnswerSaved: (dateKey: string, textAnswer: string) => string;
  soloDailyAnswerMismatch: string;
  soloTextAnswerRequired: string;
  soloHistoryHeader: string;
  soloHistoryEmpty: string;
  btnSoloViewDailyHistory: string;
  soloDailyHistoryHeader: string;
  soloDailyHistoryEmpty: string;
  soloSessionDetailHeader: (
    gameLabel: string,
    statusLabel: string,
    dateText: string,
  ) => string;
  btnSoloDeleteSession: string;
  soloSessionDeletedNotice: string;
  soloSessionStatusCompleted: string;
  soloSessionStatusInProgress: string;
  soloSessionStatusAbandoned: string;
  soloAnswerStatusAnswered: string;
  soloAnswerStatusSkipped: string;
  soloAnswerStatusTimedOut: string;
}

export const LANGUAGE_SELECTION_PROMPT = [
  'Welcome to Pairly! Please choose your preferred language:',
  'Baga gara Pairly nagaan dhuftan! Maaloo afaan filattan filadhaa:',
  'ወደ Pairly እንኳን በደህና መጡ! እባክዎ የሚመርጡትን ቋንቋ ይምረጡ፦',
].join('\n\n');

export const LANGUAGE_BUTTON_LABELS: Record<Language, string> = {
  [Language.ENGLISH]: 'English',
  [Language.AFAN_OROMO]: 'Afan Oromo',
  [Language.AMHARIC]: 'አማርኛ (Amharic)',
};

const translations: Record<Language, BotMessages> = {
  [Language.ENGLISH]: {
    languageName: 'English',
    religionMuslim: 'Muslim',
    religionChristian: 'Christian',
    genderMale: 'Male',
    genderFemale: 'Female',
    askDisplayName:
      'Please enter your display name (2 to 100 characters).',
    invalidDisplayName:
      'Please enter a valid display name between 2 and 100 characters (commands cannot be used as a name).',
    askReligion: 'Please select your religion:',
    askGender: 'Please select your gender:',
    askDateOfBirth:
      'Please enter your date of birth in YYYY-MM-DD format (for example: 1998-05-20).\n\nYou must be at least 18 years old. Your date of birth is kept private.',
    invalidDateFormat:
      'That does not look like a valid calendar date. Please enter your date of birth in YYYY-MM-DD format (for example: 1998-05-20).',
    futureDateError:
      'Date of birth cannot be in the future. Please enter a valid date in YYYY-MM-DD format.',
    underAgeError:
      'You must be at least 18 years old to register on Pairly. Please enter a valid date of birth in YYYY-MM-DD format.',
    resumingRegistration: (stepLabel: string) =>
      `Welcome back! You have an incomplete registration. Let's continue from: ${stepLabel}.`,
    registrationComplete: (displayName: string) =>
      [
        `Registration complete! Welcome to Pairly, ${displayName}.`,
        '',
        'Main Menu:',
        'Tap the Telegram Menu button at the bottom-left to browse all Pairly commands, or jump right in:',
        '• /new_assessment — Create a new compatibility assessment',
        '• /invitations — Send, view, or manage invitations',
        '• /assessments — Answer assessments and view results',
        '• /profile — View or update your profile and AI summary',
        '• /language — Change your preferred bot language',
        '• /plans — Browse available assessment packages',
        '• /help — Open full help',
      ].join('\n'),
    welcomeBack: (displayName: string) =>
      [
        `Welcome back, ${displayName}! You are already registered on Pairly.`,
        '',
        'Main Menu:',
        'Tap the Telegram Menu button at the bottom-left to browse all Pairly commands, or jump right in:',
        '• /new_assessment — Create a new compatibility assessment',
        '• /invitations — Send, view, or manage invitations',
        '• /assessments — Answer assessments and view results',
        '• /profile — View or update your profile and AI summary',
        '• /language — Change your preferred bot language',
        '• /plans — Browse available assessment packages',
        '• /help — Open full help',
      ].join('\n'),
    helpText: [
      'Pairly Bot Help',
      '',
      'Tip: Tap the Telegram Menu button at the bottom-left anytime to open the full command menu.',
      '',
      'Currently available commands:',
      '/start — Register your profile, resume incomplete registration, or open the main menu',
      '/new_assessment — Create a new compatibility assessment draft',
      '/invitations — Send, view, or revoke your assessment invitations',
      '/assessments — Answer active assessments, view results, or manage your assessment copies',
      '/profile — View or edit your display name, AI profile, and protected change requests',
      '/language — Change your preferred bot language',
      '/myplan — View your separate assessment allowance balances and active packages',
      '/plans — Browse available assessment packages in ETB',
      '/buy — Start a package purchase',
      '/payment — Submit payment transaction ID and proof for a pending purchase',
      '/history — View your allowance, purchase, and payment history',
      '/report — Report abuse, suspicious accounts, or custom questions',
      '/contactadmin — Send a message or support request to administrators',
      '/block — Block another user from interacting with you in Pairly',
      '/unblock — Unblock a previously blocked user',
      '/blocked — View users you have blocked',
      '/auth — Generate a single-use authentication code for API access',
      '/templates — View, reuse, or delete your saved custom-question templates',
      '/cancel — Cancel the current flow',
      '/help — Show this help message',
      '',
      'Profile notes:',
      '• You must be at least 18 years old to register.',
      '• Your date of birth is kept private.',
      '• Changes to religion, gender, or date of birth after registration require administrator verification.',
    ].join('\n'),
    unexpectedMessageWhileRegistering: (step: RegistrationStep) => {
      if (step === RegistrationStep.LANGUAGE) {
        return 'Please select your preferred language using the buttons above.';
      }
      if (step === RegistrationStep.RELIGION) {
        return 'Please select your religion using the buttons above.';
      }
      if (step === RegistrationStep.GENDER) {
        return 'Please select your gender using the buttons above.';
      }
      if (step === RegistrationStep.DISPLAY_NAME) {
        return 'Please send your display name as a text message (2 to 100 characters).';
      }
      return 'Please enter your date of birth in YYYY-MM-DD format (for example: 1998-05-20).';
    },
    unexpectedMessageWhenRegistered:
      'Send /new_assessment to start creating an assessment, /templates to manage templates, or /help for available commands.',
    useStartFirst: 'Please send /start to begin using Pairly.',
    genericError: 'Something went wrong while processing your request. Please try again.',
    stepLabels: {
      [RegistrationStep.LANGUAGE]: 'Preferred language',
      [RegistrationStep.DISPLAY_NAME]: 'Display name',
      [RegistrationStep.RELIGION]: 'Religion',
      [RegistrationStep.GENDER]: 'Gender',
      [RegistrationStep.DATE_OF_BIRTH]: 'Date of birth',
    },
    askPartnerUsername:
      'Please enter your intended partner’s Telegram username (for example: @username).',
    partnerNotFound:
      'No registered Pairly user was found with that Telegram username. Please check the username and try again.',
    partnerSameUser:
      'You cannot create an assessment with yourself. Please enter another registered user’s Telegram username.',
    partnerSameGender:
      'Only male-female pairings are permitted. Please enter an eligible partner’s Telegram username.',
    partnerUnderAgeOrInactive:
      'The selected partner account is not eligible (must be active and at least 18 years old).',
    partnerBlocked:
      'You cannot create an assessment with this user due to an active block.',
    askQuestionQuantity: 'Please choose how many standard questions to include:',
    quantityConfigUnavailable:
      'Question quantities are not currently configured by administrators. Please try again later.',
    askCustomOrConfirm: (count: number, customCount: number) =>
      `Selected standard questions: ${count}\nCustom questions added: ${customCount}/3\n\nChoose an action below:`,
    askCustomQuestionText: (slotNumber: number) =>
      `Enter the text for custom question #${slotNumber}:`,
    askCustomQuestionOptions:
      'Enter at least 2 answer options separated by new lines or commas (e.g. Yes, No, Maybe):',
    invalidCustomQuestionOptions:
      'Please provide between 2 and 10 non-empty answer options separated by new lines or commas.',
    askTemplateName:
      'Enter a name for your reusable custom-question template (2 to 100 characters):',
    invalidTemplateName:
      'Please enter a valid template name between 2 and 100 characters.',
    assessmentCreatedSummary: (
      assessmentId: string,
      questionCount: number,
      customCount: number,
    ) =>
      `Assessment draft created!\nReference: ${assessmentId}\nStandard questions: ${questionCount}\nCustom questions: ${customCount}\nStatus: DRAFT`,
    assessmentCreationCancelled: 'Assessment creation cancelled.',
    noSavedTemplates: 'You do not have any saved templates yet.',
    savedTemplatesHeader: 'Your saved templates:',
    templateDeleted: 'Template deleted. Existing assessments created from it remain intact.',
    templateNotFoundOrForbidden: 'Template not found or you do not have access to it.',
    btnAddCustomQuestion: 'Add custom question',
    btnSaveTemplateAndCreate: 'Save as template & create',
    btnCreateAssessment: 'Create assessment draft',
    btnCancel: 'Cancel',
    btnUseTemplate: 'Use',
    btnDeleteTemplate: 'Delete',
    askCustomQuestionTranslation: (slotNumber: number, targetLanguageName: string) =>
      `Your partner prefers ${targetLanguageName}. Please enter the ${targetLanguageName} translation for custom question #${slotNumber}:`,
    askCustomOptionTranslations: (optionCount: number, targetLanguageName: string) =>
      `Please enter the ${optionCount} answer option translations in ${targetLanguageName}, separated by new lines or commas in the same order:`,
    invalidCustomOptionTranslationCount: (expectedCount: number) =>
      `Please provide exactly ${expectedCount} non-empty translated answer options separated by new lines or commas.`,
    missingCustomQuestionTranslation: (slotNumber: number, languageName: string) =>
      `Custom question #${slotNumber} is missing a required translation in ${languageName}. Please provide all required translations.`,
    missingCustomOptionTranslation: (
      slotNumber: number,
      optionOrder: number,
      languageName: string,
    ) =>
      `Custom question #${slotNumber}, answer option #${optionOrder} is missing a required translation in ${languageName}. Please provide all required translations.`,
    btnSendUsernameInvitation: 'Send via Telegram username',
    btnCreateShareableLink: 'Generate shareable link',
    btnAcceptInvitation: 'Accept invitation',
    btnDeclineInvitation: 'Decline invitation',
    btnRevokeInvitation: 'Revoke invitation',
    btnSkipMessage: 'Skip personal message',
    askInvitationPersonalMessage: (maxLength: number) =>
      `Enter an optional personal message for your partner (max ${maxLength} characters), or tap Skip:`,
    invitationMessageTooLong: (maxLength: number) =>
      `Your personal message is too long. Please keep it within ${maxLength} characters.`,
    invitationSettingMissing:
      'Invitation settings are not yet configured by administrators. Please try again later.',
    invitationCreatedWithLink: (linkOrToken: string, expiresAtIso: string) =>
      `Shareable invitation created!\n\nLink / Token: ${linkOrToken}\nExpires at: ${expiresAtIso}\n\nOnly the intended recipient can accept this invitation.`,
    invitationSentToUsername: (username: string, expiresAtIso: string) =>
      `Invitation sent to @${username}.\nExpires at: ${expiresAtIso}`,
    invitationPreviewCard: (preview) => {
      const lines = [
        'Assessment Invitation Preview',
        '',
        `From: ${preview.creatorDisplayName}`,
        `Gender: ${preview.creatorGender}`,
        `Religion: ${preview.creatorReligion}`,
        `Total questions: ${preview.totalQuestionCount}`,
        `Estimated completion time: ~${preview.estimatedCompletionMinutes} min`,
        `Expires at: ${preview.expiresAtIso}`,
      ];
      if (preview.personalMessage) {
        lines.push('', `Personal message: "${preview.personalMessage}"`);
      }
      return lines.join('\n');
    },
    invitationRecipientAlert: (creatorDisplayName: string) =>
      `You received a new Pairly assessment invitation from ${creatorDisplayName}. Use the buttons below to preview or respond.`,
    invitationAcceptedCreator: (partnerDisplayName: string) =>
      `${partnerDisplayName} has accepted your assessment invitation. Your assessment is now ACTIVE.`,
    invitationAcceptedCreatorReceiverOnly: (partnerDisplayName: string) =>
      `${partnerDisplayName} has accepted your Getting to Know Each Other assessment invitation. Only ${partnerDisplayName} answers this assessment; you will be notified once completed.`,
    invitationAcceptedRecipient: (creatorDisplayName: string) =>
      `You accepted ${creatorDisplayName}'s assessment invitation. The assessment is now ACTIVE.`,
    invitationDeclinedCreator:
      'Your assessment invitation was declined. To try again later, create a new assessment.',
    invitationDeclinedRecipient:
      'You have declined the assessment invitation. The assessment has been cancelled.',
    invitationRevokedCreator:
      'You revoked the invitation. The invitation link is invalid and the assessment has been cancelled.',
    invitationRevokedRecipient:
      'An assessment invitation sent to you was revoked by its creator and is no longer valid.',
    invitationExpiredCreator:
      'Your assessment invitation has expired before acceptance. The assessment is now marked EXPIRED.',
    invitationExpiredRecipient:
      'An assessment invitation sent to you has expired and can no longer be accepted.',
    invitationInvalidOrUsed:
      'This invitation is invalid, already used, cancelled, or expired.',
    invitationWrongRecipient:
      'This invitation can only be opened or accepted by the intended Telegram account.',
    invitationSelfAcceptError: 'You cannot accept or decline your own invitation.',
    invitationAccountChangedInvalid:
      'This invitation is no longer valid because the intended recipient changed their Telegram account. A new assessment and invitation are required.',
    invitationRegisterFirst:
      'Please complete Pairly registration first by sending /start before opening an invitation.',
    noPendingInvitationsOrDrafts:
      'You have no pending invitations or draft assessments waiting for an invitation.',
    pendingInvitationsHeader: 'Your pending invitations:',
    draftAssessmentsReadyHeader: 'Draft assessments ready to send an invitation:',
    btnStartAnswering: 'Start answering',
    btnConfirmSubmission: 'Confirm submission',
    btnSubmissionStatus: 'Submission status',
    btnViewResults: 'View results',
    btnRevealMyAnswers: 'Reveal my answers to partner',
    btnKeepAnswersPrivate: 'Keep my answers private',
    btnViewPartnerAnswers: 'View partner answers',
    btnRequestAnonymousReport: 'Request anonymous report',
    btnDeleteAssessmentCopy: 'Delete my copy',
    noAssessmentsFound: 'You do not have any assessments yet.',
    yourAssessmentsHeader: 'Your assessments:',
    answeringQuestionPrompt: (index, total, text, helpText) => {
      const lines = [`Question ${index} of ${total}:`, '', text];
      if (helpText) {
        lines.push('', helpText);
      }
      return lines.join('\n');
    },
    answeringConfirmPrompt: (count) =>
      `You have selected answers for all ${count} questions. Tap Confirm submission to finalize your answers.`,
    answeringAlreadySubmitted:
      'You have already completed and submitted your answers for this assessment.',
    answeringCompletedWaitingPartner: (answeredCount, totalQuestions) =>
      `Your answers have been submitted (${answeredCount}/${totalQuestions}). Waiting for the other participant to finish.`,
    assessmentCompletedNotification:
      'Both participants have submitted all answers. Your assessment is now COMPLETED and results are ready!',
    submissionStatusSummary: (params) =>
      [
        `Assessment status: ${params.assessmentStatus}`,
        `Your status: ${params.participantStatus}`,
        `Answered questions: ${params.answeredCount}/${params.totalQuestions}`,
      ].join('\n'),
    resultsSummaryMessage: (params) => {
      if (params.assessmentType === 'GETTING_TO_KNOW_EACH_OTHER') {
        const receiverScore =
          params.partnerIndividualScore ??
          params.callerIndividualScore ??
          params.averageIndividualScore;
        return [
          'Assessment Results (COMPLETED — Getting to Know Each Other)',
          '',
          `Recipient individual score: ${receiverScore}`,
          `Receiver answers visibility: ${params.partnerAnswersShared || params.myAnswersShared ? 'VISIBLE_TO_PARTNER' : 'HIDDEN'}`,
          '',
          params.disclaimer,
        ].join('\n');
      }
      return [
        'Assessment Results (COMPLETED)',
        '',
        `Your individual score: ${params.callerIndividualScore ?? 'N/A'}`,
        `Other participant individual score: ${params.partnerIndividualScore ?? 'N/A'}`,
        `Average individual score: ${params.averageIndividualScore}`,
        `Pairwise compatibility score: ${params.pairwiseCompatibilityScore ?? 'N/A'}`,
        '',
        `Your answers visibility: ${params.myAnswersShared ? 'VISIBLE_TO_PARTNER' : 'HIDDEN'}`,
        `Partner answers visibility: ${params.partnerAnswersShared ? 'VISIBLE_TO_PARTNER' : 'HIDDEN'}`,
        '',
        params.disclaimer,
      ].join('\n');
    },
    visibilityUpdatedShared:
      'Your answers are now VISIBLE_TO_PARTNER. Only your own answers are shared; the other participant decides independently.',
    visibilityUpdatedHidden:
      'Your answers are now HIDDEN and kept private from the other participant.',
    partnerAnswersHiddenNotice:
      'The other participant has not agreed to reveal their answers.',
    partnerAnswersNotCompletedNotice:
      'Answers remain private until both participants submit and complete the assessment.',
    partnerAnswersHeader: (partnerName) => `Revealed answers from ${partnerName}:`,
    anonymousReportRequestedNotice: (channelTitle, pairwiseScore, averageScore) =>
      [
        `Anonymous publication request submitted (PENDING) for channel: ${channelTitle}.`,
        'Only the following summary figures are included:',
        `• Pairwise compatibility score: ${pairwiseScore}`,
        `• Average individual score: ${averageScore}`,
        'No names, usernames, Telegram IDs, individual scores, or raw answers are shared.',
      ].join('\n'),
    assessmentCopyDeletedNotice:
      'Your copy of the assessment has been deleted. The other participant’s retained records remain intact.',
    assessmentActiveCannotDeleteNotice:
      'An ACTIVE assessment cannot be directly deleted. It must be cancelled first.',
    telegramAuthCodeIssued: (code, expiresInSeconds) =>
      [
        'One-time Pairly authentication code (valid once):',
        '',
        code,
        '',
        `Expires in ${expiresInSeconds} seconds. Exchange it at POST /api/v1/auth/telegram/exchange and do not share this code with anyone.`,
      ].join('\n'),
    myPlanSummary: (params) => {
      const lines = [
        'Your Assessment Allowance Plan:',
        '',
        `• Welcome allowance: ${params.welcomeRemaining}`,
        `• Monthly free allowance: ${params.monthlyRemaining}${params.monthlyPeriodEnd ? ` (resets ${params.monthlyPeriodEnd})` : ''}`,
        `• Paid package allowance: ${params.paidPackagesRemaining}`,
        ...(params.adminAdjustmentRemaining > 0
          ? [`• Bonus / adjustment allowance: ${params.adminAdjustmentRemaining}`]
          : []),
        `• Total available assessments: ${params.totalRemaining}`,
      ];
      if (params.activePackages.length > 0) {
        lines.push('', 'Active paid packages:');
        for (const pkg of params.activePackages) {
          lines.push(
            `- ${pkg.name}: ${pkg.remainingAmount} remaining${pkg.expiresAt ? ` (expires ${pkg.expiresAt})` : ' (no expiry)'}`,
          );
        }
      }
      lines.push('', 'Use /plans to browse ETB packages or /buy to purchase.');
      return lines.join('\n');
    },
    noPackagesAvailable: 'No assessment packages are currently available.',
    packagesCatalogHeader:
      'Available Assessment Packages (ETB, non-refundable after verification):',
    purchaseCreatedInstructions: (params) => {
      const lines = [
        `Purchase Created: ${params.purchaseReference}`,
        `Package: ${params.packageName}`,
        `Amount Due: ${params.amountEtb} ETB`,
        `Status: PENDING_PAYMENT`,
        '',
        params.noRefundPolicy,
        '',
        'Manual Payment Accounts:',
      ];
      for (const m of params.paymentMethods) {
        lines.push(
          `• ${m.name} (${m.methodType})`,
          `  Account Name: ${m.accountName}`,
          `  Account Number: ${m.accountNumber}`,
          ...(m.instructions ? [`  Instructions: ${m.instructions}`] : []),
        );
      }
      lines.push(
        '',
        'After paying, use /payment to submit your transaction ID and receipt proof.',
      );
      return lines.join('\n');
    },
    noPendingPurchasesForPayment:
      'You have no pending purchases awaiting payment. Use /buy to select a package first.',
    choosePurchaseForPayment:
      'Select the pending purchase you want to submit payment proof for:',
    choosePaymentMethodForSubmission: (purchaseReference, amountEtb) =>
      `Purchase: ${purchaseReference} (${amountEtb} ETB)\nSelect the payment method you used:`,
    noPaymentMethodsAvailable:
      'No manual payment methods are currently enabled. Please contact support.',
    askPaymentTransactionId: (purchaseReference, methodName) =>
      `Purchase ${purchaseReference} via ${methodName}.\nEnter your bank/wallet transaction ID (or send /cancel):`,
    askPaymentAmountEtb: (expectedAmountEtb) =>
      `Enter the exact amount paid in ETB (expected: ${expectedAmountEtb} ETB):`,
    invalidPaymentAmountEtb:
      'Please enter a valid positive number in ETB (for example: 250 or 250.00).',
    askPaymentProofReceipt:
      'Now upload a screenshot/photo or PDF document of your payment receipt in this chat:',
    invalidPaymentProofReceipt:
      'Please send a receipt photo or PDF document, or /cancel to abort.',
    paymentSubmissionCreatedNotice: (
      purchaseReference,
      transactionId,
      amountPaidEtb,
    ) =>
      `Payment proof received!\nPurchase: ${purchaseReference}\nTransaction ID: ${transactionId}\nAmount: ${amountPaidEtb} ETB\nStatus: PENDING\n\nAn authorized admin will review it manually.`,
    paymentDuplicateFlaggedNotice:
      'This transaction ID matches a previous submission and has been flagged for manual review.',
    userHistorySummary: (params) => {
      const lines = [
        `Allowance & Billing History (Total Remaining: ${params.totalRemaining})`,
      ];
      if (params.transactions.length > 0) {
        lines.push('', 'Recent Allowance Transactions:');
        for (const t of params.transactions.slice(0, 8)) {
          const sign = t.delta > 0 ? `+${t.delta}` : `${t.delta}`;
          lines.push(`• [${t.type}] ${sign} (${t.date})${t.reason ? ` — ${t.reason}` : ''}`);
        }
      }
      if (params.purchases.length > 0) {
        lines.push('', 'Recent Purchases:');
        for (const p of params.purchases.slice(0, 6)) {
          lines.push(`• ${p.reference}: ${p.packageName} — ${p.amountEtb} ETB [${p.status}]`);
        }
      }
      if (params.submissions.length > 0) {
        lines.push('', 'Recent Payment Submissions:');
        for (const s of params.submissions.slice(0, 6)) {
          lines.push(
            `• ${s.reference} (TX: ${s.transactionId}): ${s.status}${s.rejectionReason ? ` — ${s.rejectionReason}` : ''}`,
          );
        }
      }
      return lines.join('\n');
    },
    reportChooseCategory: 'Select a category for your report:',
    reportAskTargetOrSkip:
      'Optional: Enter the @username of the user involved, or tap Skip:',
    reportAskExplanation:
      'Optional: Enter an explanation/details (up to 1500 characters), or tap Skip to submit:',
    reportSubmittedNotice: (reportId, category) =>
      `Your report (${category}) has been submitted with status PENDING.\nReference: ${reportId}`,
    contactAdminPrompt:
      'Enter your message or support inquiry for Pairly administrators (or send /cancel):',
    contactAdminSubmittedNotice: (reportId) =>
      `Your inquiry has been submitted to administrators (status PENDING).\nReference: ${reportId}`,
    askBlockTargetUsername:
      'Enter the @username of the user you wish to block (or send /cancel):',
    userBlockedNotice: (displayName, cancelledAssessments) =>
      `${displayName} has been blocked. Future assessment invitations between you two are disabled.${cancelledAssessments > 0 ? ` ${cancelledAssessments} open assessment(s) cancelled.` : ''}`,
    askUnblockTargetUsername:
      'Enter the @username of the user you wish to unblock (or send /cancel):',
    userUnblockedNotice: (displayName) => `${displayName} has been unblocked.`,
    noBlockedUsersNotice: 'You have not blocked any users.',
    blockedUsersHeader: 'Blocked users:',
    accountInactiveNotice:
      'Your Pairly account is not active and cannot access this feature. Please contact administrators if you need assistance.',
    assessmentCreatedPendingModeration: (assessmentId, totalCount, customCount) =>
      `Draft assessment created (${assessmentId}).\nTotal questions: ${totalCount} (including ${customCount} custom question(s)).\nYour custom question(s) are currently PENDING moderator approval. You will be able to send an invitation once a moderator approves them.`,
    templateMissingTranslationNotice: (targetLangName) =>
      `Note: Your saved template is missing ${targetLangName} translations required for your partner. Let's add them now before creating the assessment.`,
    btnCancelAssessment: 'Cancel assessment',
    assessmentCancelledSelfNotice:
      'You cancelled this active assessment. Your assessment copy is marked CANCELLED and no allowance is refunded after acceptance.',
    assessmentCancelledByPartner: (partnerName) =>
      `${partnerName} cancelled the active assessment. No further answers can be submitted.`,
    chooseAnonymousChannelPrompt:
      'Select an approved Telegram channel for publishing your anonymous compatibility summary:',
    noAnonymousChannelsNotice:
      'No active approved Telegram channel is currently available for anonymous reports.',
    profileSummary: (params) =>
      [
        'Your Pairly Profile:',
        `• Name: ${params.displayName}`,
        `• Language: ${params.languageName}`,
        `• Religion: ${params.religion}`,
        `• Gender: ${params.gender}`,
        '',
        'Religion, gender, and birth date require administrator approval to change.',
      ].join('\n'),
    btnEditDisplayName: 'Edit display name',
    btnChangeLanguage: 'Change language',
    btnRequestReligionChange: 'Request religion change',
    btnRequestGenderChange: 'Request gender change',
    btnRequestDobChange: 'Request birth date change',
    askNewDisplayName: 'Send your new display name (2 to 100 characters, or /cancel):',
    invalidDisplayNamePrompt:
      'Please enter a valid display name (2 to 100 characters, cannot start with /).',
    displayNameUpdatedNotice: (displayName) =>
      `Your display name has been updated to: ${displayName}`,
    chooseLanguagePrompt: 'Choose your preferred Pairly language:',
    languageUpdatedNotice: (languageName) =>
      `Your language has been updated to ${languageName}.`,
    askNewReligion: 'Select the new religion you are requesting (requires admin approval):',
    askNewGender: 'Select the new gender you are requesting (requires admin approval):',
    askNewBirthDate:
      'Enter your corrected birth date in YYYY-MM-DD format (must be at least 18 years old, requires admin approval):',
    changeRequestSubmittedNotice: (requestId, requestType) =>
      `Your ${requestType} change request has been submitted for administrator review (status: PENDING).\nReference: ${requestId}`,
    btnPreviewInvitation: 'Preview',
    btnSkip: 'Skip',
    btnSkipAndSubmit: 'Skip & Submit',
    btnBuyPackage: (packageName, priceEtb) => `Buy ${packageName} (${priceEtb} ETB)`,
    btnUnblockUser: (displayName) => `Unblock ${displayName}`,
    reportCategoryLabel: (category) => {
      switch (category) {
        case 'INAPPROPRIATE_BEHAVIOR':
          return 'Inappropriate Behavior';
        case 'SUSPICIOUS_ACCOUNT':
          return 'Suspicious Account';
        case 'MISUSE':
          return 'Misuse';
        case 'INAPPROPRIATE_CUSTOM_QUESTION':
          return 'Inappropriate Custom Question';
        case 'PRIVACY_VIOLATION':
          return 'Privacy Violation';
        default:
          return 'Other';
      }
    },
    notifPackageExpiredTitle: 'Package Expired',
    notifPackageExpiredBody: (packageName) =>
      `Your package ${packageName} has expired. Use /plans or /buy to activate a new package.`,
    notifMonthlyRenewalTitle: 'Monthly Free Allowance Renewed',
    notifMonthlyRenewalBody: (count, periodEndDate) =>
      `Your monthly free allowance of ${count} assessment(s) has been renewed for the new period ending ${periodEndDate}.`,
    notifAllowanceUsedTitle: 'Allowance Used',
    notifAllowanceUsedBody: (allowanceType, remaining) =>
      `1 assessment allowance (${allowanceType}) was deducted for your invitation. Remaining total balance: ${remaining}.`,
    notifLowBalanceTitle: 'Low Assessment Balance',
    notifLowBalanceBody: (remaining) =>
      `You have ${remaining} assessment allowance remaining. Use /plans or /buy to view available packages.`,
    notifPaymentApprovedTitle: 'Payment Approved',
    notifPaymentApprovedBody: (packageName, credits, expiryDate) =>
      `Your payment for ${packageName} (${credits} assessment(s)) has been approved.${expiryDate ? ` Expires on ${expiryDate}.` : ''}`,
    notifPaymentRejectedTitle: 'Payment Submission Rejected',
    notifPaymentRejectedBody: (purchaseRef, reason) =>
      `Your payment submission for ${purchaseRef} was rejected: ${reason}. You may resubmit corrected proof via /payment.`,
    notifModerationAccountTitle: (status) => `Account Status: ${status}`,
    notifModerationAccountBody: (status, reason) =>
      status === 'ACTIVE'
        ? 'Your Pairly account has been restored to ACTIVE.'
        : `Your Pairly account has been marked ${status}. Reason: ${reason ?? ''}`,
    notifCustomQuestionModTitle: (decision) => `Custom Question ${decision}`,
    notifCustomQuestionModBody: (decision, reason) =>
      `Your custom question was marked ${decision} by a moderator.${reason ? ` Reason: ${reason}` : ''}`,
    notifReportUpdatedTitle: (status) => `Report ${status}`,
    notifReportUpdatedBody: (status, reason) =>
      `Your moderation report is now ${status}.${reason ? ` Note: ${reason}` : ''}`,
    notifInvitationExpiryReminder: (hoursLeft) =>
      `Reminder: Your pending Pairly invitation expires in ~${hoursLeft} hour(s).`,
    notifAssessmentTimeoutCreator:
      'Your active assessment timed out before both participants finished. No credits are refunded.',
    notifAssessmentTimeoutPartner:
      'Your active assessment timed out before completion and has been marked EXPIRED.',
    receiverOnlyAssessmentNotice:
      'Only the invited recipient answers a Getting to Know Each Other assessment.',
    assessmentTypeLabel: (assessmentType) => {
      switch (assessmentType) {
        case 'GIRLFRIEND_BOYFRIEND':
          return 'Girlfriend & Boyfriend';
        case 'GETTING_TO_KNOW_EACH_OTHER':
          return 'Getting to Know Each Other';
        default:
          return 'Partners';
      }
    },
    btnTypePartners: 'Type: Partners',
    btnTypeGirlfriendBoyfriend: 'Type: Girlfriend & Boyfriend',
    btnTypeGettingToKnow: 'Type: Getting to Know Each Other',
    btnAddAssessmentNotes: 'Add custom instructions (optional)',
    askAssessmentNotesPrompt:
      'Send optional instructions for this assessment only (up to 1000 characters). This will NOT overwrite your saved AI profile:',
    assessmentNotesSavedNotice:
      'Assessment-specific instructions saved (your saved personal profile was not modified).',
    btnEditAiProfile: 'Edit Saved AI Profile',
    askAiPersonalSummary:
      'Step 1/4 — Send a short personal summary about yourself (3 to 1000 characters):',
    askAiPersonalityTraits:
      'Step 2/4 — Describe your key personality traits (3 to 1000 characters):',
    askAiValuesAndPriorities:
      'Step 3/4 — Share your core life values and priorities (3 to 1000 characters):',
    askAiRelationshipExpectations:
      'Step 4/4 — Describe your relationship expectations (3 to 1000 characters):',
    aiProfileInputTooShort:
      'Please enter between 3 and 1000 characters (cannot start with /).',
    aiProfileSavedNotice:
      'Your reusable AI personal profile has been saved and marked complete!',
    aiProfileStatusLine: (isCompleted) =>
      `• Saved AI Profile: ${isCompleted ? 'Completed' : 'Not yet completed'}`,
    creatorProfileIncompleteNotice:
      'Please complete your saved AI profile via /profile before creating this assessment.',
    partnerProfileIncompleteNotice:
      'The invited partner must complete their saved AI profile via /profile first.',
    btnModePregenerated: 'Pre-generated Bank',
    btnModePersonalizedAi: 'Personalized AI',
    btnSelectCategories: 'Select Categories',
    btnCategoriesDone: 'Done Choosing Categories',
    askSelectCategories: (selectedCount) =>
      `Select at least one question category (currently selected: ${selectedCount}):`,
    noActiveCategoriesNotice:
      'No active question categories are currently configured by administrators.',
    generationModeSelectedNotice: (mode) =>
      mode === 'PERSONALIZED_AI'
        ? 'Question source set to Personalized AI (generated uniquely for this assessment from saved profiles).'
        : 'Question source set to Pre-generated Bank (admin-approved shared question bank).',
    personalizedModerationBlockedNotice:
      'Your generated personalized AI questions are awaiting moderation review and cannot be invited yet.',
    personalizedAiUnavailableNotice:
      'Personalized AI question generation is currently unavailable or not configured by administrators.',
    languageTemporarilyUnavailable: (languageLabel) =>
      `${languageLabel} is temporarily unavailable. Please choose an active language instead.`,
    multiSelectPromptHint: 'Select one or more options, then tap Done / Next:',
    multiSelectSelectAtLeastOne:
      'Please select at least one option before continuing.',
    btnDoneSelectingOptions: 'Done / Next Question',
    btnRegenerateQuestions: 'Regenerate Fresh Questions',
    questionsRegeneratedSummary: (questionCount, previewLines) =>
      [
        `Fresh question set ready (${questionCount} questions):`,
        ...previewLines.map((line, i) => `${i + 1}. ${line}`),
        '',
        'Tap "Regenerate Fresh Questions" anytime before sending, or send your invitation below.',
      ].join('\n'),
    btnPlaySoloGames: '🎮 Play Solo Games',
    soloMenuTitle:
      'PAIRLY — What would you like to play?\n\nJump into a quick entertainment game on your own anytime — no partner needed:',
    btnSoloQuickFire: '⚡ Quick Fire',
    btnSoloWouldYouRather: '🤔 Would You Rather?',
    btnSoloDailyQuestion: '🌟 Daily Question',
    btnSoloHistory: '📚 My Game History',
    btnSoloPlayTogetherSoon: '👥 Play Together — Coming Soon',
    soloPlayTogetherComingSoon:
      '👥 Play Together is coming soon! For now, enjoy Quick Fire, Would You Rather?, and Today’s Daily Question in Solo Mode.',
    soloGameLabelQuickFire: 'Quick Fire',
    soloGameLabelWouldYouRather: 'Would You Rather?',
    soloGameLabelDailyQuestion: 'Daily Question',
    soloNoQuestionsInLanguage: (gameLabel, languageLabel) =>
      `${gameLabel} does not have active approved questions available in ${languageLabel} right now. You can switch languages with /language or try another game.`,
    soloQuickFireResumedNotice:
      'Resuming your unfinished Quick Fire round right where you left off!',
    soloQuickFireStartedNotice: (totalQuestions, timerSeconds) =>
      `⚡ Quick Fire Solo started! ${totalQuestions} rapid-fire questions (~${timerSeconds}s per question). Send your answer as a text message or tap Skip.`,
    soloQuickFirePrompt: (index, total, questionText, remainingSeconds) =>
      [
        `⚡ Question ${index}/${total} (${remainingSeconds}s left on the clock)`,
        '',
        questionText,
        '',
        'Reply with a quick answer or tap Skip Question:',
      ].join('\n'),
    soloQuickFireTimedOutNotice:
      '⏰ Time ran out on that question! Moving straight to the next one.',
    soloQuickFireSavedNotice: '⚡ Locked in!',
    soloQuickFireAlreadyProcessedNotice:
      'That question was already answered, skipped, or timed out — showing your latest progress.',
    soloQuickFirePlayfulNotes: [
      'Speed-round reflexes unlocked! Not a single overthought syllable.',
      'Fast, fearless, and zero filter — love that energy.',
      'Look at you flying through those prompts like a pro.',
    ],
    soloQuickFireSummary: (summary, playfulNote) =>
      [
        '⚡ Quick Fire Complete!',
        '',
        `• Questions: ${summary.totalQuestions}`,
        `• Answered: ${summary.answeredCount}`,
        `• Skipped: ${summary.skippedCount}`,
        `• Timed out: ${summary.timedOutCount}`,
        '',
        playfulNote,
      ].join('\n'),
    soloWouldYouRatherPrompt: (roundNumber, questionText) =>
      [
        `🤔 Would You Rather? — Round ${roundNumber}`,
        '',
        questionText,
        '',
        'Pick one choice below or tap Skip:',
      ].join('\n'),
    soloWouldYouRatherReactions: [
      'Bold pick! Respect the commitment.',
      'Zero hesitation — that says a lot about your vibe.',
      'Chaotic good energy right there.',
      'Honestly? Solid choice. Very defending-your-honor energy.',
    ],
    soloWouldYouRatherChosen: (choiceLabel, reaction) =>
      `✅ You chose: ${choiceLabel}\n\n${reaction}`,
    soloWouldYouRatherExhausted: (answeredCount) =>
      `🎉 You reached the end of this Would You Rather? round (${answeredCount} choices saved in this session)!`,
    btnSoloPlayAgain: '🔄 Play Again',
    btnSoloViewAnswers: '👀 View My Answers',
    btnSoloBackToMenu: '🎮 Solo Menu',
    btnSoloSkip: '⏭ Skip Question',
    btnSoloNextQuestion: '➡️ Next Question',
    soloDailyQuestionPrompt: (dateKey, questionText) =>
      [
        `🌟 Today’s Daily Question (${dateKey})`,
        '',
        questionText,
        '',
        'Tap below to write your answer for today:',
      ].join('\n'),
    soloDailyQuestionAlreadyAnswered: (dateKey, questionText, savedAnswer) =>
      [
        `🌟 Daily Question (${dateKey}) — Already Answered`,
        '',
        `Question: ${questionText}`,
        `Your saved answer: ${savedAnswer}`,
        '',
        'Come back tomorrow for a brand-new Daily Question!',
      ].join('\n'),
    btnSoloAnswerDailyQuestion: '✍️ Answer Today’s Question',
    soloDailyAnswerAskText: (questionText) =>
      [
        '🌟 Write your answer for today’s Daily Question:',
        '',
        questionText,
        '',
        'Send a text message with your answer (or /cancel to back out).',
      ].join('\n'),
    soloDailyAnswerSaved: (dateKey, textAnswer) =>
      `🌟 Saved for ${dateKey}!\n\nYour answer: ${textAnswer}`,
    soloDailyAnswerMismatch:
      'That Daily Question expired or rolled over to a new day. Opening today’s Daily Question now...',
    soloTextAnswerRequired:
      'Please send a non-empty text answer (up to 500 characters, not starting with /).',
    soloHistoryHeader:
      '📚 Your Solo Game History\n\nSelect any session below to view saved answers or remove it from your history:',
    soloHistoryEmpty:
      '📚 You do not have any saved Solo Game sessions yet. Tap a game below to start playing!',
    btnSoloViewDailyHistory: '🌟 Daily Question Archive',
    soloDailyHistoryHeader: '🌟 Your Saved Daily Question Answers:',
    soloDailyHistoryEmpty:
      'You have not answered any Daily Questions yet.',
    soloSessionDetailHeader: (gameLabel, statusLabel, dateText) =>
      `📚 ${gameLabel} (${statusLabel}) — ${dateText}`,
    btnSoloDeleteSession: '🗑 Delete This Session',
    soloSessionDeletedNotice:
      'Session deleted from your history.',
    soloSessionStatusCompleted: 'Completed',
    soloSessionStatusInProgress: 'In Progress',
    soloSessionStatusAbandoned: 'Abandoned',
    soloAnswerStatusAnswered: 'Answered',
    soloAnswerStatusSkipped: 'Skipped',
    soloAnswerStatusTimedOut: 'Timed out',
  },
  [Language.AFAN_OROMO]: {
    languageName: 'Afan Oromo',
    religionMuslim: 'Muslima',
    religionChristian: 'Kiristaana',
    genderMale: 'Dhiira',
    genderFemale: 'Dubartii',
    askDisplayName:
      'Maaloo maqaa mulʼatu (display name) keessan galchaa (qubee 2 hanga 100).',
    invalidDisplayName:
      'Maaloo maqaa sirrii qubee 2 hanga 100 qabu galchaa (ajajawwan akka maqaatti hin fayyadaminaa).',
    askReligion: 'Maaloo amantii keessan filadhaa:',
    askGender: 'Maaloo saala keessan filadhaa:',
    askDateOfBirth:
      'Maaloo guyyaa dhalootaa keessan bifa YYYY-MM-DD tiin galchaa (fakkeenyaaf: 1998-05-20).\n\nGalmaaʼuuf yoo xiqqaate waggaa 18 guutuu qabdu. Guyyaan dhalootaa keessan icciitiin eegama.',
    invalidDateFormat:
      'Guyyaan galchitan sirrii miti. Maaloo bifa YYYY-MM-DD tiin galchaa (fakkeenyaaf: 1998-05-20).',
    futureDateError:
      'Guyyaan dhalootaa guyyaa gara fuulduraa taʼuu hin dandaʼu. Maaloo bifa YYYY-MM-DD tiin guyyaa sirrii galchaa.',
    underAgeError:
      'Pairly irratti galmaaʼuuf yoo xiqqaate waggaa 18 guutuu qabdu. Maaloo guyyaa dhalootaa sirrii bifa YYYY-MM-DD tiin galchaa.',
    resumingRegistration: (stepLabel: string) =>
      `Baga nagaan deebitan! Galmeen keessan hin xumuramne. Bakka itti aanu irraa haa itti fufnu: ${stepLabel}.`,
    registrationComplete: (displayName: string) =>
      [
        `Galmeen keessan milkaaʼinaan xumurameera! Baga gara Pairly nagaan dhuftan, ${displayName}.`,
        '',
        'Menuu Guddaa:',
        'Ajajawwan Pairly hunda argachuuf qabduu Menu Telegram gara bitaa gadii jiru tuqaa, ykn asirraa jalqabaa:',
        '• /new_assessment — Qorannoo walsimannaa haaraa uumuu',
        '• /invitations — Affeerraa erguu, ilaaluu fi bulchuu',
        '• /assessments — Qorannoo deebisuu fi buʼaa ilaaluu',
        '• /profile — Piroofaayilii fi odeeffannoo AI keessan ilaaluu ykn haaromsuu',
        '• /language — Afaan boottii filattan jijjiiruu',
        '• /plans — Paakeejiiwwan qorannoo jiran ilaaluu',
        '• /help — Gargaarsa guutuu ilaaluu',
      ].join('\n'),
    welcomeBack: (displayName: string) =>
      [
        `Baga nagaan deebitan, ${displayName}! Pairly irratti duraan galmooftaniittu.`,
        '',
        'Menuu Guddaa:',
        'Ajajawwan Pairly hunda argachuuf qabduu Menu Telegram gara bitaa gadii jiru tuqaa, ykn asirraa jalqabaa:',
        '• /new_assessment — Qorannoo walsimannaa haaraa uumuu',
        '• /invitations — Affeerraa erguu, ilaaluu fi bulchuu',
        '• /assessments — Qorannoo deebisuu fi buʼaa ilaaluu',
        '• /profile — Piroofaayilii fi odeeffannoo AI keessan ilaaluu ykn haaromsuu',
        '• /language — Afaan boottii filattan jijjiiruu',
        '• /plans — Paakeejiiwwan qorannoo jiran ilaaluu',
        '• /help — Gargaarsa guutuu ilaaluu',
      ].join('\n'),
    helpText: [
      'Gargaarsa Pairly Bot',
      '',
      'Hubachiisa: Ajajawwan hunda dafanii argachuuf yeroo kamiyyuu qabduu Menu Telegram gara bitaa gadii jiru tuqaa.',
      '',
      'Ajajawwan yeroo ammaa hojjetan:',
      '/start — Galmee jalqabuu, galmee addaan cite itti fufuu, ykn menuu guddaa banuu',
      '/new_assessment — Qorannoo walsimannaa haaraa uumuuf',
      '/invitations — Affeerraa erguu, ilaaluu ykn haquuf',
      '/assessments — Qorannoo ACTIVE deebisuuf, buʼaa ilaaluuf ykn koppii keessan haquuf',
      '/profile — Piroofaayilii, odeeffannoo AI fi gaaffii jijjiirraa mirkaneessaa ilaaluuf',
      '/language — Afaan boottii filattan jijjiiruuf',
      '/myplan — Baayʼina hayyamaa fi paakeejiiwwan keessan ilaaluuf',
      '/plans — Paakeejiiwwan qorannoo ETB dhaan jiran ilaaluuf',
      '/buy — Bittaa paakeejii haaraa jalqabuuf',
      '/payment — Lakk. jijjiirraa fi ragaa kaffaltii erguuf',
      '/history — Seenaa hayyamaa fi kaffaltii keessanii ilaaluuf',
      '/report — Gocha sirrii hin taane ykn gaaffii dhuunfaa gabaasuuf',
      '/contactadmin — Ergaa gara bulchaa Pairly erguuf',
      '/block — Fayyadamaa biroo dhorkuuf',
      '/unblock — Fayyadamaa dhorkame hiikuuf',
      '/blocked — Tarree fayyadamtoota dhorkaman ilaaluuf',
      '/auth — Koodii mirkaneessa yeroo tokkoo (single-use) API argachuuf',
      '/templates — Qophiiwwan gaaffii dhuunfaa kuufaman ilaaluu ykn fayyadamuuf',
      '/cancel — Adeemsa ammaa haquuf',
      '/help — Ergaa gargaarsaa kana agarsiisuuf',
      '',
      'Hubachiisa:',
      '• Galmaaʼuuf umuriin keessan yoo xiqqaate 18 taʼuu qaba.',
      '• Guyyaan dhalootaa keessan icciitiin eegama.',
      '• Galmee booda amantii, saala ykn guyyaa dhalootaa jijjiiruun mirkaneessa bulchaa barbaada.',
    ].join('\n'),
    unexpectedMessageWhileRegistering: (step: RegistrationStep) => {
      if (step === RegistrationStep.LANGUAGE) {
        return 'Maaloo qabduuwwan armaan olii fayyadamuun afaan filadhaa.';
      }
      if (step === RegistrationStep.RELIGION) {
        return 'Maaloo qabduuwwan armaan olii fayyadamuun amantii keessan filadhaa.';
      }
      if (step === RegistrationStep.GENDER) {
        return 'Maaloo qabduuwwan armaan olii fayyadamuun saala keessan filadhaa.';
      }
      if (step === RegistrationStep.DISPLAY_NAME) {
        return 'Maaloo maqaa mulʼatu keessan ergaa barreeffamaan ergaa (qubee 2 hanga 100).';
      }
      return 'Maaloo guyyaa dhalootaa keessan bifa YYYY-MM-DD tiin galchaa (fakkeenyaaf: 1998-05-20).';
    },
    unexpectedMessageWhenRegistered:
      'Qorannoo haaraa uumuuf /new_assessment, qophiiwwan ilaaluuf /templates ykn gargaarsaaf /help ergaa.',
    useStartFirst: 'Pairly fayyadamuu jalqabuuf maaloo /start ergaa.',
    genericError: 'Dogoggorri uumameera. Maaloo irra deebiʼaa yaalaa.',
    stepLabels: {
      [RegistrationStep.LANGUAGE]: 'Afaan filatamaa',
      [RegistrationStep.DISPLAY_NAME]: 'Maqaa mulʼatu',
      [RegistrationStep.RELIGION]: 'Amantii',
      [RegistrationStep.GENDER]: 'Saala',
      [RegistrationStep.DATE_OF_BIRTH]: 'Guyyaa dhalootaa',
    },
    askPartnerUsername:
      'Maaloo maqaa fayyadamaa Telegram (@username) hiriyaa yaaddanii galchaa.',
    partnerNotFound:
      'Fayyadamaan Pairly maqaa Telegram kana qabu hin argamne. Maaloo irra deebiʼaa mirkaneessaa galchaa.',
    partnerSameUser:
      'Ofii keessan waliin qorannoo uumuu hin dandeessan. Maaloo maqaa nama biraa galchaa.',
    partnerSameGender:
      'Qorannoon saala walfakkaataa gidduutti hin hayyamamu (dhiiraa fi dubartii qofa).',
    partnerUnderAgeOrInactive:
      'Fayyadamaan filatame ulaagaa hin guutu (sochii irraa fi waggaa 18 ol taʼuu qaba).',
    partnerBlocked:
      'Sababa uggura (block) jiruutiin fayyadamaa kana waliin qorannoo uumuu hin dandeessan.',
    askQuestionQuantity: 'Baayʼina gaaffilee idilee filadhaa:',
    quantityConfigUnavailable:
      'Baayʼinni gaaffilee yeroo ammaa bulchaadhaan hin qindaaʼin jira. Booda irra deebiʼaa yaalaa.',
    askCustomOrConfirm: (count: number, customCount: number) =>
      `Gaaffilee idilee filataman: ${count}\nGaaffilee dhuunfaa dabalaman: ${customCount}/3\n\nTarkaanfii armaan gadii filadhaa:`,
    askCustomQuestionText: (slotNumber: number) =>
      `Barreeffama gaaffii dhuunfaa #${slotNumber} galchaa:`,
    askCustomQuestionOptions:
      'Filannoowwan deebii yoo xiqqaate 2 sarara haaraan ykn qoodduun (comma) adda baasaa galchaa:',
    invalidCustomQuestionOptions:
      'Maaloo filannoowwan deebii 2 hanga 10 sarara haaraan ykn qoodduun adda baasaa galchaa.',
    askTemplateName: 'Maqaa qophii (template) keessanii galchaa (qubee 2 hanga 100):',
    invalidTemplateName: 'Maaloo maqaa sirrii qubee 2 hanga 100 qabu galchaa.',
    assessmentCreatedSummary: (
      assessmentId: string,
      questionCount: number,
      customCount: number,
    ) =>
      `Qorannoon DRAFT uumameera!\nEenyummeessaa: ${assessmentId}\nGaaffilee idilee: ${questionCount}\nGaaffilee dhuunfaa: ${customCount}\nHaala: DRAFT`,
    assessmentCreationCancelled: 'Uumuun qorannoo haqameera.',
    noSavedTemplates: 'Hamma yoonaatti qophiiwwan kuufaman hin qabdan.',
    savedTemplatesHeader: 'Qophiiwwan keessan kuufaman:',
    templateDeleted: 'Qophiin haqameera. Qorannoowwan duraan irraa uumaman akkuma jiranitti turu.',
    templateNotFoundOrForbidden: 'Qophiin hin argamne ykn hayyama hin qabdan.',
    btnAddCustomQuestion: 'Gaaffii dhuunfaa dabali',
    btnSaveTemplateAndCreate: 'Akka qophiitti kuusi & uumi',
    btnCreateAssessment: 'Qorannoo uumi',
    btnCancel: 'Haqi',
    btnUseTemplate: 'Fayyadami',
    btnDeleteTemplate: 'Haqi',
    askCustomQuestionTranslation: (slotNumber: number, targetLanguageName: string) =>
      `Hiriyaan keessan ${targetLanguageName} filataniiru. Maaloo hiika ${targetLanguageName} gaaffii dhuunfaa #${slotNumber} galchaa:`,
    askCustomOptionTranslations: (optionCount: number, targetLanguageName: string) =>
      `Maaloo hiika filannoowwan deebii ${optionCount} afaan ${targetLanguageName} tiin tartiiba walfakkaatuun sarara haaraan ykn qoodduun galchaa:`,
    invalidCustomOptionTranslationCount: (expectedCount: number) =>
      `Maaloo filannoowwan deebii hiikaman sirritti ${expectedCount} sarara haaraan ykn qoodduun galchaa.`,
    missingCustomQuestionTranslation: (slotNumber: number, languageName: string) =>
      `Gaaffiin dhuunfaa #${slotNumber} hiika afaan ${languageName} barbaachisu hin qabu. Maaloo hiika barbaachisan hunda galchaa.`,
    missingCustomOptionTranslation: (
      slotNumber: number,
      optionOrder: number,
      languageName: string,
    ) =>
      `Gaaffii dhuunfaa #${slotNumber}, filannoon deebii #${optionOrder} hiika afaan ${languageName} barbaachisu hin qabu.`,
    btnSendUsernameInvitation: 'Maqaa Telegram tiin ergi',
    btnCreateShareableLink: 'Geessituu (link) uumi',
    btnAcceptInvitation: 'Affeerraa fudhadhu',
    btnDeclineInvitation: 'Affeerraa didi',
    btnRevokeInvitation: 'Affeerraa haqi',
    btnSkipMessage: 'Ergaa dhuunfaa irra darbi',
    askInvitationPersonalMessage: (maxLength: number) =>
      `Ergaa dhuunfaa yoo barbaaddan galchaa (hanga qubee ${maxLength}), ykn irra darbaa:`,
    invitationMessageTooLong: (maxLength: number) =>
      `Ergaan dhuunfaa dheeraadha. Maaloo qubee ${maxLength} keessatti galchaa.`,
    invitationSettingMissing:
      'Qindaaʼinni affeerraa bulchaadhaan hin guutamne. Booda irra deebiʼaa yaalaa.',
    invitationCreatedWithLink: (linkOrToken: string, expiresAtIso: string) =>
      `Geessituun affeerraa uumameera!\n\nGeessituu / Mallattoo: ${linkOrToken}\nYeroon isaa kan darbu: ${expiresAtIso}\n\nNama yaadame qofatu fudhachuu dandaʼa.`,
    invitationSentToUsername: (username: string, expiresAtIso: string) =>
      `Affeerraan gara @${username} ergameera.\nYeroon isaa kan darbu: ${expiresAtIso}`,
    invitationPreviewCard: (preview) => {
      const lines = [
        'Ibsa Affeerraa Qorannoo',
        '',
        `Kan erge: ${preview.creatorDisplayName}`,
        `Saala: ${preview.creatorGender}`,
        `Amantii: ${preview.creatorReligion}`,
        `Baayʼina gaaffilee waliigalaa: ${preview.totalQuestionCount}`,
        `Yeroo tilmaamame: ~daqiiqaa ${preview.estimatedCompletionMinutes}`,
        `Yeroon isaa kan darbu: ${preview.expiresAtIso}`,
      ];
      if (preview.personalMessage) {
        lines.push('', `Ergaa dhuunfaa: "${preview.personalMessage}"`);
      }
      return lines.join('\n');
    },
    invitationRecipientAlert: (creatorDisplayName: string) =>
      `${creatorDisplayName} irraa affeerraan qorannoo Pairly isiniif ergameera.`,
    invitationAcceptedCreator: (partnerDisplayName: string) =>
      `${partnerDisplayName} affeerraa keessan fudhateera. Qorannoon amma ACTIVE taʼeera.`,
    invitationAcceptedCreatorReceiverOnly: (partnerDisplayName: string) =>
      `${partnerDisplayName} affeerraa "Wal Baruu" keessan fudhateera. Qorannoo kana deebisuun kan affeerame qofa; yoo xumurame isiniif beeksisama.`,
    invitationAcceptedRecipient: (creatorDisplayName: string) =>
      `Affeerraa ${creatorDisplayName} fudhattaniittu. Qorannoon amma ACTIVE taʼeera.`,
    invitationDeclinedCreator:
      'Affeerraan qorannoo keessanii fudhatama hin arganne. Irra deebiʼuuf qorannoo haaraa uumaa.',
    invitationDeclinedRecipient:
      'Affeerraa diddaniittu. Qorannoon haqameera.',
    invitationRevokedCreator:
      'Affeerraa haqxaniittu. Geessituun hin hojjetu, qorannoonis haqameera.',
    invitationRevokedRecipient:
      'Affeerraan isiniif ergame ergaa isaatiin haqameera, kana booda hin hojjetu.',
    invitationExpiredCreator:
      'Affeerraan keessan osoo hin fudhatamin yeroon isaa darbeera. Qorannoon EXPIRED taʼeera.',
    invitationExpiredRecipient:
      'Affeerraan isiniif ergame yeroon isaa darbeera, fudhachuun hin dandaʼamu.',
    invitationInvalidOrUsed:
      'Affeerraan kun sirrii miti, duraan itti fayyadamameera, haqameera ykn yeroon isaa darbeera.',
    invitationWrongRecipient:
      'Affeerraa kana banuu ykn fudhachuu kan dandaʼu eenyummaa Telegram yaadame qofa.',
    invitationSelfAcceptError: 'Affeerraa ofii keessanii fudhachuu ykn diduu hin dandeessan.',
    invitationAccountChangedInvalid:
      'Fudhattuun eenyummaa Telegram waan jijjiiraniif affeerraan kun hin hojjetu. Qorannoo haaraa uumaa.',
    invitationRegisterFirst:
      'Affeerraa banuu dura maaloo /start erguun Pairly irratti galmaaʼaa.',
    noPendingInvitationsOrDrafts:
      'Affeerraan eeggachaa jiru ykn qorannoon DRAFT hin jiru.',
    pendingInvitationsHeader: 'Affeerraawwan keessan eeggachaa jiran:',
    draftAssessmentsReadyHeader: 'Qorannoowwan DRAFT affeerraaf qophaaʼan:',
    btnStartAnswering: 'Deebii jalqabi',
    btnConfirmSubmission: 'Erguu mirkaneessi',
    btnSubmissionStatus: 'Haala erguu',
    btnViewResults: 'Buʼaa ilaali',
    btnRevealMyAnswers: 'Deebii koo hirmaataa kaaniif agarsiisi',
    btnKeepAnswersPrivate: 'Deebii koo dhoksaa godhi',
    btnViewPartnerAnswers: 'Deebii hirmaataa kaanii ilaali',
    btnRequestAnonymousReport: 'Gabaasa maqaa-maleessa gaafadhu',
    btnDeleteAssessmentCopy: 'Koppii koo haqi',
    noAssessmentsFound: 'Hanga ammaatti qorannoon keessan hin jiru.',
    yourAssessmentsHeader: 'Qorannoowwan keessan:',
    answeringQuestionPrompt: (index, total, text, helpText) => {
      const lines = [`Gaaffii ${index} / ${total}:`, '', text];
      if (helpText) {
        lines.push('', helpText);
      }
      return lines.join('\n');
    },
    answeringConfirmPrompt: (count) =>
      `Gaaffiiwwan ${count} hundaaf deebii filattaniittu. Xumuruuf button mirkaneessuu cuqaasaa.`,
    answeringAlreadySubmitted:
      'Qorannoo kanaaf deebii keessan duraan ergitanii xumurtaniittu.',
    answeringCompletedWaitingPartner: (answeredCount, totalQuestions) =>
      `Deebiin keessan ergameera (${answeredCount}/${totalQuestions}). Hirmaataan kaan akka xumuru eegamaa jira.`,
    assessmentCompletedNotification:
      'Hirmaattonni lamaanuu deebii hunda ergataniiru. Qorannoon keessan amma COMPLETED taʼeera, buʼaanis qophaaʼeera!',
    submissionStatusSummary: (params) =>
      [
        `Haala qorannoo: ${params.assessmentStatus}`,
        `Haala keessan: ${params.participantStatus}`,
        `Gaaffiiwwan deebifaman: ${params.answeredCount}/${params.totalQuestions}`,
      ].join('\n'),
    resultsSummaryMessage: (params) => {
      if (params.assessmentType === 'GETTING_TO_KNOW_EACH_OTHER') {
        const receiverScore =
          params.partnerIndividualScore ??
          params.callerIndividualScore ??
          params.averageIndividualScore;
        return [
          'Buʼaa Qorannoo (COMPLETED — Wal Baruu)',
          '',
          `Qabxii dhuunfaa fudhattuu: ${receiverScore}`,
          `Mulʼina deebii: ${params.partnerAnswersShared || params.myAnswersShared ? 'VISIBLE_TO_PARTNER' : 'HIDDEN'}`,
          '',
          params.disclaimer,
        ].join('\n');
      }
      return [
        'Buʼaa Qorannoo (COMPLETED)',
        '',
        `Qabxii dhuunfaa keessan: ${params.callerIndividualScore ?? 'N/A'}`,
        `Qabxii dhuunfaa hirmaataa kaanii: ${params.partnerIndividualScore ?? 'N/A'}`,
        `Giddu-galeessa qabxii dhuunfaa: ${params.averageIndividualScore}`,
        `Qabxii walsimannaa (pairwise compatibility): ${params.pairwiseCompatibilityScore ?? 'N/A'}`,
        '',
        `Mulʼina deebii keessanii: ${params.myAnswersShared ? 'VISIBLE_TO_PARTNER' : 'HIDDEN'}`,
        `Mulʼina deebii hirmaataa kaanii: ${params.partnerAnswersShared ? 'VISIBLE_TO_PARTNER' : 'HIDDEN'}`,
        '',
        params.disclaimer,
      ].join('\n');
    },
    visibilityUpdatedShared:
      'Deebiin keessan amma VISIBLE_TO_PARTNER taʼeera. Deebii keessan qofaatu mulʼata; hirmaataan kaan of dandaʼee murteessa.',
    visibilityUpdatedHidden:
      'Deebiin keessan amma HIDDEN taʼee dhoksaatti eegama.',
    partnerAnswersHiddenNotice:
      'Hirmaataan kaan deebii isaanii agarsiisuuf hin hayyamne.',
    partnerAnswersNotCompletedNotice:
      'Hanga hirmaattonni lamaanuu deebii ergatanii xumuranitti deebiin dhoksaa taʼee tura.',
    partnerAnswersHeader: (partnerName) => `Deebiiwwan ${partnerName} agarsiisan:`,
    anonymousReportRequestedNotice: (channelTitle, pairwiseScore, averageScore) =>
      [
        `Gaaffiin maxxansa maqaa-maleessa (PENDING) gara chaanaalii ${channelTitle} ergameera.`,
        'Lakkoofsa gabaabaan armaan gadii qofaatu dabalamua:',
        `• Qabxii walsimannaa (pairwise): ${pairwiseScore}`,
        `• Giddu-galeessa qabxii dhuunfaa: ${averageScore}`,
        'Maqaan, Telegram ID ykn deebiin dhuunfaa hin dabalamu.',
      ].join('\n'),
    assessmentCopyDeletedNotice:
      'Koppiin qorannoo keessanii haqameera. Galmeen hirmaataa kaanii osoo hin tuqamin jiraata.',
    assessmentActiveCannotDeleteNotice:
      'Qorannoon ACTIVE taʼe kallattiin haqamuu hin dandaʼu. Dura haqamuu qaba.',
    telegramAuthCodeIssued: (code, expiresInSeconds) =>
      [
        'Koodii mirkaneessa Pairly yeroo tokkoo (single-use):',
        '',
        code,
        '',
        `Sekondii ${expiresInSeconds} keessatti tajaajila ala taʼa. POST /api/v1/auth/telegram/exchange irratti jijjiirradhaa, eenyuufuu hin qoodinaa.`,
      ].join('\n'),
    myPlanSummary: (params) => {
      const lines = [
        'Karoora Hayyama Qorannoo Keessanii:',
        '',
        `• Hayyama simannaa (welcome): ${params.welcomeRemaining}`,
        `• Hayyama jiʼaa bilisaa: ${params.monthlyRemaining}${params.monthlyPeriodEnd ? ` (kan haaromfamu: ${params.monthlyPeriodEnd})` : ''}`,
        `• Hayyama paakeejii kaffaltii: ${params.paidPackagesRemaining}`,
        ...(params.adminAdjustmentRemaining > 0
          ? [`• Hayyama dabalataa: ${params.adminAdjustmentRemaining}`]
          : []),
        `• Waliigala qorannoo jiru: ${params.totalRemaining}`,
      ];
      if (params.activePackages.length > 0) {
        lines.push('', 'Paakeejiiwwan kaffaltii hojii irra jiran:');
        for (const pkg of params.activePackages) {
          lines.push(
            `- ${pkg.name}: ${pkg.remainingAmount} hafe${pkg.expiresAt ? ` (yeroon darbu: ${pkg.expiresAt})` : ''}`,
          );
        }
      }
      lines.push('', 'Paakeejiiwwan ETB ilaaluuf /plans ykn bitachuuf /buy fayyadamaa.');
      return lines.join('\n');
    },
    noPackagesAvailable: 'Yeroo ammaa paakeejiin qorannoo qophaaʼe hin jiru.',
    packagesCatalogHeader:
      'Paakeejiiwwan Qorannoo Jiran (ETB — erga mirkanaaʼee booda hin deebiʼu):',
    purchaseCreatedInstructions: (params) => {
      const lines = [
        `Bittaan Uumameera: ${params.purchaseReference}`,
        `Paakeejii: ${params.packageName}`,
        `Hanga kaffaltii: ${params.amountEtb} ETB`,
        `Haala: PENDING_PAYMENT`,
        '',
        params.noRefundPolicy,
        '',
        'Karaan Kaffaltii:',
      ];
      for (const m of params.paymentMethods) {
        lines.push(
          `• ${m.name} (${m.methodType})`,
          `  Maqaa Herregaa: ${m.accountName}`,
          `  Lakkoofsa Herregaa: ${m.accountNumber}`,
          ...(m.instructions ? [`  Qajeelfama: ${m.instructions}`] : []),
        );
      }
      lines.push('', 'Erga kaffaltanii booda /payment tuquun ragaa ergaa.');
      return lines.join('\n');
    },
    noPendingPurchasesForPayment:
      'Bittaan kaffaltii eegaa jiru hin jiru. Dura /buy fayyadamaa.',
    choosePurchaseForPayment:
      'Bittaa ragaa kaffaltii erguuf barbaaddan filadhaa:',
    choosePaymentMethodForSubmission: (purchaseReference, amountEtb) =>
      `Bittaa: ${purchaseReference} (${amountEtb} ETB)\nKaraa kaffaltii itti fayyadamtan filadhaa:`,
    noPaymentMethodsAvailable:
      'Karaan kaffaltii yeroo ammaa baname hin jiru.',
    askPaymentTransactionId: (purchaseReference, methodName) =>
      `Bittaa ${purchaseReference} karaa ${methodName}.\nLakkoofsa jijjiirraa (transaction ID) galchaa ykn /cancel ergaa:`,
    askPaymentAmountEtb: (expectedAmountEtb) =>
      `Hanga ETB kaffaltan galchaa (kan eegamu: ${expectedAmountEtb} ETB):`,
    invalidPaymentAmountEtb:
      'Maaloo lakkoofsa ETB sirrii galchaa (fakkeenyaaf: 250).',
    askPaymentProofReceipt:
      'Amma suuraa (screenshot) ykn PDF nagahee kaffaltii keessanii ergaa:',
    invalidPaymentProofReceipt:
      'Maaloo suuraa ykn faayila PDF nagahee ergaa, ykn /cancel ergaa.',
    paymentSubmissionCreatedNotice: (
      purchaseReference,
      transactionId,
      amountPaidEtb,
    ) =>
      `Ragaan kaffaltii fudhatameera!\nBittaa: ${purchaseReference}\nTransaction ID: ${transactionId}\nHanga: ${amountPaidEtb} ETB\nHaala: PENDING`,
    paymentDuplicateFlaggedNotice:
      'Transaction ID kun kanaan dura waan galmeeffameef qorannoo dabalataaf mallatteeffameera.',
    userHistorySummary: (params) => {
      const lines = [
        `Seenaa Hayyamaa fi Kaffaltii (Waliigala Hafe: ${params.totalRemaining})`,
      ];
      if (params.transactions.length > 0) {
        lines.push('', 'Sochii Hayyamaa Dhiyoo:');
        for (const t of params.transactions.slice(0, 8)) {
          const sign = t.delta > 0 ? `+${t.delta}` : `${t.delta}`;
          lines.push(`• [${t.type}] ${sign} (${t.date})`);
        }
      }
      if (params.purchases.length > 0) {
        lines.push('', 'Bittaawwan Dhiyoo:');
        for (const p of params.purchases.slice(0, 6)) {
          lines.push(`• ${p.reference}: ${p.packageName} — ${p.amountEtb} ETB [${p.status}]`);
        }
      }
      if (params.submissions.length > 0) {
        lines.push('', 'Kaffaltii Ergame:');
        for (const s of params.submissions.slice(0, 6)) {
          lines.push(
            `• ${s.reference} (TX: ${s.transactionId}): ${s.status}${s.rejectionReason ? ` — ${s.rejectionReason}` : ''}`,
          );
        }
      }
      return lines.join('\n');
    },
    reportChooseCategory: 'Gosa gabaasa keessanii filadhaa:',
    reportAskTargetOrSkip:
      'Yoo jiraate @username fayyadamaa gabaasamu galchaa, ykn Skip tuqaa:',
    reportAskExplanation:
      'Ibsa gabaabaa galchaa (hanga qubee 1500), ykn Skip tuquun ergaa:',
    reportSubmittedNotice: (reportId, category) =>
      `Gabaasni keessan (${category}) haala PENDING tiin ergameera.\nWabii: ${reportId}`,
    contactAdminPrompt:
      'Ergaa gara bulchitoota Pairly erguu barbaaddan barreessaa (ykn /cancel ergaa):',
    contactAdminSubmittedNotice: (reportId) =>
      `Ergaan keessan bulchitoota bira gaʼeera (PENDING).\nWabii: ${reportId}`,
    askBlockTargetUsername:
      '@username fayyadamaa dhorkuu barbaaddan galchaa (ykn /cancel):',
    userBlockedNotice: (displayName, cancelledAssessments) =>
      `${displayName} dhorkameera.${cancelledAssessments > 0 ? ` Qorannoon banaman ${cancelledAssessments} haqamaniiru.` : ''}`,
    askUnblockTargetUsername:
      '@username fayyadamaa hiikuu barbaaddan galchaa (ykn /cancel):',
    userUnblockedNotice: (displayName) => `${displayName} hiikameera.`,
    noBlockedUsersNotice: 'Fayyadamaan dhorkattan hin jiru.',
    blockedUsersHeader: 'Fayyadamtoota dhorkaman:',
    accountInactiveNotice:
      'Herregni keessan kan Pairly hojii irra hin jiru; tajaajila kana fayyadamuu hin dandaʼu. Yoo gargaarsa barbaaddan bulchitoota qunnamaa.',
    assessmentCreatedPendingModeration: (assessmentId, totalCount, customCount) =>
      `Wixineen qorannoo uumameera (${assessmentId}).\nBaayʼina gaaffilee: ${totalCount} (gaaffilee dhuunfaa ${customCount} dabalatee).\nGaaffiin keessan kan dhuunfaa mirkaneessa toʼataa (PENDING) eegaa jira. Erga mirkanaaʼee booda affeerraa erguu dandeessu.`,
    templateMissingTranslationNotice: (targetLangName) =>
      `Hubachiisa: Qindaaʼinni kuufame hiikkaa afaan ${targetLangName} hiriyaa keessaniif barbaachisu hin qabu. Qorannoo uumuu dura amma haa daballu.`,
    btnCancelAssessment: 'Qorannoo haqi',
    assessmentCancelledSelfNotice:
      'Qorannoo hojii irra jiru kana haqaniittu. Hayyamni affeerraan fudhatame booda hin deebiʼu.',
    assessmentCancelledByPartner: (partnerName) =>
      `${partnerName} qorannoo hojii irra ture haqaniiru. Deebiin dabalataa ergamuu hin dandaʼu.`,
    chooseAnonymousChannelPrompt:
      'Chaanaalii Telegram hayyamame kan gabaasa wal-simannaa maqaa dhoksaa itti maxxansan filadhaa:',
    noAnonymousChannelsNotice:
      'Yeroo ammaa chaanaaliin Telegram hayyamame kan hojii irra jiru hin jiru.',
    profileSummary: (params) =>
      [
        'Piroofaayila Keessan kan Pairly:',
        `• Maqaa: ${params.displayName}`,
        `• Afaan: ${params.languageName}`,
        `• Amantaa: ${params.religion}`,
        `• Saala: ${params.gender}`,
        '',
        'Amantaan, saalli fi guyyaan dhalootaa jijjiiruuf hayyama bulchaa barbaadu.',
      ].join('\n'),
    btnEditDisplayName: 'Maqaa mulʼatu gulaali',
    btnChangeLanguage: 'Afaan jijjiiri',
    btnRequestReligionChange: 'Jijjiirama amantaa gaafadhu',
    btnRequestGenderChange: 'Jijjiirama saalaa gaafadhu',
    btnRequestDobChange: 'Sirreeffama guyyaa dhalootaa gaafadhu',
    askNewDisplayName: 'Maqaa mulʼatu haaraa ergaa (qubee 2 hanga 100, ykn /cancel):',
    invalidDisplayNamePrompt:
      'Maaloo maqaa sirrii (qubee 2–100, / tiin hin jalqabne) galchaa.',
    displayNameUpdatedNotice: (displayName) =>
      `Maqaan keessan gara ${displayName} tti haaromfameera.`,
    chooseLanguagePrompt: 'Afaan Pairly filattan filadhaa:',
    languageUpdatedNotice: (languageName) =>
      `Afaan keessan gara ${languageName} tti jijjiirameera.`,
    askNewReligion: 'Amantaa haaraa gaafattan filadhaa (hayyama bulchaa barbaada):',
    askNewGender: 'Saala haaraa gaafattan filadhaa (hayyama bulchaa barbaada):',
    askNewBirthDate:
      'Guyyaa dhalootaa sirrii YYYY-MM-DD galchaa (waggaa 18 ol taʼuu qaba; hayyama bulchaa barbaada):',
    changeRequestSubmittedNotice: (requestId, requestType) =>
      `Gaaffiin jijjiirama ${requestType} keessanii sakattaʼiinsa bulchaaf ergameera (PENDING).\nWabii: ${requestId}`,
    btnPreviewInvitation: 'Dursa ilaali',
    btnSkip: 'Irra darbi',
    btnSkipAndSubmit: 'Irra darbi & Ergi',
    btnBuyPackage: (packageName, priceEtb) => `Biti ${packageName} (${priceEtb} ETB)`,
    btnUnblockUser: (displayName) => `${displayName} hiiki`,
    reportCategoryLabel: (category) => {
      switch (category) {
        case 'INAPPROPRIATE_BEHAVIOR':
          return 'Amala Sirrii Hin Taane';
        case 'SUSPICIOUS_ACCOUNT':
          return 'Herrega Shakkisiisaa';
        case 'MISUSE':
          return 'Fayyadama Badaa';
        case 'INAPPROPRIATE_CUSTOM_QUESTION':
          return 'Gaaffii Dhuunfaa Sirrii Hin Taane';
        case 'PRIVACY_VIOLATION':
          return 'Cabinsa Iccitii';
        default:
          return 'Kan Biraa';
      }
    },
    notifPackageExpiredTitle: 'Paakeejiin Yeroon Irra Darbeera',
    notifPackageExpiredBody: (packageName) =>
      `Paakeejiin keessan ${packageName} yeroon irra darbeera. Haaraa bitachuuf /plans ykn /buy fayyadamaa.`,
    notifMonthlyRenewalTitle: 'Hayyamni Bilisaa Jiʼaa Haaromfameera',
    notifMonthlyRenewalBody: (count, periodEndDate) =>
      `Hayyamni qorannoo bilisaa jiʼaa ${count} hanga ${periodEndDate} tti haaromfameera.`,
    notifAllowanceUsedTitle: 'Hayyamni Fayyadamameera',
    notifAllowanceUsedBody: (allowanceType, remaining) =>
      `Affeerraa keessaniif hayyamni 1 (${allowanceType}) hirʼifameera. Kan hafe: ${remaining}.`,
    notifLowBalanceTitle: 'Hafteen Hayyamaa Xiqqaateera',
    notifLowBalanceBody: (remaining) =>
      `Hayyama qorannoo ${remaining} qofa qabdu. Paakeejii ilaaluuf /plans ykn /buy fayyadamaa.`,
    notifPaymentApprovedTitle: 'Kaffaltiin Mirkanaaʼeera',
    notifPaymentApprovedBody: (packageName, credits, expiryDate) =>
      `Kaffaltiin keessan ${packageName} (${credits} qorannoo) mirkanaaʼeera.${expiryDate ? ` Hanga ${expiryDate} tti tura.` : ''}`,
    notifPaymentRejectedTitle: 'Ragaan Kaffaltii Kuffifameera',
    notifPaymentRejectedBody: (purchaseRef, reason) =>
      `Ragaan kaffaltii ${purchaseRef} kuffifameera: ${reason}. Ragaa sirrii /payment tiin irra deebiʼaa erguu dandeessu.`,
    notifModerationAccountTitle: (status) => `Haala Herregaa: ${status}`,
    notifModerationAccountBody: (status, reason) =>
      status === 'ACTIVE'
        ? 'Herregni keessan Pairly deebiʼee ACTIVE taʼeera.'
        : `Herregni keessan ${status} taʼeera. Sababa: ${reason ?? ''}`,
    notifCustomQuestionModTitle: (decision) => `Gaaffii Dhuunfaa: ${decision}`,
    notifCustomQuestionModBody: (decision, reason) =>
      `Gaaffiin dhuunfaa keessan toʼataadhaan ${decision} jedhameera.${reason ? ` Sababa: ${reason}` : ''}`,
    notifReportUpdatedTitle: (status) => `Gabaasni ${status}`,
    notifReportUpdatedBody: (status, reason) =>
      `Gabaasni keessan amma ${status} taʼeera.${reason ? ` Yaada: ${reason}` : ''}`,
    notifInvitationExpiryReminder: (hoursLeft) =>
      `Yaadachiisa: Affeerraan Pairly eegaa jiru saʼaatii ~${hoursLeft} keessatti yeroon irra darba.`,
    notifAssessmentTimeoutCreator:
      'Qorannoon hojii irra ture hundi xumuruu dura yeroon irra darbeera. Hayyamni hin deebiʼu.',
    notifAssessmentTimeoutPartner:
      'Qorannoon hojii irra ture xumuramuu dura yeroon irra darbuun EXPIRED taʼeera.',
    receiverOnlyAssessmentNotice:
      'Qorannoo Wal Baruu keessatti deebii kennuun hirmaataa affeerame qofaaf hayyamama.',
    assessmentTypeLabel: (assessmentType) => {
      switch (assessmentType) {
        case 'GIRLFRIEND_BOYFRIEND':
          return 'Jaalalleewan (GF/BF)';
        case 'GETTING_TO_KNOW_EACH_OTHER':
          return 'Wal Baruu';
        default:
          return 'Hiriyaa / Abbaa Manaa fi Haadha Manaa';
      }
    },
    btnTypePartners: 'Gosa: Hiriyaa (Partners)',
    btnTypeGirlfriendBoyfriend: 'Gosa: Jaalalleewan',
    btnTypeGettingToKnow: 'Gosa: Wal Baruu',
    btnAddAssessmentNotes: 'Qajeelfama dabalataa dabali (dirqii miti)',
    askAssessmentNotesPrompt:
      'Qajeelfama dabalataa qorannoo kanaaf qofa taʼe ergaa (hanga qubee 1000). Piroofaayila keessan hin jijjiiru:',
    assessmentNotesSavedNotice:
      'Qajeelfamni qorannoo kanaa olkaaʼameera (piroofaayilli keessan hin jijjiiramne).',
    btnEditAiProfile: 'Piroofaayila AI Gulaali',
    askAiPersonalSummary:
      'Tarkaanfii 1/4 — Ibsa dhuunfaa gabaabaa waaʼee keessanii ergaa (qubee 3–1000):',
    askAiPersonalityTraits:
      'Tarkaanfii 2/4 — Amala keessan ijoo ibsaa (qubee 3–1000):',
    askAiValuesAndPriorities:
      'Tarkaanfii 3/4 — Gatiilee fi dursa jireenya keessanii qoodaa (qubee 3–1000):',
    askAiRelationshipExpectations:
      'Tarkaanfii 4/4 — Eegumsa hariiroo irraa qabdan ibsaa (qubee 3–1000):',
    aiProfileInputTooShort:
      'Maaloo qubee 3 hanga 1000 gidduutti galchaa (/ tiin hin jalqabne).',
    aiProfileSavedNotice:
      'Piroofaayilli dhuunfaa keessan kan AI olkaaʼameera, guutamuu isaas mirkanaaʼeera!',
    aiProfileStatusLine: (isCompleted) =>
      `• Piroofaayila AI: ${isCompleted ? 'Guutameera' : 'Hin guutamne'}`,
    creatorProfileIncompleteNotice:
      'Qorannoo kana uumuun dura maaloo /profile irratti piroofaayila AI keessan guutaa.',
    partnerProfileIncompleteNotice:
      'Hirmaataan affeerame dura /profile irratti piroofaayila AI isaanii guutuu qabu.',
    btnModePregenerated: 'Kuusaa Duraan Qophaaʼe',
    btnModePersonalizedAi: 'AI Dhuunfaa',
    btnSelectCategories: 'Gosa Gaaffii Filadhu',
    btnCategoriesDone: 'Filannoo Gosa Gaaffii Xumuri',
    askSelectCategories: (selectedCount) =>
      `Maaloo yoo xiqqaate gosa gaaffii tokko filadhaa (ammatti filatame: ${selectedCount}):`,
    noActiveCategoriesNotice:
      'Ammatti gosti gaaffii hojjetaa taʼe bulchitootaan hin qophaaʼin jira.',
    generationModeSelectedNotice: (mode) =>
      mode === 'PERSONALIZED_AI'
        ? 'Maddi gaaffii gara AI Dhuunfaatti (piroofaayiloota irratti hundaaʼuun qorannoo kanaaf qofa kan uumamu) jijjiirameera.'
        : 'Maddi gaaffii gara Kuusaa Gaaffii Waliigalaatti (gaaffilee mirkanaaʼan) jijjiirameera.',
    personalizedModerationBlockedNotice:
      'Gaaffileen AI dhuunfaa uumaman sakattaʼiinsa eeggachaa jiru; amma affeerraa erguun hin dandaʼamu.',
    personalizedAiUnavailableNotice:
      'Tajaajilli AI dhuunfaa ammatti hin hojjetu ykn bulchitootaan hin qindaaʼin jira.',
    languageTemporarilyUnavailable: (languageLabel) =>
      `Afaan ${languageLabel} yeroodhaaf hin argamu. Maaloo afaan hojjetu kan biroo filadhaa.`,
    multiSelectPromptHint:
      'Filannoo tokko ykn isaa ol filadhaa, sana booda Xumuri / Itti Fufi tuqaa:',
    multiSelectSelectAtLeastOne:
      'Maaloo osoo hin itti fufin dura yoo xiqqaate filannoo tokko filadhaa.',
    btnDoneSelectingOptions: 'Xumuri / Gaaffii Itti Aanu',
    btnRegenerateQuestions: 'Gaaffilee Haaraa Deebisi',
    questionsRegeneratedSummary: (questionCount, previewLines) =>
      [
        `Tuutni gaaffilee haaraan qophaaʼeera (gaaffilee ${questionCount}):`,
        ...previewLines.map((line, i) => `${i + 1}. ${line}`),
        '',
        'Affeerraa osoo hin ergin dura yeroo barbaaddan "Gaaffilee Haaraa Deebisi" tuquu dandeessu, ykn gadiin affeerraa ergaa.',
      ].join('\n'),
    btnPlaySoloGames: '🎮 Taphoota Kophaa Taphadhaa',
    soloMenuTitle:
      'PAIRLY — Maal taphachuu barbaaddu?\n\nYeroo barbaaddanitti kophaa keessan tapha gammachuu taphadhaa — hiriyaan hin barbaachisu:',
    btnSoloQuickFire: '⚡ Quick Fire (Ariifataa)',
    btnSoloWouldYouRather: '🤔 Kam Filatta?',
    btnSoloDailyQuestion: '🌟 Gaaffii Guyyaa',
    btnSoloHistory: '📚 Seenaa Taphaa Koo',
    btnSoloPlayTogetherSoon: '👥 Waliin Taphadhaa — Dhiyootti',
    soloPlayTogetherComingSoon:
      '👥 Waliin Taphadhaa dhiyootti ni dhufa! Ammaaf taphoota Quick Fire, Kam Filatta?, fi Gaaffii Guyyaa kophaa keessan itti gammadaa.',
    soloGameLabelQuickFire: 'Quick Fire',
    soloGameLabelWouldYouRather: 'Kam Filatta?',
    soloGameLabelDailyQuestion: 'Gaaffii Guyyaa',
    soloNoQuestionsInLanguage: (gameLabel, languageLabel) =>
      `Yeroo ammaa taphni ${gameLabel} gaaffilee mirkanaaʼan Afaan ${languageLabel} tiin qophaaʼan hin qabu. Ajaja /language fayyadamuun afaan jijjiiruu ykn tapha biraa yaaluu dandeessu.`,
    soloQuickFireResumedNotice:
      'Tapha Quick Fire duraan hin xumuramne bakka dhaabdan irraa itti fufaa jirtu!',
    soloQuickFireStartedNotice: (totalQuestions, timerSeconds) =>
      `⚡ Taphni Quick Fire jalqabeera! Gaaffilee ariifatoo ${totalQuestions} (tokkoon tokkoon ~sekondii ${timerSeconds}). Deebii keessan barreeffamaan ergaa ykn Irra Darbi tuqaa.`,
    soloQuickFirePrompt: (index, total, questionText, remainingSeconds) =>
      [
        `⚡ Gaaffii ${index}/${total} (sekondiin ${remainingSeconds} hafeera)`,
        '',
        questionText,
        '',
        'Deebii gabaabaa barreessaa ergaa ykn Irra Darbi tuqaa:',
      ].join('\n'),
    soloQuickFireTimedOutNotice:
      '⏰ Yeroon gaaffii sanaa dhumeera! Gara gaaffii itti aanutti darbaa jirra.',
    soloQuickFireSavedNotice: '⚡ Galmaaʼeera!',
    soloQuickFireAlreadyProcessedNotice:
      'Gaaffiin sun duraan deebifameera, irra darbameera, ykn yeroon isaa dhumeera — haala haaraa mulʼisaa jirra.',
    soloQuickFirePlayfulNotes: [
      'Deebii ariifataa fi onnee qabu — yaada baayʼee osoo hin dheeressin!',
      'Ariifataa fi qajeelaa — anniisaa bareedaa akkanaa itti fufaa!',
      'Akka ogeessaatti gaaffilee hunda irraan darbaa jirtu.',
    ],
    soloQuickFireSummary: (summary, playfulNote) =>
      [
        '⚡ Quick Fire Xumurameera!',
        '',
        `• Gaaffilee: ${summary.totalQuestions}`,
        `• Kan deebifaman: ${summary.answeredCount}`,
        `• Kan irra darbaman: ${summary.skippedCount}`,
        `• Kan yeroon irra darbe: ${summary.timedOutCount}`,
        '',
        playfulNote,
      ].join('\n'),
    soloWouldYouRatherPrompt: (roundNumber, questionText) =>
      [
        `🤔 Kam Filatta? — Marsaa ${roundNumber}`,
        '',
        questionText,
        '',
        'Gadii filannoo tokko tuqaa ykn Irra Darbi tuqaa:',
      ].join('\n'),
    soloWouldYouRatherReactions: [
      'Filannoo jabaa dha! Murtoo keessaniif ulfina.',
      'Osoo hin shakkiniin filattan — kun amaloota keessan agarsiisa!',
      'Filannoo bashannansiisaa fi ajaaʼibaa dha.',
      'Dhugaa dubbachuuf filannoo gaarii dha!',
    ],
    soloWouldYouRatherChosen: (choiceLabel, reaction) =>
      `✅ Kan filattan: ${choiceLabel}\n\n${reaction}`,
    soloWouldYouRatherExhausted: (answeredCount) =>
      `🎉 Gaaffilee Kam Filatta? marsaa kanaa hunda xumurtaniittu (marsaa kana keessatti filannoowwan ${answeredCount} kuufamaniiru)!`,
    btnSoloPlayAgain: '🔄 Irra Deebiʼii Taphadhu',
    btnSoloViewAnswers: '👀 Deebiiwwan Koo Ilaali',
    btnSoloBackToMenu: '🎮 Menuu Tapha Kophaa',
    btnSoloSkip: '⏭ Gaaffii Irra Darbi',
    btnSoloNextQuestion: '➡️ Gaaffii Itti Aanu',
    soloDailyQuestionPrompt: (dateKey, questionText) =>
      [
        `🌟 Gaaffii Guyyaa Harʼaa (${dateKey})`,
        '',
        questionText,
        '',
        'Deebii keessan guyyaa harʼaa barreessuuf gadii tuqaa:',
      ].join('\n'),
    soloDailyQuestionAlreadyAnswered: (dateKey, questionText, savedAnswer) =>
      [
        `🌟 Gaaffii Guyyaa (${dateKey}) — Duraan Deebifameera`,
        '',
        `Gaaffii: ${questionText}`,
        `Deebii keessan kuufame: ${savedAnswer}`,
        '',
        'Gaaffii Guyyaa haaraaf boru deebiʼaa!',
      ].join('\n'),
    btnSoloAnswerDailyQuestion: '✍️ Gaaffii Harʼaa Deebisi',
    soloDailyAnswerAskText: (questionText) =>
      [
        '🌟 Deebii Gaaffii Guyyaa harʼaa keessan barreessaa:',
        '',
        questionText,
        '',
        'Deebii keessan ergaa barreeffamaan ergaa (ykn /cancel tuqaa haqaa).',
      ].join('\n'),
    soloDailyAnswerSaved: (dateKey, textAnswer) =>
      `🌟 Guyyaa ${dateKey} tiif kuufameera!\n\nDeebii keessan: ${textAnswer}`,
    soloDailyAnswerMismatch:
      'Gaaffiin Guyyaa sun yeroon isaa darbeera ykn gara guyyaa haaraatti jijjiirameera. Gaaffii Guyyaa harʼaa banaa jirra...',
    soloTextAnswerRequired:
      'Maaloo deebii barreeffamaa duwwaa hin taane ergaa (hanga qubee 500, / tiin kan hin jalqabne).',
    soloHistoryHeader:
      '📚 Seenaa Tapha Kophaa Keessanii\n\nDeebiiwwan kuufaman ilaaluuf ykn seenaa keessan keessaa haquuf marsaa tokko gadii filadhaa:',
    soloHistoryEmpty:
      '📚 Hanga ammaatti seenaa Tapha Kophaa kuufame hin qabdan. Jalqabuuf tapha gadii tokko tuqaa!',
    btnSoloViewDailyHistory: '🌟 Kuusaa Gaaffii Guyyaa',
    soloDailyHistoryHeader: '🌟 Deebiiwwan Gaaffii Guyyaa Keessan Kuufaman:',
    soloDailyHistoryEmpty:
      'Hanga ammaatti Gaaffii Guyyaa tokkoyyuu hin deebisne.',
    soloSessionDetailHeader: (gameLabel, statusLabel, dateText) =>
      `📚 ${gameLabel} (${statusLabel}) — ${dateText}`,
    btnSoloDeleteSession: '🗑 Marsaa Kana Haqi',
    soloSessionDeletedNotice:
      'Marsaan kun seenaa keessan keessaa haqameera.',
    soloSessionStatusCompleted: 'Xumurameera',
    soloSessionStatusInProgress: 'Itti Fufaa Jira',
    soloSessionStatusAbandoned: 'Addaan Citeera',
    soloAnswerStatusAnswered: 'Deebifameera',
    soloAnswerStatusSkipped: 'Irra Darbameera',
    soloAnswerStatusTimedOut: 'Yeroon Darbeera',
  },
  [Language.AMHARIC]: {
    languageName: 'አማርኛ',
    religionMuslim: 'ሙስሊም',
    religionChristian: 'ክርስቲያን',
    genderMale: 'ወንድ',
    genderFemale: 'ሴት',
    askDisplayName:
      'እባክዎ የሚታይ ስምዎን (Display Name) ያስገቡ (ከ2 እስከ 100 ፊደላት)።',
    invalidDisplayName:
      'እባክዎ ከ2 እስከ 100 ፊደላት ያለው ትክክለኛ ስም ያስገቡ (ትዕዛዞችን እንደ ስም መጠቀም አይቻልም)።',
    askReligion: 'እባክዎ ሃይማኖትዎን ይምረጡ፦',
    askGender: 'እባክዎ ጾታዎን ይምረጡ፦',
    askDateOfBirth:
      'እባክዎ የልደት ቀንዎን በ YYYY-MM-DD ቅርጸት ያስገቡ (ለምሳሌ፦ 1998-05-20)።\n\nለመመዝገብ ቢያንስ 18 ዓመት መሆን አለብዎት። የልደት ቀንዎ በሚስጥር ይጠበቃል።',
    invalidDateFormat:
      'ያስገቡት ቀን ትክክለኛ አይደለም። እባክዎ የልደት ቀንዎን በ YYYY-MM-DD ቅርጸት ያስገቡ (ለምሳሌ፦ 1998-05-20)።',
    futureDateError:
      'የልደት ቀን የወደፊት ቀን ሊሆን አይችልም። እባክዎ ትክክለኛ ቀን በ YYYY-MM-DD ቅርጸት ያስገቡ።',
    underAgeError:
      'በPairly ለመመዝገብ ቢያንስ 18 ዓመት ሊሞላዎት ይገባል። እባክዎ ትክክለኛ የልደት ቀን በ YYYY-MM-DD ቅርጸት ያስገቡ።',
    resumingRegistration: (stepLabel: string) =>
      `እንኳን በደህና ተመለሱ! ያልተጠናቀቀ ምዝገባ አለዎት። ከዚህ ደረጃ እንቀጥል፦ ${stepLabel}።`,
    registrationComplete: (displayName: string) =>
      [
        `ምዝገባዎ በተሳካ ሁኔታ ተጠናቋል! ወደ Pairly እንኳን በደህና መጡ፣ ${displayName}።`,
        '',
        'ዋና ሜኑ፦',
        'ሁሉንም የPairly ትዕዛዞች ለማግኘት ከታች በግራ በኩል ያለውን የTelegram Menu ቁልፍ ይጫኑ ወይም ከእነዚህ ይጀምሩ፦',
        '• /new_assessment — አዲስ የግምገማ ጥያቄ ለመፍጠር',
        '• /invitations — ግብዣዎችን ለመላክ እና ለማስተዳደር',
        '• /assessments — ግምገማዎችን ለመመለስ እና ውጤት ለማየት',
        '• /profile — መገለጫዎን እና የAI መረጃዎን ለማየት እና ለማዘመን',
        '• /language — የቦቱን ቋንቋ ለመቀየር',
        '• /plans — የግምገማ ጥቅሎችን ለማየት',
        '• /help — ሙሉ እገዛ ለማየት',
      ].join('\n'),
    welcomeBack: (displayName: string) =>
      [
        `እንኳን በደህና ተመለሱ፣ ${displayName}! ቀድመው በPairly ተመዝግበዋል።`,
        '',
        'ዋና ሜኑ፦',
        'ሁሉንም የPairly ትዕዛዞች ለማግኘት ከታች በግራ በኩል ያለውን የTelegram Menu ቁልፍ ይጫኑ ወይም ከእነዚህ ይጀምሩ፦',
        '• /new_assessment — አዲስ የግምገማ ጥያቄ ለመፍጠር',
        '• /invitations — ግብዣዎችን ለመላክ እና ለማስተዳደር',
        '• /assessments — ግምገማዎችን ለመመለስ እና ውጤት ለማየት',
        '• /profile — መገለጫዎን እና የAI መረጃዎን ለማየት እና ለማዘመን',
        '• /language — የቦቱን ቋንቋ ለመቀየር',
        '• /plans — የግምገማ ጥቅሎችን ለማየት',
        '• /help — ሙሉ እገዛ ለማየት',
      ].join('\n'),
    helpText: [
      'የPairly ቦት እገዛ',
      '',
      'ጠቃሚ ምክር፦ ሁሉንም ትዕዛዞች በፍጥነት ለማየት ከታች በግራ በኩል ያለውን የTelegram Menu ቁልፍ ይጫኑ።',
      '',
      'በአሁኑ ጊዜ ያሉ ትዕዛዞች፦',
      '/start — መለያ ለመመዝገብ፣ ያልተጠናቀቀ ምዝገባ ለመቀጠል ወይም ዋናውን ሜኑ ለመክፈት',
      '/new_assessment — አዲስ የግምገማ ረቂቅ ለመፍጠር',
      '/invitations — ግብዣዎችን ለመላክ፣ ለማየት ወይም ለመሰረዝ',
      '/assessments — የACTIVE ግምገማዎችን ለመመለስ፣ ውጤት ለማየት ወይም ቅጂዎን ለመሰረዝ',
      '/profile — መገለጫዎን፣ የAI መረጃዎን እና የለውጥ ጥያቄዎችን ለማስተዳደር',
      '/language — የቦቱን ተመራጭ ቋንቋ ለመቀየር',
      '/myplan — ቀሪ የግምገማ ፈቃዶችዎን እና ንቁ ጥቅሎችን (Packages) ለማየት',
      '/plans — በETB የሚገኙ የግምገማ ጥቅሎችን ለማየት',
      '/buy — አዲስ የጥቅል ግዢ ለመጀመር',
      '/payment — የክፍያ Transaction ID እና ደረሰኝ ማስረጃ ለመላክ',
      '/history — የፈቃድ፣ የግዢ እና የክፍያ ታሪክዎን ለማየት',
      '/report — ተገቢ ያልሆነ ባህሪን ወይም የግል ጥያቄን ሪፖርት ለማድረግ',
      '/contactadmin — ለPairly አስተዳዳሪዎች መልዕክት ለመላክ',
      '/block — ሌላ ተጠቃሚን ለማገድ (block)',
      '/unblock — የታገደ ተጠቃሚን እገዳ ለማንሳት (unblock)',
      '/blocked — ያገዷቸውን ተጠቃሚዎች ለማየት',
      '/auth — ለAPI አንድ ጊዜ ብቻ የሚያገለግል የማረጋገጫ ኮድ ለማግኘት',
      '/templates — የተቀመጡ የግል ጥያቄ አብነቶችን (Templates) ለማየት እና ለመጠቀም',
      '/cancel — በሂደት ላይ ያለውን ተግባር ለመሰረዝ',
      '/help — ይህን የእገዛ መልዕክት ለማሳየት',
      '',
      'ማሳሰቢያ፦',
      '• ለመመዝገብ ቢያንስ 18 ዓመት መሆን አለብዎት።',
      '• የልደት ቀንዎ በሚስጥር ይጠበቃል።',
      '• ከተመዘገቡ በኋላ ሃይማኖት፣ ጾታ ወይም የልደት ቀን መቀየር የአስተዳዳሪ ማረጋገጫ ይፈልጋል።',
    ].join('\n'),
    unexpectedMessageWhileRegistering: (step: RegistrationStep) => {
      if (step === RegistrationStep.LANGUAGE) {
        return 'እባክዎ ከላይ ያሉትን ቁልፎች በመጠቀም ቋንቋ ይምረጡ።';
      }
      if (step === RegistrationStep.RELIGION) {
        return 'እባክዎ ከላይ ያሉትን ቁልፎች በመጠቀም ሃይማኖትዎን ይምረጡ።';
      }
      if (step === RegistrationStep.GENDER) {
        return 'እባክዎ ከላይ ያሉትን ቁልፎች በመጠቀም ጾታዎን ይምረጡ።';
      }
      if (step === RegistrationStep.DISPLAY_NAME) {
        return 'እባክዎ የሚታይ ስምዎን በጽሑፍ መልዕክት ይላኩ (ከ2 እስከ 100 ፊደላት)።';
      }
      return 'እባክዎ የልደት ቀንዎን በ YYYY-MM-DD ቅርጸት ያስገቡ (ለምሳሌ፦ 1998-05-20)።';
    },
    unexpectedMessageWhenRegistered:
      'አዲስ ግምገማ ለመጀመር /new_assessment፣ አብነቶችን ለማየት /templates ወይም ለእገዛ /help ይላኩ።',
    useStartFirst: 'Pairlyን መጠቀም ለመጀመር እባክዎ /start ይላኩ።',
    genericError: 'ጥያቄዎን በማስተናገድ ላይ ስህተት ተፈጥሯል። እባክዎ እንደገና ይሞክሩ።',
    stepLabels: {
      [RegistrationStep.LANGUAGE]: 'ተመራጭ ቋንቋ',
      [RegistrationStep.DISPLAY_NAME]: 'የሚታይ ስም',
      [RegistrationStep.RELIGION]: 'ሃይማኖት',
      [RegistrationStep.GENDER]: 'ጾታ',
      [RegistrationStep.DATE_OF_BIRTH]: 'የልደት ቀን',
    },
    askPartnerUsername:
      'እባክዎ የአጋርዎን የTelegram መለያ ስም (@username) ያስገቡ።',
    partnerNotFound:
      'በዚህ የTelegram መለያ ስም የተመዘገበ የPairly ተጠቃሚ አልተገኘም። እባክዎ አረጋግጠው እንደገና ይሞክሩ።',
    partnerSameUser:
      'ከራስዎ ጋር ግምገማ መፍጠር አይችሉም። እባክዎ የሌላ የተመዘገበ ተጠቃሚ ስም ያስገቡ።',
    partnerSameGender:
      'የተመሳሳይ ጾታ ጥምረት አይፈቀድም (ወንድ እና ሴት ብቻ)።',
    partnerUnderAgeOrInactive:
      'የተመረጠው አጋር መለያ ብቁ አይደለም (ንቁ እና ቢያንስ 18 ዓመት መሆን አለበት)።',
    partnerBlocked:
      'ባለው እገዳ ምክንያት ከዚህ ተጠቃሚ ጋር ግምገማ መፍጠር አይችሉም።',
    askQuestionQuantity: 'እባክዎ የመደበኛ ጥያቄዎችን ብዛት ይምረጡ፦',
    quantityConfigUnavailable:
      'የጥያቄ ብዛቶች በአሁኑ ጊዜ በአስተዳዳሪዎች አልተዋቀሩም። እባክዎ ቆይተው ይሞክሩ።',
    askCustomOrConfirm: (count: number, customCount: number) =>
      `የተመረጡ መደበኛ ጥያቄዎች፦ ${count}\nየተጨመሩ የግል ጥያቄዎች፦ ${customCount}/3\n\nከታች ያለውን ምርጫ ይምረጡ፦`,
    askCustomQuestionText: (slotNumber: number) =>
      `የግል ጥያቄ #${slotNumber} ጽሑፍ ያስገቡ፦`,
    askCustomQuestionOptions:
      'ቢያንስ 2 የመልስ አማራጮችን በአዲስ መስመር ወይም በኮማ (,) በመለየት ያስገቡ፦',
    invalidCustomQuestionOptions:
      'እባክዎ ከ2 እስከ 10 የማይባድሉ የመልስ አማራጮችን በአዲስ መስመር ወይም በኮማ በመለየት ያስገቡ።',
    askTemplateName:
      'ለአብነትዎ (Template) ስም ያስገቡ (ከ2 እስከ 100 ፊደላት)፦',
    invalidTemplateName:
      'እባክዎ ከ2 እስከ 100 ፊደላት ያለው ትክክለኛ የአብነት ስም ያስገቡ።',
    assessmentCreatedSummary: (
      assessmentId: string,
      questionCount: number,
      customCount: number,
    ) =>
      `የግምገማ ረቂቅ ተፈጥሯል!\nመለያ፦ ${assessmentId}\nመደበኛ ጥያቄዎች፦ ${questionCount}\nየግል ጥያቄዎች፦ ${customCount}\nሁኔታ፦ DRAFT`,
    assessmentCreationCancelled: 'የግምገማ ፈጠራ ተሰርዟል።',
    noSavedTemplates: 'እስካሁን የተቀመጡ አብነቶች የሉዎትም።',
    savedTemplatesHeader: 'የተቀመጡ አብነቶችዎ፦',
    templateDeleted: 'አብነቱ ተሰርዟል። ከእሱ የተፈጠሩ ግምገማዎች እንደተጠበቁ ይቆያሉ።',
    templateNotFoundOrForbidden: 'አብነቱ አልተገኘም ወይም የመድረስ ፈቃድ የለዎትም።',
    btnAddCustomQuestion: 'የግል ጥያቄ ጨምር',
    btnSaveTemplateAndCreate: 'እንደ አብነት አስቀምጥና ፍጠር',
    btnCreateAssessment: 'የግምገማ ረቂቅ ፍጠር',
    btnCancel: 'ሰርዝ',
    btnUseTemplate: 'ተጠቀም',
    btnDeleteTemplate: 'ሰርዝ',
    askCustomQuestionTranslation: (slotNumber: number, targetLanguageName: string) =>
      `አጋርዎ ${targetLanguageName}ን መርጠዋል። እባክዎ የግል ጥያቄ #${slotNumber}ን በ${targetLanguageName} ተርጉመው ያስገቡ፦`,
    askCustomOptionTranslations: (optionCount: number, targetLanguageName: string) =>
      `እባክዎ የ${optionCount}ቱን የመልስ አማራጮች ትርጉም በ${targetLanguageName} በተመሳሳይ ቅደም ተከተል በአዲስ መስመር ወይም በኮማ ለይተው ያስገቡ፦`,
    invalidCustomOptionTranslationCount: (expectedCount: number) =>
      `እባክዎ በትክክል ${expectedCount} የማይባድሉ የተተረጎሙ የመልስ አማራጮችን በአዲስ መስመር ወይም በኮማ ለይተው ያስገቡ።`,
    missingCustomQuestionTranslation: (slotNumber: number, languageName: string) =>
      `የግል ጥያቄ #${slotNumber} በ${languageName} አስፈላጊው ትርጉም ይጎድለዋል። እባክዎ ሁሉንም አስፈላጊ ትርጉሞች ያቅርቡ።`,
    missingCustomOptionTranslation: (
      slotNumber: number,
      optionOrder: number,
      languageName: string,
    ) =>
      `የግል ጥያቄ #${slotNumber} የመልስ አማራጭ #${optionOrder} በ${languageName} አስፈላጊው ትርጉም ይጎድለዋል።`,
    btnSendUsernameInvitation: 'በTelegram መለያ ስም ላክ',
    btnCreateShareableLink: 'ሊጋራ የሚችል አገናኝ ፍጠር',
    btnAcceptInvitation: 'ግብዣውን ተቀበል',
    btnDeclineInvitation: 'ግብዣውን ውድቅ አድርግ',
    btnRevokeInvitation: 'ግብዣውን ሰርዝ',
    btnSkipMessage: 'የግል መልዕክት እለፍ',
    askInvitationPersonalMessage: (maxLength: number) =>
      `ለአጋርዎ አማራጭ የግል መልዕክት ያስገቡ (ቢበዛ ${maxLength} ፊደላት)፣ ወይም «የግል መልዕክት እለፍ» የሚለውን ይጫኑ፦`,
    invitationMessageTooLong: (maxLength: number) =>
      `የግል መልዕክትዎ በጣም ረጅም ነው። እባክዎ ከ${maxLength} ፊደላት ባልበለጠ ይጻፉት።`,
    invitationSettingMissing:
      'የግብዣ ቅንብሮች ገና በአስተዳዳሪዎች አልተዋቀሩም። እባክዎ ቆይተው እንደገና ይሞክሩ።',
    invitationCreatedWithLink: (linkOrToken: string, expiresAtIso: string) =>
      `ሊጋራ የሚችል ግብዣ ተፈጥሯል!\n\nLink / Token: ${linkOrToken}\nየሚያበቃበት ጊዜ፦ ${expiresAtIso}\n\nይህን ግብዣ መቀበል የሚችለው የታሰበው ተቀባይ ብቻ ነው።`,
    invitationSentToUsername: (username: string, expiresAtIso: string) =>
      `ግብዣው ወደ @${username} ተልኳል።\nየሚያበቃበት ጊዜ፦ ${expiresAtIso}`,
    invitationPreviewCard: (preview) => {
      const lines = [
        'የግምገማ ግብዣ ቅድመ እይታ',
        '',
        `ከ፦ ${preview.creatorDisplayName}`,
        `ጾታ፦ ${preview.creatorGender}`,
        `ሃይማኖት፦ ${preview.creatorReligion}`,
        `ጠቅላላ ጥያቄዎች፦ ${preview.totalQuestionCount}`,
        `ግምታዊ የማጠናቀቂያ ጊዜ፦ ~${preview.estimatedCompletionMinutes} ደቂቃ`,
        `የሚያበቃበት ጊዜ፦ ${preview.expiresAtIso}`,
      ];
      if (preview.personalMessage) {
        lines.push('', `የግል መልዕክት፦ "${preview.personalMessage}"`);
      }
      return lines.join('\n');
    },
    invitationRecipientAlert: (creatorDisplayName: string) =>
      `ከ${creatorDisplayName} አዲስ የPairly ግምገማ ግብዣ ደርሶዎታል። ለማየት ወይም ምላሽ ለመስጠት ከታች ያሉትን ቁልፎች ይጠቀሙ።`,
    invitationAcceptedCreator: (partnerDisplayName: string) =>
      `${partnerDisplayName} የግምገማ ግብዣዎን ተቀብለዋል። ግምገማዎ አሁን ACTIVE ሆኗል።`,
    invitationAcceptedCreatorReceiverOnly: (partnerDisplayName: string) =>
      `${partnerDisplayName} የ"መተዋወቂያ" ግምገማ ግብዣዎን ተቀብለዋል። ይህን ግምገማ የሚመልሱት ${partnerDisplayName} ብቻ ናቸው፤ ሲጠናቀቅ ይነገርዎታል።`,
    invitationAcceptedRecipient: (creatorDisplayName: string) =>
      `የ${creatorDisplayName}ን የግምገማ ግብዣ ተቀብለዋል። ግምገማው አሁን ACTIVE ሆኗል።`,
    invitationDeclinedCreator:
      'የግምገማ ግብዣዎ ውድቅ ተደርጓል። ቆይተው እንደገና ለመሞከር አዲስ ግምገማ ይፍጠሩ።',
    invitationDeclinedRecipient:
      'የግምገማ ግብዣውን ውድቅ አድርገዋል። ግምገማው ተሰርዟል።',
    invitationRevokedCreator:
      'ግብዣውን ሰርዘዋል። የግብዣ አገናኙ ልክ ያልሆነ ሲሆን ግምገማውም ተሰርዟል።',
    invitationRevokedRecipient:
      'ወደ እርስዎ ተልኮ የነበረ የግምገማ ግብዣ በፈጣሪው ተሰርዟል እና ከእንግዲህ አይሰራም።',
    invitationExpiredCreator:
      'የግምገማ ግብዣዎ ተቀባይነት ከማግኘቱ በፊት ጊዜው አልፏል። ግምገማው አሁን EXPIRED ተብሎ ተመዝግቧል።',
    invitationExpiredRecipient:
      'ወደ እርስዎ ተልኮ የነበረ የግምገማ ግብዣ ጊዜው አልፏል እና ከእንግዲህ መቀበል አይቻልም።',
    invitationInvalidOrUsed:
      'ይህ ግብዣ ልክ ያልሆነ፣ ቀድሞ ጥቅም ላይ የዋለ፣ የተሰረዘ ወይም ጊዜው ያለፈበት ነው።',
    invitationWrongRecipient:
      'ይህን ግብዣ መክፈት ወይም መቀበል የሚችለው የታሰበው የTelegram መለያ ብቻ ነው።',
    invitationSelfAcceptError: 'የራስዎን ግብዣ መቀበል ወይም ውድቅ ማድረግ አይችሉም።',
    invitationAccountChangedInvalid:
      'የታሰበው ተቀባይ የTelegram መለያውን ስለቀየረ ይህ ግብዣ ከእንግዲህ አይሰራም። አዲስ ግምገማ እና ግብዣ ያስፈልጋል።',
    invitationRegisterFirst:
      'ግብዣ ከመክፈትዎ በፊት እባክዎ መጀመሪያ /start በመላክ የPairly ምዝገባዎን ያጠናቅቁ።',
    noPendingInvitationsOrDrafts:
      'በመጠባበቅ ላይ ያሉ ግብዣዎች ወይም ግብዣ የሚጠብቁ DRAFT ግምገማዎች የሉዎትም።',
    pendingInvitationsHeader: 'በመጠባበቅ ላይ ያሉ ግብዣዎችዎ፦',
    draftAssessmentsReadyHeader: 'ግብዣ ለመላክ ዝግጁ የሆኑ DRAFT ግምገማዎች፦',
    btnStartAnswering: 'መመለስ ጀምር',
    btnConfirmSubmission: 'ማስገባትን አረጋግጥ',
    btnSubmissionStatus: 'የማስገባት ሁኔታ',
    btnViewResults: 'ውጤቶችን እይ',
    btnRevealMyAnswers: 'መልሶቼን ለአጋሬ አሳይ',
    btnKeepAnswersPrivate: 'መልሶቼን በሚስጥር አቆይ',
    btnViewPartnerAnswers: 'የአጋር መልሶችን እይ',
    btnRequestAnonymousReport: 'ስም-አልባ ሪፖርት ጠይቅ',
    btnDeleteAssessmentCopy: 'የእኔን ቅጂ ሰርዝ',
    noAssessmentsFound: 'እስካሁን ምንም ግምገማዎች የሉዎትም።',
    yourAssessmentsHeader: 'ግምገማዎችዎ፦',
    answeringQuestionPrompt: (index, total, text, helpText) => {
      const lines = [`ጥያቄ ${index} ከ ${total}፦`, '', text];
      if (helpText) {
        lines.push('', helpText);
      }
      return lines.join('\n');
    },
    answeringConfirmPrompt: (count) =>
      `ለሁሉም ${count} ጥያቄዎች መልሶችን መርጠዋል። መልሶችዎን ለማጠናቀቅ የማረጋገጫ ቁልፉን ይጫኑ።`,
    answeringAlreadySubmitted:
      'ለዚህ ግምገማ መልሶችዎን ቀድመው አስገብተው አጠናቀዋል።',
    answeringCompletedWaitingPartner: (answeredCount, totalQuestions) =>
      `መልሶችዎ ገብተዋል (${answeredCount}/${totalQuestions})። ሌላው ተሳታፊ እስኪያጠናቅቅ በመጠባበቅ ላይ ነው።`,
    assessmentCompletedNotification:
      'ሁለቱም ተሳታፊዎች ሁሉንም መልሶች አስገብተዋል። ግምገማዎ አሁን COMPLETED ሆኗል፤ ውጤቶችም ዝግጁ ናቸው!',
    submissionStatusSummary: (params) =>
      [
        `የግምገማ ሁኔታ፦ ${params.assessmentStatus}`,
        `የእርስዎ ሁኔታ፦ ${params.participantStatus}`,
        `የተመለሱ ጥያቄዎች፦ ${params.answeredCount}/${params.totalQuestions}`,
      ].join('\n'),
    resultsSummaryMessage: (params) => {
      if (params.assessmentType === 'GETTING_TO_KNOW_EACH_OTHER') {
        const receiverScore =
          params.partnerIndividualScore ??
          params.callerIndividualScore ??
          params.averageIndividualScore;
        return [
          'የግምገማ ውጤቶች (COMPLETED — መተዋወቂያ)',
          '',
          `የተቀባዩ የግል ነጥብ፦ ${receiverScore}`,
          `የመልስ ታይነት፦ ${params.partnerAnswersShared || params.myAnswersShared ? 'VISIBLE_TO_PARTNER' : 'HIDDEN'}`,
          '',
          params.disclaimer,
        ].join('\n');
      }
      return [
        'የግምገማ ውጤቶች (COMPLETED)',
        '',
        `የእርስዎ የግል ነጥብ፦ ${params.callerIndividualScore ?? 'N/A'}`,
        `የሌላው ተሳታፊ የግል ነጥብ፦ ${params.partnerIndividualScore ?? 'N/A'}`,
        `አማካይ የግል ነጥብ፦ ${params.averageIndividualScore}`,
        `የጥምር ተስማሚነት ነጥብ (pairwise)፦ ${params.pairwiseCompatibilityScore ?? 'N/A'}`,
        '',
        `የመልሶችዎ ታይነት፦ ${params.myAnswersShared ? 'VISIBLE_TO_PARTNER' : 'HIDDEN'}`,
        `የአጋር መልሶች ታይነት፦ ${params.partnerAnswersShared ? 'VISIBLE_TO_PARTNER' : 'HIDDEN'}`,
        '',
        params.disclaimer,
      ].join('\n');
    },
    visibilityUpdatedShared:
      'መልሶችዎ አሁን VISIBLE_TO_PARTNER ሆነዋል። የሚታዩት የእርስዎ መልሶች ብቻ ናቸው፤ ሌላው ተሳታፊ በራሱ ይወስናል።',
    visibilityUpdatedHidden:
      'መልሶችዎ አሁን HIDDEN ሆነው በሚስጥር ተይዘዋል።',
    partnerAnswersHiddenNotice:
      'ሌላው ተሳታፊ መልሶቻቸውን ለማሳየት አልተስማሙም።',
    partnerAnswersNotCompletedNotice:
      'ሁለቱም ተሳታፊዎች መልሶቻቸውን አስገብተው እስኪያጠናቅቁ ድረስ መልሶች በሚስጥር ይቆያሉ።',
    partnerAnswersHeader: (partnerName) => `ከ${partnerName} የተጋሩ መልሶች፦`,
    anonymousReportRequestedNotice: (channelTitle, pairwiseScore, averageScore) =>
      [
        `ስም-አልባ የህትመት ጥያቄ (PENDING) ለቻናል ${channelTitle} ቀርቧል።`,
        'የሚካተቱት የሚከተሉት መረጃዎች ብቻ ናቸው፦',
        `• የጥምር ተስማሚነት ነጥብ (pairwise)፦ ${pairwiseScore}`,
        `• አማካይ የግል ነጥብ፦ ${averageScore}`,
        'ምንም ስሞች፣ Telegram IDዎች፣ የግል ነጥቦች ወይም መልሶች አይካተቱም።',
      ].join('\n'),
    assessmentCopyDeletedNotice:
      'የእርስዎ የግምገማ ቅጂ ተሰርዟል። የሌላው ተሳታፊ መዝገብ እና ውጤት እንደተጠበቁ ይቆያሉ።',
    assessmentActiveCannotDeleteNotice:
      'ACTIVE የሆነ ግምገማ በቀጥታ ሊሰረዝ አይችልም። መጀመሪያ መሰረዝ (cancelled) አለበት።',
    telegramAuthCodeIssued: (code, expiresInSeconds) =>
      [
        'ለአንድ ጊዜ ብቻ የሚያገለግል የPairly ማረጋገጫ ኮድ (single-use):',
        '',
        code,
        '',
        `በ${expiresInSeconds} ሰከንድ ውስጥ ጊዜው ያበቃል። በ POST /api/v1/auth/telegram/exchange ይጠቀሙበት እና ለማንም አያጋሩት።`,
      ].join('\n'),
    myPlanSummary: (params) => {
      const lines = [
        'የእርስዎ የግምገማ ፈቃድ ዕቅድ:',
        '',
        `• የእንኳን ደህና መጡ ፈቃድ (Welcome): ${params.welcomeRemaining}`,
        `• ወርሃዊ ነፃ ፈቃድ: ${params.monthlyRemaining}${params.monthlyPeriodEnd ? ` (የሚታደስበት: ${params.monthlyPeriodEnd})` : ''}`,
        `• የተገዛ ጥቅል ፈቃድ: ${params.paidPackagesRemaining}`,
        ...(params.adminAdjustmentRemaining > 0
          ? [`• ተጨማሪ ፈቃድ: ${params.adminAdjustmentRemaining}`]
          : []),
        `• ጠቅላላ ቀሪ ግምገማዎች: ${params.totalRemaining}`,
      ];
      if (params.activePackages.length > 0) {
        lines.push('', 'ንቁ የሆኑ የተገዙ ጥቅሎች:');
        for (const pkg of params.activePackages) {
          lines.push(
            `- ${pkg.name}: ${pkg.remainingAmount} ቀሪ${pkg.expiresAt ? ` (የሚያበቃበት: ${pkg.expiresAt})` : ''}`,
          );
        }
      }
      lines.push('', 'በETB የሚገኙ ጥቅሎችን ለማየት /plans ወይም ለመግዛት /buy ይጠቀሙ።');
      return lines.join('\n');
    },
    noPackagesAvailable: 'በአሁኑ ጊዜ ምንም የግምገማ ጥቅሎች የሉም።',
    packagesCatalogHeader:
      'የሚገኙ የግምገማ ጥቅሎች (በETB — ክፍያ ከተረጋገጠ በኋላ የማይመለስ):',
    purchaseCreatedInstructions: (params) => {
      const lines = [
        `ግዢ ተፈጥሯል: ${params.purchaseReference}`,
        `ጥቅል: ${params.packageName}`,
        `የሚከፈል መጠን: ${params.amountEtb} ETB`,
        `ሁኔታ: PENDING_PAYMENT`,
        '',
        params.noRefundPolicy,
        '',
        'የክፍያ አማራጮች:',
      ];
      for (const m of params.paymentMethods) {
        lines.push(
          `• ${m.name} (${m.methodType})`,
          `  የሂሳብ ስም: ${m.accountName}`,
          `  የሂሳብ ቁጥር: ${m.accountNumber}`,
          ...(m.instructions ? [`  መመሪያ: ${m.instructions}`] : []),
        );
      }
      lines.push('', 'ክፍያ ከፈጸሙ በኋላ /payment በመላክ Transaction ID እና ደረሰኝ ያስገቡ።');
      return lines.join('\n');
    },
    noPendingPurchasesForPayment:
      'ክፍያ የሚጠብቅ ግዢ የለዎትም። መጀመሪያ /buy በመላክ ጥቅል ይምረጡ።',
    choosePurchaseForPayment:
      'የክፍያ ማስረጃ ለመላክ የሚፈልጉትን ግዢ ይምረጡ:',
    choosePaymentMethodForSubmission: (purchaseReference, amountEtb) =>
      `ግዢ: ${purchaseReference} (${amountEtb} ETB)\nየተጠቀሙበትን የክፍያ ዘዴ ይምረጡ:`,
    noPaymentMethodsAvailable:
      'በአሁኑ ጊዜ ምንም የክፍያ ዘዴዎች አልነቁም።',
    askPaymentTransactionId: (purchaseReference, methodName) =>
      `ግዢ ${purchaseReference} በ${methodName}።\nየክፍያ Transaction ID ያስገቡ (ወይም /cancel ይላኩ):`,
    askPaymentAmountEtb: (expectedAmountEtb) =>
      `የከፈሉትን መጠን በETB ያስገቡ (የሚጠበቀው: ${expectedAmountEtb} ETB):`,
    invalidPaymentAmountEtb:
      'እባክዎ ትክክለኛ የETB ቁጥር ያስገቡ (ለምሳሌ: 250)።',
    askPaymentProofReceipt:
      'አሁን የክፍያ ደረሰኝ ፎቶ (screenshot) ወይም PDF ፋይል እዚህ ይላኩ:',
    invalidPaymentProofReceipt:
      'እባክዎ የደረሰኝ ፎቶ ወይም PDF ፋይል ይላኩ፣ ወይም ለማቋረጥ /cancel ይላኩ።',
    paymentSubmissionCreatedNotice: (
      purchaseReference,
      transactionId,
      amountPaidEtb,
    ) =>
      `የክፍያ ማስረጃ ደርሷል!\nግዢ: ${purchaseReference}\nTransaction ID: ${transactionId}\nመጠን: ${amountPaidEtb} ETB\nሁኔታ: PENDING\n\nበአስተዳዳሪ በእጅ ይረጋገጣል።`,
    paymentDuplicateFlaggedNotice:
      'ይህ Transaction ID ከዚህ ቀደም ከተላከ ጋር ስለሚመሳሰል ለምርመራ ምልክት ተደርጎበታል።',
    userHistorySummary: (params) => {
      const lines = [
        `የፈቃድ እና የክፍያ ታሪክ (ጠቅላላ ቀሪ: ${params.totalRemaining})`,
      ];
      if (params.transactions.length > 0) {
        lines.push('', 'የቅርብ ጊዜ የፈቃድ እንቅስቃሴዎች:');
        for (const t of params.transactions.slice(0, 8)) {
          const sign = t.delta > 0 ? `+${t.delta}` : `${t.delta}`;
          lines.push(`• [${t.type}] ${sign} (${t.date})`);
        }
      }
      if (params.purchases.length > 0) {
        lines.push('', 'የቅርብ ጊዜ ግዢዎች:');
        for (const p of params.purchases.slice(0, 6)) {
          lines.push(`• ${p.reference}: ${p.packageName} — ${p.amountEtb} ETB [${p.status}]`);
        }
      }
      if (params.submissions.length > 0) {
        lines.push('', 'የተላኩ የክፍያ ማስረጃዎች:');
        for (const s of params.submissions.slice(0, 6)) {
          lines.push(
            `• ${s.reference} (TX: ${s.transactionId}): ${s.status}${s.rejectionReason ? ` — ${s.rejectionReason}` : ''}`,
          );
        }
      }
      return lines.join('\n');
    },
    reportChooseCategory: 'የሪፖርትዎን ምድብ ይምረጡ:',
    reportAskTargetOrSkip:
      'አማራጭ: የሚመለከተውን ተጠቃሚ @username ያስገቡ ወይም Skip ይንኩ:',
    reportAskExplanation:
      'አማራጭ: ተጨማሪ ማብራሪያ ያስገቡ (እስከ 1500 ፊደላት) ወይም Skip ይንኩ:',
    reportSubmittedNotice: (reportId, category) =>
      `ሪፖርትዎ (${category}) በPENDING ሁኔታ ቀርቧል።\nመለያ: ${reportId}`,
    contactAdminPrompt:
      'ለPairly አስተዳዳሪዎች መልዕክትዎን ይጻፉ (ወይም /cancel ይላኩ):',
    contactAdminSubmittedNotice: (reportId) =>
      `መልዕክትዎ ለአስተዳዳሪዎች ቀርቧል (PENDING)።\nመለያ: ${reportId}`,
    askBlockTargetUsername:
      'ማገድ የሚፈልጉትን ተጠቃሚ @username ያስገቡ (ወይም /cancel):',
    userBlockedNotice: (displayName, cancelledAssessments) =>
      `${displayName} ታግደዋል።${cancelledAssessments > 0 ? ` ${cancelledAssessments} ክፍት ግምገማ(ዎች) ተሰርዘዋል።` : ''}`,
    askUnblockTargetUsername:
      'እገዳውን ማንሳት የሚፈልጉትን ተጠቃሚ @username ያስገቡ (ወይም /cancel):',
    userUnblockedNotice: (displayName) => `የ${displayName} እገዳ ተነስቷል።`,
    noBlockedUsersNotice: 'ምንም ያገዱት ተጠቃሚ የለም።',
    blockedUsersHeader: 'የታገዱ ተጠቃሚዎች:',
    accountInactiveNotice:
      'የPairly መለያዎ ንቁ አይደለም እና ይህን አገልግሎት መጠቀም አይችልም። እርዳታ ከፈለጉ አስተዳዳሪዎችን ያነጋግሩ።',
    assessmentCreatedPendingModeration: (assessmentId, totalCount, customCount) =>
      `የግምገማ ረቂቅ ተፈጥሯል (${assessmentId})።\nጠቅላላ ጥያቄዎች: ${totalCount} (${customCount} ብጁ ጥያቄ(ዎች)ን ጨምሮ)።\nብጁ ጥያቄዎ(ዎችዎ) የአወያይ ፈቃድ (PENDING) እየጠበቁ ነው። አወያይ ካጸደቀው በኋላ ግብዣ መላክ ይችላሉ።`,
    templateMissingTranslationNotice: (targetLangName) =>
      `ማሳሰቢያ: የተቀመጠው ቅጽ ለአጋርዎ የሚያስፈልገው የ${targetLangName} ትርጉም የለውም። ግምገማውን ከመፍጠርዎ በፊት አሁን እንጨምረው።`,
    btnCancelAssessment: 'ግምገማውን ሰርዝ',
    assessmentCancelledSelfNotice:
      'ይህን ንቁ ግምገማ ሰርዘዋል። ግብዣው ከተቀበለ በኋላ ክፍያ/ፈቃድ አይመለስም።',
    assessmentCancelledByPartner: (partnerName) =>
      `${partnerName} ንቁውን ግምገማ ሰርዘዋል። ከአሁን በኋላ መልስ መላክ አይቻልም።`,
    chooseAnonymousChannelPrompt:
      'ማንነት የማይገልጽ የተኳኋኝነት ማጠቃለያ የሚታተምበትን የተፈቀደ የTelegram ቻናል ይምረጡ:',
    noAnonymousChannelsNotice:
      'በአሁኑ ጊዜ ንቁ የሆነ የተፈቀደ የTelegram ቻናል የለም።',
    profileSummary: (params) =>
      [
        'የPairly መገለጫዎ:',
        `• ስም: ${params.displayName}`,
        `• ቋንቋ: ${params.languageName}`,
        `• ሃይማኖት: ${params.religion}`,
        `• ጾታ: ${params.gender}`,
        '',
        'ሃይማኖት፣ ጾታ እና የልደት ቀንን ለመቀየር የአስተዳዳሪ ፈቃድ ያስፈልጋል።',
      ].join('\n'),
    btnEditDisplayName: 'ስም አስተካክል',
    btnChangeLanguage: 'ቋንቋ ቀይር',
    btnRequestReligionChange: 'የሃይማኖት ለውጥ ጠይቅ',
    btnRequestGenderChange: 'የጾታ ለውጥ ጠይቅ',
    btnRequestDobChange: 'የልደት ቀን ማስተካከያ ጠይቅ',
    askNewDisplayName: 'አዲሱን መጠሪያ ስምዎን ይላኩ (ከ2 እስከ 100 ፊደላት፣ ወይም /cancel):',
    invalidDisplayNamePrompt:
      'እባክዎ ትክክለኛ ስም ያስገቡ (ከ2–100 ፊደላት፣ በ/ የማይጀምር)።',
    displayNameUpdatedNotice: (displayName) => `መጠሪያ ስምዎ ወደ ${displayName} ተቀይሯል።`,
    chooseLanguagePrompt: 'የሚፈልጉትን የPairly ቋንቋ ይምረጡ:',
    languageUpdatedNotice: (languageName) => `ቋንቋዎ ወደ ${languageName} ተቀይሯል።`,
    askNewReligion: 'መቀየር የሚፈልጉትን ሃይማኖት ይምረጡ (የአስተዳዳሪ ፈቃድ ያስፈልጋል):',
    askNewGender: 'መቀየር የሚፈልጉትን ጾታ ይምረጡ (የአስተዳዳሪ ፈቃድ ያስፈልጋል):',
    askNewBirthDate:
      'የተስተካከለውን የልደት ቀን በ YYYY-MM-DD ቅርጸት ያስገቡ (ቢያንስ 18 ዓመት መሆን አለበት፤ የአስተዳዳሪ ፈቃድ ያስፈልጋል):',
    changeRequestSubmittedNotice: (requestId, requestType) =>
      `የ${requestType} ለውጥ ጥያቄዎ ለአስተዳዳሪ ግምገማ ቀርቧል (PENDING)።\nመለያ: ${requestId}`,
    btnPreviewInvitation: 'ቅድመ እይታ',
    btnSkip: 'ዝለል',
    btnSkipAndSubmit: 'ዝለል እና አስገባ',
    btnBuyPackage: (packageName, priceEtb) => `ግዛ ${packageName} (${priceEtb} ETB)`,
    btnUnblockUser: (displayName) => `${displayName}ን ፍቀድ`,
    reportCategoryLabel: (category) => {
      switch (category) {
        case 'INAPPROPRIATE_BEHAVIOR':
          return 'ተገቢ ያልሆነ ባህሪ';
        case 'SUSPICIOUS_ACCOUNT':
          return 'አጠራጣሪ መለያ';
        case 'MISUSE':
          return 'ያልተገባ አጠቃቀም';
        case 'INAPPROPRIATE_CUSTOM_QUESTION':
          return 'ተገቢ ያልሆነ ብጁ ጥያቄ';
        case 'PRIVACY_VIOLATION':
          return 'የግላዊነት ጥሰት';
        default:
          return 'ሌላ';
      }
    },
    notifPackageExpiredTitle: 'የጥቅል ጊዜ አልቋል',
    notifPackageExpiredBody: (packageName) =>
      `ጥቅልዎ ${packageName} ጊዜው አልፏል። አዲስ ጥቅል ለማንቃት /plans ወይም /buy ይጠቀሙ።`,
    notifMonthlyRenewalTitle: 'ወርሃዊ ነጻ ፈቃድ ታድሷል',
    notifMonthlyRenewalBody: (count, periodEndDate) =>
      `ወርሃዊ ነጻ የ${count} ግምገማ ፈቃድዎ እስከ ${periodEndDate} ድረስ ታድሷል።`,
    notifAllowanceUsedTitle: 'ፈቃድ ጥቅም ላይ ውሏል',
    notifAllowanceUsedBody: (allowanceType, remaining) =>
      `ለግብዣዎ 1 ፈቃድ (${allowanceType}) ተቀንሷል። ቀሪ: ${remaining}።`,
    notifLowBalanceTitle: 'ዝቅተኛ ቀሪ ፈቃድ',
    notifLowBalanceBody: (remaining) =>
      `ቀሪ ${remaining} የግምገማ ፈቃድ አለዎት። ጥቅሎችን ለማየት /plans ወይም /buy ይጠቀሙ።`,
    notifPaymentApprovedTitle: 'ክፍያ ጸድቋል',
    notifPaymentApprovedBody: (packageName, credits, expiryDate) =>
      `ለ${packageName} (${credits} ግምገማ(ዎች)) ያደረጉት ክፍያ ጸድቋል።${expiryDate ? ` እስከ ${expiryDate} ድረስ ያገለግላል።` : ''}`,
    notifPaymentRejectedTitle: 'የክፍያ ማስረጃ ውድቅ ተደርጓል',
    notifPaymentRejectedBody: (purchaseRef, reason) =>
      `ለ${purchaseRef} የቀረበው የክፍያ ማስረጃ ውድቅ ተደርጓል: ${reason}። ትክክለኛውን ማስረጃ በ/payment እንደገና መላክ ይችላሉ።`,
    notifModerationAccountTitle: (status) => `የመለያ ሁኔታ: ${status}`,
    notifModerationAccountBody: (status, reason) =>
      status === 'ACTIVE'
        ? 'የPairly መለያዎ ወደ ACTIVE ተመልሷል።'
        : `የPairly መለያዎ ${status} ተደርጓል። ምክንያት: ${reason ?? ''}`,
    notifCustomQuestionModTitle: (decision) => `ብጁ ጥያቄ ${decision}`,
    notifCustomQuestionModBody: (decision, reason) =>
      `ብጁ ጥያቄዎ በአወያይ ${decision} ተብሏል።${reason ? ` ምክንያት: ${reason}` : ''}`,
    notifReportUpdatedTitle: (status) => `ሪፖርት ${status}`,
    notifReportUpdatedBody: (status, reason) =>
      `ሪፖርትዎ አሁን ${status} ሆኗል።${reason ? ` ማስታወሻ: ${reason}` : ''}`,
    notifInvitationExpiryReminder: (hoursLeft) =>
      `ማስታወሻ: በመጠባበቅ ላይ ያለው የPairly ግብዣዎ በ~${hoursLeft} ሰዓት ውስጥ ጊዜው ያልቃል።`,
    notifAssessmentTimeoutCreator:
      'ንቁ ግምገማዎ ሁለቱም ተሳታፊዎች ከመጨረሳቸው በፊት ጊዜው አልፏል። ፈቃድ አይመለስም።',
    notifAssessmentTimeoutPartner:
      'ንቁ ግምገማዎ ከመጠናቀቁ በፊት ጊዜው አልፎ EXPIRED ተደርጓል።',
    receiverOnlyAssessmentNotice:
      'በመተዋወቂያ ግምገማ ውስጥ ጥያቄዎችን የሚመልሰው የተጋበዘው ተቀባይ ብቻ ነው።',
    assessmentTypeLabel: (assessmentType) => {
      switch (assessmentType) {
        case 'GIRLFRIEND_BOYFRIEND':
          return 'የፍቅረኛሞች ግምገማ';
        case 'GETTING_TO_KNOW_EACH_OTHER':
          return 'መተዋወቂያ';
        default:
          return 'የትዳር/ጥምር አጋሮች';
      }
    },
    btnTypePartners: 'ዓይነት፦ አጋሮች (Partners)',
    btnTypeGirlfriendBoyfriend: 'ዓይነት፦ ፍቅረኛሞች',
    btnTypeGettingToKnow: 'ዓይነት፦ መተዋወቂያ',
    btnAddAssessmentNotes: 'ለዚህ ግምገማ ተጨማሪ መመሪያ ያክሉ (አማራጭ)',
    askAssessmentNotesPrompt:
      'ለዚህ ግምገማ ብቻ የሚውል ተጨማሪ መመሪያ ይላኩ (እስከ 1000 ፊደላት)። የተቀመጠውን መገለጫዎን አይቀይረውም፦',
    assessmentNotesSavedNotice:
      'የዚህ ግምገማ ተጨማሪ መመሪያ ተቀምጧል (የተቀመጠው የግል መገለጫ አልተቀየረም)።',
    btnEditAiProfile: 'የተቀመጠውን የAI መገለጫ አስተካክል',
    askAiPersonalSummary:
      'ደረጃ 1/4 — ስለ ራስዎ አጭር መግለጫ ይላኩ (ከ3 እስከ 1000 ፊደላት)፦',
    askAiPersonalityTraits:
      'ደረጃ 2/4 — ዋና ዋና የባህሪ ገጽታዎችዎን ይግለጹ (ከ3 እስከ 1000 ፊደላት)፦',
    askAiValuesAndPriorities:
      'ደረጃ 3/4 — ዋና እሴቶችዎን እና ቅድሚያ የሚሰጧቸውን ነገሮች ያጋሩ (ከ3 እስከ 1000 ፊደላት)፦',
    askAiRelationshipExpectations:
      'ደረጃ 4/4 — ከግንኙነት የሚጠብቁትን ይግለጹ (ከ3 እስከ 1000 ፊደላት)፦',
    aiProfileInputTooShort:
      'እባክዎ ከ3 እስከ 1000 ፊደላት ያስገቡ (በ/ የማይጀምር)።',
    aiProfileSavedNotice:
      'እንደገና ጥቅም ላይ የሚውለው የAI የግል መገለጫዎ ተቀምጧል እና ተጠናቋል!',
    aiProfileStatusLine: (isCompleted) =>
      `• የAI መገለጫ፦ ${isCompleted ? 'ተጠናቋል' : 'ገና አልተጠናቀቀም'}`,
    creatorProfileIncompleteNotice:
      'ይህን ግምገማ ከመፍጠርዎ በፊት እባክዎ በ/profile የተቀመጠውን የAI መገለጫዎን ያጠናቅቁ።',
    partnerProfileIncompleteNotice:
      'የተጋበዙት አጋር በመጀመሪያ በ/profile የተቀመጠውን የAI መገለጫቸውን ማጠናቀቅ አለባቸው።',
    btnModePregenerated: 'አስቀድሞ የተዘጋጀ (Bank)',
    btnModePersonalizedAi: 'ግላዊ AI (Personalized)',
    btnSelectCategories: 'የጥያቄ ምድቦችን ይምረጡ',
    btnCategoriesDone: 'ምርጫውን አጠናቅቅ',
    askSelectCategories: (selectedCount) =>
      `እባክዎ ቢያንስ አንድ የጥያቄ ምድብ ይምረጡ (የተመረጡት: ${selectedCount})፦`,
    noActiveCategoriesNotice:
      'በአስተዳዳሪዎች የተዘጋጁ ንቁ የጥያቄ ምድቦች አልተገኙም።',
    generationModeSelectedNotice: (mode) =>
      mode === 'PERSONALIZED_AI'
        ? 'የጥያቄ ምንጭ ወደ ግላዊ AI (ለዚህ ግምገማ ብቻ በመገለጫዎች መሠረት የሚፈጠር) ተቀይሯል።'
        : 'የጥያቄ ምንጭ ወደ አስቀድሞ የተዘጋጀ የጥያቄ ባንክ ተቀይሯል።',
    personalizedModerationBlockedNotice:
      'የተፈጠሩት ግላዊ የAI ጥያቄዎች የይዘት ማጣሪያን እየጠበቁ ስለሆነ ግብዣ መላክ አይቻልም።',
    personalizedAiUnavailableNotice:
      'ግላዊ የAI ጥያቄ ማመንጨት በአሁኑ ጊዜ አይገኝም ወይም በአስተዳዳሪዎች አልተዋቀረም።',
    languageTemporarilyUnavailable: (languageLabel) =>
      `${languageLabel} ለጊዜው አይገኝም። እባክዎ ንቁ የሆነ ሌላ ቋንቋ ይምረጡ።`,
    multiSelectPromptHint:
      'አንድ ወይም ከዚያ በላይ ምርጫዎችን ይምረጡና ጨርሻለሁ / ቀጣይ የሚለውን ይጫኑ፦',
    multiSelectSelectAtLeastOne:
      'እባክዎ ከመቀጠልዎ በፊት ቢያንስ አንድ ምርጫ ይምረጡ።',
    btnDoneSelectingOptions: 'ጨርሻለሁ / ቀጣይ ጥያቄ',
    btnRegenerateQuestions: 'አዲስ ጥያቄዎችን እንደገና አምንጭ',
    questionsRegeneratedSummary: (questionCount, previewLines) =>
      [
        `አዲስ የጥያቄ ስብስብ ተዘጋጅቷል (${questionCount} ጥያቄዎች)፦`,
        ...previewLines.map((line, i) => `${i + 1}. ${line}`),
        '',
        'ግብዣውን ከመላክዎ በፊት "አዲስ ጥያቄዎችን እንደገና አምንጭ" መጫን ወይም ከታች ግብዣውን መላክ ይችላሉ።',
      ].join('\n'),
    btnPlaySoloGames: '🎮 የግል ጨዋታዎችን ይጫወቱ',
    soloMenuTitle:
      'PAIRLY — ምን መጫወት ይፈልጋሉ?\n\nበማንኛውም ጊዜ ብቻዎን አዝናኝ ጨዋታዎችን ይጫወቱ — አጋር አያስፈልግም፦',
    btnSoloQuickFire: '⚡ ፈጣን ምላሽ (Quick Fire)',
    btnSoloWouldYouRather: '🤔 የቱን ይመርጣሉ?',
    btnSoloDailyQuestion: '🌟 የዕለቱ ጥያቄ',
    btnSoloHistory: '📚 የጨዋታ ታሪኬ',
    btnSoloPlayTogetherSoon: '👥 አብረው ይጫወቱ — በቅርቡ ይመጣል',
    soloPlayTogetherComingSoon:
      '👥 አብረው ይጫወቱ በቅርቡ ይመጣል! ለአሁን ፈጣን ምላሽ፣ የቱን ይመርጣሉ? እና የዕለቱ ጥያቄን በግል (Solo) ይጫወቱ።',
    soloGameLabelQuickFire: 'ፈጣን ምላሽ (Quick Fire)',
    soloGameLabelWouldYouRather: 'የቱን ይመርጣሉ?',
    soloGameLabelDailyQuestion: 'የዕለቱ ጥያቄ',
    soloNoQuestionsInLanguage: (gameLabel, languageLabel) =>
      `ለጊዜው ለ${gameLabel} በ${languageLabel} የጸደቁ ንቁ ጥያቄዎች አልተገኙም። በ/language ቋንቋ መቀየር ወይም ሌላ ጨዋታ መሞከር ይችላሉ።`,
    soloQuickFireResumedNotice:
      'ያልተጠናቀቀውን የፈጣን ምላሽ ጨዋታዎን ካቆሙበት እየቀጠሉ ነው!',
    soloQuickFireStartedNotice: (totalQuestions, timerSeconds) =>
      `⚡ የግል ፈጣን ምላሽ ተጀምሯል! ${totalQuestions} ፈጣን ጥያቄዎች (በእያንዳንዱ ~${timerSeconds} ሰከንድ)። መልስዎን በጽሁፍ ይላኩ ወይም እለፍ የሚለውን ይጫኑ።`,
    soloQuickFirePrompt: (index, total, questionText, remainingSeconds) =>
      [
        `⚡ ጥያቄ ${index}/${total} (${remainingSeconds} ሰከንድ ቀርቷል)`,
        '',
        questionText,
        '',
        'አጭር መልስ ይላኩ ወይም ጥያቄውን እለፍ ይጫኑ፦',
      ].join('\n'),
    soloQuickFireTimedOutNotice:
      '⏰ የዚያ ጥያቄ ሰዓት አልቋል! ወደ ቀጣዩ ጥያቄ እያለፍን ነው።',
    soloQuickFireSavedNotice: '⚡ ተመዝግቧል!',
    soloQuickFireAlreadyProcessedNotice:
      'ያ ጥያቄ ቀድሞ ተመልሷል፣ ተዘሏል ወይም ሰዓቱ አልፏል — የቅርብ ጊዜውን ሁኔታ እያሳየን ነው።',
    soloQuickFirePlayfulNotes: [
      'ያለምንም ማመንታት ፈጣን ምላሽ — ድንቅ ፍጥነት!',
      'ፈጣን፣ ደፋር እና ቀጥተኛ ምላሽ!',
      'ጥያቄዎቹን በከፍተኛ ፍጥነት እና ቅልጥፍና አጠናቀዋል።',
    ],
    soloQuickFireSummary: (summary, playfulNote) =>
      [
        '⚡ ፈጣን ምላሽ ተጠናቋል!',
        '',
        `• ጥያቄዎች፦ ${summary.totalQuestions}`,
        `• የተመለሱ፦ ${summary.answeredCount}`,
        `• የታለፉ፦ ${summary.skippedCount}`,
        `• ሰዓት ያለፈባቸው፦ ${summary.timedOutCount}`,
        '',
        playfulNote,
      ].join('\n'),
    soloWouldYouRatherPrompt: (roundNumber, questionText) =>
      [
        `🤔 የቱን ይመርጣሉ? — ዙር ${roundNumber}`,
        '',
        questionText,
        '',
        'ከታች አንዱን ይምረጡ ወይም እለፍ ይጫኑ፦',
      ].join('\n'),
    soloWouldYouRatherReactions: [
      'ደፋር ምርጫ! ውሳኔዎ ያስደንቃል።',
      'ያለ አንዳች ማመንታት — ይህ ስብዕናዎን በደንብ ያሳያል!',
      'አዝናኝ እና ያልተጠበቀ ምርጫ ነው።',
      'በእውነት አሪፍ ምርጫ ነው!',
    ],
    soloWouldYouRatherChosen: (choiceLabel, reaction) =>
      `✅ የመረጡት፦ ${choiceLabel}\n\n${reaction}`,
    soloWouldYouRatherExhausted: (answeredCount) =>
      `🎉 የዚህን ዙር "የቱን ይመርጣሉ?" ጥያቄዎች ጨርሰዋል (${answeredCount} ምርጫዎች በዚህ ዙር ተቀምጠዋል)!`,
    btnSoloPlayAgain: '🔄 እንደገና ይጫወቱ',
    btnSoloViewAnswers: '👀 መልሶቼን ይመልከቱ',
    btnSoloBackToMenu: '🎮 የግል ጨዋታ ሜኑ',
    btnSoloSkip: '⏭ ጥያቄውን እለፍ',
    btnSoloNextQuestion: '➡️ ቀጣይ ጥያቄ',
    soloDailyQuestionPrompt: (dateKey, questionText) =>
      [
        `🌟 የዛሬው የዕለቱ ጥያቄ (${dateKey})`,
        '',
        questionText,
        '',
        'የዛሬውን መልስዎን ለመጻፍ ከታች ይጫኑ፦',
      ].join('\n'),
    soloDailyQuestionAlreadyAnswered: (dateKey, questionText, savedAnswer) =>
      [
        `🌟 የዕለቱ ጥያቄ (${dateKey}) — ቀድሞ ተመልሷል`,
        '',
        `ጥያቄ፦ ${questionText}`,
        `የተቀመጠው መልስዎ፦ ${savedAnswer}`,
        '',
        'አዲስ የዕለቱን ጥያቄ ለማግኘት ነገ ይመለሱ!',
      ].join('\n'),
    btnSoloAnswerDailyQuestion: '✍️ የዛሬውን ጥያቄ ይመልሱ',
    soloDailyAnswerAskText: (questionText) =>
      [
        '🌟 ለዛሬው የዕለቱ ጥያቄ መልስዎን ይጻፉ፦',
        '',
        questionText,
        '',
        'መልስዎን በጽሁፍ ይላኩ (ወይም ለመሰረዝ /cancel ይላኩ)።',
      ].join('\n'),
    soloDailyAnswerSaved: (dateKey, textAnswer) =>
      `🌟 ለ${dateKey} ተቀምጧል!\n\nመልስዎ፦ ${textAnswer}`,
    soloDailyAnswerMismatch:
      'ያ የዕለቱ ጥያቄ ጊዜው አልፏል ወይም ወደ አዲስ ቀን ተቀይሯል። የዛሬውን የዕለቱ ጥያቄ እየከፈትን ነው...',
    soloTextAnswerRequired:
      'እባክዎ ባዶ ያልሆነ የጽሁፍ መልስ ይላኩ (እስከ 500 ፊደላት፣ በ/ የማይጀምር)።',
    soloHistoryHeader:
      '📚 የግል ጨዋታ ታሪክዎ\n\nየተቀመጡ መልሶችን ለማየት ወይም ከታሪክዎ ለማጥፋት ከታች አንዱን ይምረጡ፦',
    soloHistoryEmpty:
      '📚 እስካሁን የተቀመጠ የግል ጨዋታ ታሪክ የለዎትም። ለመጀመር ከታች አንድ ጨዋታ ይምረጡ!',
    btnSoloViewDailyHistory: '🌟 የዕለቱ ጥያቄ ማህደር',
    soloDailyHistoryHeader: '🌟 የተቀመጡ የዕለቱ ጥያቄ መልሶችዎ፦',
    soloDailyHistoryEmpty:
      'እስካሁን ምንም የዕለቱ ጥያቄ አልመለሱም።',
    soloSessionDetailHeader: (gameLabel, statusLabel, dateText) =>
      `📚 ${gameLabel} (${statusLabel}) — ${dateText}`,
    btnSoloDeleteSession: '🗑 ይህን ታሪክ አጥፋ',
    soloSessionDeletedNotice:
      'ጨዋታው ከታሪክዎ ተሰርዟል።',
    soloSessionStatusCompleted: 'ተጠናቋል',
    soloSessionStatusInProgress: 'በሂደት ላይ',
    soloSessionStatusAbandoned: 'ተቋርጧል',
    soloAnswerStatusAnswered: 'ተመልሷል',
    soloAnswerStatusSkipped: 'ታልፏል',
    soloAnswerStatusTimedOut: 'ሰዓት አልፏል',
  },
};

export function getBotMessages(language: Language = Language.ENGLISH): BotMessages {
  return translations[language] ?? translations[Language.ENGLISH];
}
