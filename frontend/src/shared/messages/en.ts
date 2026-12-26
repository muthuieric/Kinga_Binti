/** Every text of the translated pages. The other languages have the same keys. */
export const en = {
  // Navigation and header
  home: "Home",
  translate: "Translate",
  dashboard: "Overview",
  capture: "Record a story",
  explorer: "Stories",
  map: "Signals recorded",
  validation: "Accuracy",
  ethics: "Consent records",
  users: "Users",
  offline: "Offline",
  demoData: "Demo data: these stories and numbers are made up",
  footer:
    "Narok & Kajiado Counties · Consent comes first · The app only marks words, people decide",
  maaNotice:
    "The Maa texts are drafts that no Maa speaker has checked yet. Everything else is shown in Kiswahili.",

  // General
  loading: "Loading…",
  loadingWhat: "Loading {what}…",
  couldNotLoad: "Could not load {what}.",
  showingEarlier: "Showing what was loaded earlier.",
  tryAgain: "Try again",
  close: "Close",
  cancel: "Cancel",
  delete: "Delete",

  // Public home page
  homePlace: "Narok & Kajiado, Kenya",
  homeTitle: "Listening to communities, so we can protect girls sooner.",
  homeIntro:
    "People often talk about cutting (ukeketaji) and child marriage before they happen. With consent, local workers write down what communities share. The aim is that support reaches girls earlier.",
  homeLoginHint: "For staff with an account.",
  openApp: "Open the app",
  homeHow: "How it works",
  homeAsk: "You are asked first",
  homeAskText:
    "A community worker asks for your consent. If you say no, your story is not recorded. The form stays locked until the worker confirms that you agreed.",
  homeTell: "You tell your story",
  homeTellText:
    "The worker types it, or records your voice so that the app can write it down. The voice recording is not kept.",
  homeRead: "People read it",
  homeReadText:
    "The app marks words linked to cutting or child marriage. It cannot judge what they mean, so people in the organisation have to read the story.",
  homeConsent: "What you consent to",
  homeKept: "What is kept",
  homeKeptText:
    "Your words, your age group, gender and sub-county, and the name of the organisation. The form does not ask for your name. Please leave out names when you tell your story.",
  homeWho: "Who can read it",
  homeWhoText:
    "The worker who recorded it, and the reviewers, coordinators and admins of that organisation.",
  homeWithdraw: "You can change your mind",
  homeWithdrawText:
    "You can withdraw your consent at any time, without giving a reason. Ask the worker or the organisation that recorded your story. If you have the withdrawal code, such as KB-NAR-1A2B3C4D, it helps them find it.",
  homeWithdrawEffect:
    "Your story is then deleted from the app. Only the code and the times of consent and withdrawal are kept. Encrypted backup copies are deleted later, and the organisation has to delete any files it had already downloaded.",
  homeContact: "Contact",
  homeContactText:
    "For help with cutting, child marriage or violence, call 1195 or, for a child, 116. Both are free national lines in Kenya. In immediate danger, call the police on 999. About your own story, speak to the worker who recorded it.",

  // Login and account
  login: "Log in",
  loggingIn: "Logging in…",
  loginFailed: "Login failed.",
  loginHint: "Accounts are created by your organisation's admin.",
  email: "Email",
  password: "Password",
  passwordShow: "Show password",
  passwordHide: "Hide password",
  logout: "Log out",
  stillLoggedIn: "You are still logged in.",
  changePassword: "Change password",
  currentPassword: "Current password",
  newPassword: "New password (at least {n} characters)",
  repeatPassword: "Repeat the new password",
  passwordsDiffer: "The new passwords differ.",
  passwordNotChanged: "The password was not changed.",
  saving: "Saving…",
  logsOutOthers: "This logs you out on your other devices.",
  choosePassword: "Choose your own password",
  choosePasswordHint: "An admin set the current one. Replace it to continue.",
  notAllowed: "You cannot open this page",
  notAllowedHint: "Your role ({role}) does not include it. Ask an admin if you need access.",
  loginUnknown: "Could not check your login",
  role_field_worker: "Field worker",
  role_reviewer: "Reviewer",
  role_coordinator: "Coordinator",
  role_admin: "Admin",

  // Values of the forms. The server always gets the English value.
  opt_under18: "Under 18",
  opt_female: "Female",
  opt_male: "Male",
  opt_other: "Other",
  opt_preferNot: "Prefer not to say",
  opt_none: "None",
  opt_notSure: "Not sure",
  opt_swahili: "Kiswahili",
  opt_childMarriage: "Child marriage",
  cat_fgm: "FGM",
  cat_child_marriage: "Child marriage",
  cat_other: "Other harmful norm",
  cat_none: "No signal",

  // Capture
  captureTitle: "Record a story",
  narrativeLanguage: "Language of the story",
  narrative: "Story",
  narrativePlaceholder: "Write what they tell you. Leave out names.",
  oralCapture: "Record voice",
  stopRecording: "Stop recording",
  deleteTake: "Delete this recording",
  deleteTakeSure: "This recording stops and is deleted. Text that is already in the box stays.",
  startAgain: "Delete and start again",
  startAgainSure:
    "This deletes the recording and all the text in the box. It cannot be recovered. The narrator's consent stays.",
  transcribing: "Turning speech into text on your server…",
  transcribed: "Written down ✓ Check the text before you go on.",
  noSpeech: "Recorded, but no speech was recognised",
  notTranscribed: "The recording was not turned into text. {reason} You can also type the story.",
  transcribeAgain: "Try the recording again",
  recordingPrivacy:
    "Recordings are turned into text on the Kinga Binti server only, and are not kept there.",
  maaTypeStory: "The app cannot turn spoken Maa into text yet. Please type the story.",
  ageBand: "Age band",
  gender: "Gender",
  subCounty: "Sub-county",
  sourceOrg: "Source organisation",
  groundTruthAnnotation: "What is this story about?",
  stepConsent: "Consent",
  choose: "Choose…",
  languageFirst: "Choose the language before you record.",
  pleaseAnswer: "Still missing: {fields}.",
  narrativeRequired: "Write or record the story first. It needs at least {n} characters.",
  submissionFailed: "Submission failed",
  saveNarrative: "Save story",
  saved: "Saved",
  savedOnServer: "The story is stored. The form is empty again.",
  recordAnother: "Record another",
  stance: "The app's guess of the stance",
  stance_opposition: "Opposition",
  stance_review: "Needs review",
  stance_descriptive: "Descriptive",
  groundTruth: "About",
  scoreBreakdown: "Keyword scores",
  noMarkers: "The app noticed no keywords.",

  // Narratives waiting to be sent
  queued: "waiting to be sent",
  sending: "Sending…",
  sendNow: "Send now",
  outboxTitle: "Waiting on this device",
  outboxHint:
    "Encrypted here, sent automatically when the server can be reached, and then deleted from this device.",
  outboxLocked: "To read and send them after the page was reloaded, enter your password.",
  unlockAndSend: "Unlock and send",
  recordedAt: "Recorded",
  notAccepted: "Not accepted:",
  deleteForGood: "Delete for good",
  deleteWarning:
    "It is deleted from this device and cannot be recovered. If it may have reached the server already, withdraw consent on the Stories page too.",
  savedTitle: "Saved offline — waiting to send",
  savedHint:
    "The story is encrypted on this device. It is sent when the server can be reached again.",

  // Explorer
  archive: "Stored on the server",
  explorerDesc:
    "Each story has a code instead of a name. The text can still contain names or places that were written down.",
  explorerDescOwn:
    "The stories you recorded. The reviewers, coordinators and admins of your organisation can see them too.",
  exportCsv: "Table without the stories (CSV)",
  exportJson: "With the full story text (JSON)",
  nothingExported: "Nothing was exported.",
  searchPlaceholder: "Search the text or a KB-NAR code…",
  allLanguages: "All languages",
  allSubCounties: "All sub-counties",
  allCategories: "Any guess of the app",
  loadMore: "Load more",
  record: "Code and date",
  prediction: "The app's guess",
  inspect: "Details",
  noMatches: "No stories match these filters.",
  recordDetails: "About this story",
  pseudonym: "Withdrawal code",
  language: "Language",
  dateCollected: "Date collected",
  origin: "Origin",
  origin_field: "Collected in the field",
  origin_unverified: "Older record, not verified",
  origin_generated_sample: "Generated sample",
  origin_automated_test: "Automated test",
  consent: "Consent",
  consent_granted: "Recorded at submission",
  consent_legacy_import: "Stated in the old files, not verified",
  consent_synthetic: "Not applicable (generated or test data)",
  consent_withdrawn: "Withdrawn",
  consent_no_record: "No consent on record",
  detectedMarkers: "Words the app noticed",
  contextNotes: "What the app wrote about them",
  withdraw: "Withdraw consent",
  withdrawConfirm: "This permanently deletes the story. Continue?",
  withdrawConfirmRef: "This permanently deletes the story {ref}. Continue?",
  withdrawYes: "Yes, delete it",
  withdrawing: "Withdrawing…",
  withdrawFailed: "Consent was not withdrawn. The story may still be stored. Please try again.",
  notConfirmed: "The server did not confirm it.",

  // Dashboard
  dashTitle: "What the community has told us",
  dashDesc:
    "Stories are recorded with consent, read by reviewers and counted here. The app only marks words linked to cutting and child marriage. People decide what a story means.",
  explorerCard: "Find and open stories",
  mapCard: "What reviewers found, by sub-county",
  validationCard: "How often the app's guess is right",
  ethicsCard: "Consent given and withdrawn",
  workflow: "How a story moves through the app",
  what_narratives: "stories",
  what_statistics: "statistics",
  what_accuracy: "the accuracy figures",
  narrativesStored: "Stories stored",
  nSubCounties: "From {n} sub-counties",
  latest: "Latest",
  recentNarratives: "Recent stories",
  seeAll: "See all",
  textUnavailable: "Text unavailable",
  noNarratives: "No stories recorded yet.",

  // Recording in steps, drafts, privacy and help
  stepOf: "Step {n} of {total}",
  stepStory: "Story",
  stepDetails: "Details",
  stepSaved: "Saved",
  back: "Back",
  next: "Next",
  readAloud: "Read this aloud to the narrator",
  scriptLanguage: "Language to read in",
  scriptUnchecked:
    "Unchecked draft: a Kiswahili speaker must approve this wording before field use.",
  scriptIntro: "I would like to write down your story. You decide. It is fine to say no.",
  scriptKept: "What we keep",
  scriptKeptText:
    "Your words, your age group, gender and sub-county, and the name of our organisation. We do not ask for your name. Please leave out names. If I record your voice, it is turned into text and the recording is not kept.",
  scriptWho: "Who can see it",
  scriptWhoText:
    "I can, and so can the reviewers, coordinators and admins of our organisation. Coordinators and admins can download copies.",
  scriptWithdraw: "How to change your mind",
  scriptWithdrawText:
    "Tell me or our organisation at any time. You do not need a reason. Your story is then deleted from the app, and from the backups later. A code can help us find it. You do not have to take the code.",
  scriptAsk: "Do you agree that I write down your story?",
  consentYes: "Yes, they agree",
  consentNo: "No",
  consentRefused: "Nothing is recorded",
  consentRefusedText: "The answer was no. Writing and recording stay locked, and nothing was kept.",
  askAgain: "Start again",
  consentStop: "This deletes what was written so far. Continue?",
  under18Title: "Under 18: this story cannot be saved",
  under18Text:
    "The partner organisation has not confirmed its rules for under-18s yet. Delete what was written, and do not choose another age group to save it. If they need help, press “Someone needs help now”.",
  under18Delete: "Delete this story",
  adultsOnly:
    "Adults only for now. Do not record a story told by anyone under 18: it cannot be saved. If they need help, press “Someone needs help now”.",
  draftTitle: "You have an unfinished story",
  draftFrom: "Last changed {time}. It is encrypted on this device.",
  draftResume: "Resume draft",
  draftDelete: "Delete draft",
  draftDeleteSure: "The draft cannot be recovered. Delete it?",
  draftPassword: "To open it after the page was reloaded, enter your password.",
  draftUnreadable: "The draft could not be opened. {reason}",
  draftSaved: "Draft saved on this device, encrypted",
  draftFailed: "The draft cannot be saved on this device. Finish before you leave this page.",
  withdrawalCode: "Withdrawal code",
  codeOptional: "Giving the code to the narrator is optional.",
  codeWarning:
    "A slip of paper could expose them if someone finds it. Ask first whether it is safe. They can also withdraw without the code, through you or your organisation.",
  open: "Open",
  storyShow: "Show story",
  storyMask: "Hide story",
  storyHidden: "Text hidden",
  helpButton: "Someone needs help now",
  helpNotReady:
    "These are Kenya's national lines. The partner organisation has not added its own contact yet.",
  helpContacts: "Who to call",
  helpSteps: "What to do",
  helpNoNumber: "Phone number — to be configured",
  helpCall: "Call {phone}",

  // Phone app
  unlockHint:
    "This phone has no screen lock. To protect what is on it, set a PIN, pattern or password in the phone's settings. Then come back and press “Open”.",
  unlockPrompt: "Unlock to continue",
  unlockFailed: "Not unlocked. Try again.",
  micDenied: "The microphone is not allowed. Allow it in the settings, or write the story.",
  recFailed: "The recording did not work.",

  // Review
  review: "Review stories",
  reviewDesc:
    "Read the story and decide for yourself. You see the app's guess only after you save, so that it does not influence you.",
  reviewLeft: "{n} left",
  reviewWhich: "Which stories",
  state_waiting: "Not reviewed yet",
  state_verified: "Reviewed: same as the app",
  state_corrected: "Reviewed: differs from the app",
  state_flagged: "Set aside for a second look",
  reviewStance: "What does the story do?",
  stance_harm_reported: "Reports harm or concern",
  stance_harm_reported_hint:
    "It happened, or someone may be at risk. Also if the speaker approves of it.",
  stance_supports_practice: "Speaks in favour of the practice",
  stance_supports_practice_hint:
    "Says it is right or needed, but nothing happened and nobody is named as at risk.",
  stance_opposition_or_advocacy: "Speaks against the practice",
  stance_opposition_or_advocacy_hint:
    "Such as a campaign, or a parent who refuses. Never counted as harm.",
  stance_neutral_or_context: "None of these",
  stance_neutral_or_context_hint: "Background, or another topic.",
  stance_needs_review: "I cannot tell",
  stance_needs_review_hint: "The story is set aside for a second look.",
  reviewDanger:
    "Saving a review does not alert anyone. If someone is in danger, use “Someone needs help now” at the top.",
  reviewNotes: "Note for other reviewers (optional)",
  reviewNotesHint: "Do not write names or the narrator's words.",
  reviewSave: "Save my answer",
  reviewSkip: "Skip for now",
  reviewNext: "Next story",
  reviewChange: "Change my answer",
  reviewSaved: "Your answer is saved",
  reviewYours: "Your answer",
  reviewGuess: "The app's guess",
  reviewRecorded: "Chosen when it was recorded",
  reviewAgreed: "The app guessed the same as you.",
  reviewDiffered: "The app guessed something else. Your answer counts.",
  reviewUnsure: "You were not sure, so there is nothing to compare.",
  reviewColleagueSame: "A colleague had already read this story and answered the same.",
  reviewColleagueDiffers:
    "You and a colleague answered differently, so someone else has to decide.",
  reviewNotSaved: "Your answer was not saved.",
  reviewOwn:
    "Stories you recorded that wait here for someone else: {n}. You cannot review your own recordings.",
  reviewDone: "No stories left here.",
  reviewSkipped: "You skipped {n}.",
  reviewBackToSkipped: "Go back to them",
  what_review: "the next story",

  // Signals recorded
  mapDesc:
    "What reviewers found in the stories recorded in each sub-county. More stories means that more were recorded there, not that more happens there.",
  countyName: "{name} County",
  sigHarm: "Harm or concern reported",
  sigSupport: "Speaking in favour of it",
  sigAdvocacy: "Speaking against it",
  sigNeutral: "None of these",
  sigNeedsReview: "Not reviewed, or unclear",
  sigFew: "Too few stories to tell",
  sigFewHint: "At least {n} must have been reviewed.",
  sigNone: "No stories recorded",
  nStories: "Stories: {n}",
  heatTitle: "Reviewed stories by sub-county",
  heatDesc:
    "Darker means that more stories were reviewed there. It says nothing about what happens there.",
  heatReviewed: "{n} reviewed",
  countedAt: "Counted at {time}, without generated samples and tests.",

  // Filters and downloads
  filters: "Filters",
  filtersActive: "Filters ({n})",
  clearFilters: "Clear filters",
  dateFrom: "From",
  dateTo: "To",
  dateWrong: "Write the date like this: 2026-12-31.",
  search: "Search",
  reviewStatus: "Review",
  allReviews: "Reviewed or not",
  download: "Download…",
  exportTitle: "Download stories",
  exportScope: "Only stories that match",
  exportAll: "All non-synthetic records. No filter is set.",
  exportCount: "Stories in the file: {n}",
  exportCsvHint:
    "Date, place, age band, gender, organisation and labels. Few details can still point to a person, so keep it private.",
  exportJsonHint: "Contains the narrators' own words.",
  exportJsonWarning:
    "Anyone who opens this file can read the stories. If a narrator withdraws consent, the app cannot delete your copy: you have to delete it yourself.",
  exportJsonConfirm: "I need the full text and will keep the file safe.",
  exportLogged: "Downloads are logged under your account, without your search words.",
  exportStart: "Download",
  exportBusy: "Downloading…",
  what_count: "the number of stories",

  // Stories
  allLabels: "About anything",
  technical: "Technical details",
  fullId: "Full ID",
  guessScore: "Keyword score",

  // Stories
  reviewAnswer: "The reviewer's answer",

  // Accuracy
  accTitle: "How accurate is the app?",
  accDesc:
    "This compares the app's guess with what people said each story is about. The app does not understand the story.",
  accMatch: "The app's guess matched people's answer in {k} of {n} stories.",
  accSmall:
    "Too few stories to judge the app. Only {n} can be compared, so a few more could change these figures a lot. Do not rely on them.",
  accWho: "Answered by a reviewer: {n}. The other answers were chosen when the story was recorded.",
  accLeftOut:
    "Left out: generated samples, tests, older records that nobody has verified, and answers of “Not sure”.",
  accTopics: "What the app found, by topic",
  accFound: "Found {k} of {n}",
  accNoTopic: "No stories to compare",
  accLanguages: "Matched people, by language",
  accLanguageSmall: "Too few stories to judge this language",
  accPeople: "Do reviewers agree with each other?",
  accPeopleDesc:
    "Two reviewers read each story without knowing of each other's answer. Where they differ, someone else decides.",
  accPeopleNone: "No story has two answers yet.",
  accSameLabel: "Same topic",
  accSameStance: "Same answer to what the story does",
  accOf: "{k} of {n}",
  accReviews: "Reviews so far",
  accNothing:
    "There is nothing to compare yet. Stories collected in the field appear here once someone has said what they are about.",
  accTechDesc:
    "Guesses made by keywords: {keywords}, by a trained model: {model}. Rows are people's answers, columns are the app's guesses.",
  accSmallKappa: "too few stories to interpret",
  accTarget: "Target: {n} or more",
  accConfusion: "Confusion matrix",
  accClass: "Topic",
  accSupport: "Stories",

  // Dashboard
  waitingCard: "Waiting for review",
  waitingSub: "Nobody has checked these yet",
  reviewedOnly: "Found by reviewers",
  accCard: "App matched people",
  accCardValue: "{k} of {n}",
  accCardSmall: "Too few to judge",
  accCardOk: "Stories compared",

  // Pages and menu
  menu: "Menu",
  more: "More",
  mainPages: "Main pages",
  uiLanguage: "Language of the app",
  helpShort: "Help now",
  loggedInAs: "Logged in as {name}, {role}",
  reviewCard: "Read stories and say what they are about",
  flow_ask: "Ask for consent",
  flow_record: "Record the story",
  flow_mark: "The app marks words",
  flow_review: "A reviewer reads it",
  flow_count: "It is counted here",

  // After saving
  noticed: "What the app noticed",
  noticedHint:
    "Open this only when the narrator cannot see the screen. It is a match of keywords, not a finding.",

  // Consent records
  ethTitle: "Consent records",
  ethDesc:
    "Every story belongs to the community that shared it. This page shows what was recorded about consent. It is not proof that the law was followed.",
  ethAsk: "Consent first",
  ethAskText:
    "The form stays locked until the worker confirms that the narrator agreed. Nobody checks this independently.",
  ethCode: "A code instead of a name",
  ethCodeText:
    "The form does not ask for a name. The story, the age band, gender, sub-county and organisation are stored together. Names written into a story are stored with it.",
  ethDelete: "Withdrawing deletes the story",
  ethDeleteText:
    "The story and its review are deleted from the app. The code and the times are kept. Backups expire later, and downloaded files must be deleted by hand.",
  ethEmpty: "No consent records yet.",
  ethNoDate: "no date",
  ethSigned: "signature {code}…",
  ethUnsigned: "not signed",
  ethGone: "Consent withdrawn, story deleted",
  ethCheck: "Check the records",
  ethChecking: "Checking…",
  ethNotChecked: "The records were not checked.",
  check_intact:
    "No signed record was changed or removed, as far as signatures can show. Only the newest records could be missing unnoticed.",
  check_altered:
    "The records were changed outside the app. Tell your admin, and compare them with a backup.",
  check_other_key: "Some records were signed with another key, so they cannot be checked.",
  check_unsigned: "There are no signed records yet, so there is nothing to check.",
  what_consent: "the consent records",

  // Users
  usersDesc:
    "Accounts of your organisation. New users replace the temporary password when they first log in.",
  userAdd: "Add a user",
  userAdding: "Adding…",
  userNotAdded: "The account was not created.",
  fullName: "Full name",
  role: "Role",
  roleOf: "Role of {email}",
  userYou: "(you)",
  userInactive: "Deactivated",
  userLastLogin: "last login {day}",
  userNeverLogin: "never logged in",
  userSetPassword: "Set temporary password",
  userDeactivate: "Deactivate",
  userActivate: "Activate",
  nothingChanged: "Nothing was changed.",
  userRoleTitle: "Change this role?",
  userRoleText:
    "{email} changes from {from} to {to}. This decides which stories they can read, and applies at once.",
  userRoleYes: "Change role",
  userOffTitle: "Deactivate this account?",
  userOffText:
    "{email} is logged out at once and cannot log in. Stories already sent stay. Stories still waiting on their device cannot be sent until you activate the account again.",
  userPasswordTitle: "Set a temporary password?",
  userPasswordText:
    "The current password of {email} stops working, and they are logged out everywhere.",
  userHandover: "Temporary password for {email}",
  userHandoverHint: "Pass it on privately. It is not shown again.",
  done: "Done",
  what_users: "the users",

  // Translate
  trDesc:
    "Write an outreach message and get a draft in another language. Do not enter stories or names.",
  trPair: "From and to",
  trEnglish: "English",
  trMessage: "Message in {language}",
  trChars: "{n} of {max} characters",
  trExamples: "Examples",
  trGo: "Translate",
  trBusy: "Translating. The first time can take several minutes…",
  trResult: "Draft in {language}",
  trNothing: "The draft appears here.",
  trFailed: "No translation was made.",
  trEmpty: "The server sent no text.",
  trMaaDraft: "Draft: a Maa speaker must check this",
  trDraft: "Draft made by a computer. Have someone who speaks the language check it.",
  trCutting:
    "Check every sentence about cutting (ukeketaji) against the Kiswahili. The computer has turned “anayemkeketa msichana” (who cuts a girl) into “who cut the girl's hair”.",
  trCuttingToSwahili:
    "Check every sentence about cutting (ukeketaji) against the English. The computer has turned “anyone who cuts a girl” into “anayepiga msichana” (who hits a girl).",
  trWords:
    "Single words from our word list. Nobody has checked them, and they are not a translation of the message.",
  trCopy: "Copy",
  trCopied: "Copied",
  trNotCopied: "Not copied. Select the text and copy it yourself.",
  trEngine: "Made by {engine} on your organisation's server.",

  // Errors
  appBroken: "Something went wrong",
  appBrokenHint:
    "The app had a problem. What was saved is still on this phone. If this keeps happening, close the app and open it again.",
  pageBroken: "This page did not load",
  pageBrokenHint: "Something went wrong. Try again, or go back to the start.",
  goHome: "Go to the start",
  errTimeout:
    "The server did not answer in time. If you were saving something, check whether it was saved before you try again.",
  errUnreachable: "The server cannot be reached. Check your connection.",
  errStorage: "Stored stories could not be read or saved. Please try again later.",
  errLogin: "The email or password is wrong.",
  errLoginEnded: "Your login has ended. Please log in again.",
  errTooMany: "Too many failed logins. Please try again later.",
  errPassword: "The current password is wrong.",
  errEasyPassword:
    "This password is too easy to guess. Use a few words that do not belong together.",
  errSamePassword: "The new password must be different.",
  errEmailUsed: "This email is already in use.",
  errRole: "Your role does not allow this.",
  errReviewed: "Someone else has already reviewed this story.",
  errStoryGone: "This story no longer exists.",
  errUnder18:
    "Stories from anyone under 18 cannot be saved until the partner organisation has confirmed its rules.",
  errWithdrawn: "Consent for this story was withdrawn, so it cannot be stored again.",
  errTranslate: "Translation failed. Please try again.",
  errTranscribe: "The recording could not be turned into text. Please try again.",
  errNoAI: "This is not available on this server.",
  errBusy: "The server is busy or its worker is not running. Please try again later.",

  // Errors on the device
  micUnavailable:
    "Recording does not work in this browser, or the page is not secure (https). You can write instead.",
  micMissing: "No microphone was found on this device.",
  errNotSaved: "Not sent, and not saved on this device either. Keep this page open and try again.",
  errNoEncryption: "This browser cannot keep encrypted stories (it needs https).",
  errKeyGone: "The stories on this device can no longer be opened.",
  errOldPassword:
    "Wrong password. If it was changed since, enter the one you had when you saved them.",
  errLoginOnce: "Log in once while you are online to make this possible.",
  errNoDraft: "There is no draft on this device.",
  errUnknown: "Something went wrong. Please try again.",

  // Languages
  trMaa: "Maa",

  // Mobile app
  tabRecord: "Record",
  refresh: "Refresh",
  passwordChanged: "Your password was changed.",
  passwordShort: "Use at least {n} characters.",
  logoutSure: "Log out?",
  logoutWaiting:
    "{n} stories are waiting on this phone. They stay here, encrypted, until you log in again.",
  loginKept: "Your login is kept until the server can be reached.",
  offlineHint:
    "You are offline. You can still record stories. They are sent when there is a connection.",
  webOnly: "Stories can only be downloaded in the web app.",
  bySubCounty: "Stories by sub-county",
  byLanguage: "Stories by language",
  techServer: "Server",
  techAddress: "Address",
  techTranslation: "Translation",
  techChecking: "Checking…",
  techReachable: "Can be reached",
  techUnreachable: "Cannot be reached",
  techAvailable: "Available",
  techUnavailable: "Not available",
  errInsecure:
    "The server address of this app is not secure, so nothing is sent. Please tell your admin.",

  // Blind reviews
  guessAfterReview: "Shown after a review",
  guessFilterReviewed: "Finds only stories that have been reviewed.",

  // Trial: online sources
  online: "Online sources (trial)",
  onlDesc:
    "What people write in public on the internet, and what the news report. Kept apart from the stories: nothing here is counted in the overview, the signals or the consent records.",
  onlWarning:
    "The writers did not agree to take part, and nobody knows where they live. This shows what is being said online, not what happens in Narok or Kajiado.",
  onlNotLive:
    "Only made-up examples can be loaded now. Real sources are switched off until they are allowed.",
  onlLive: "Real sources are switched on. Collect only what your ethics approval covers.",
  onlSearch: "Look for something new",
  onlSource: "Where",
  onlTopic: "Topic",
  onlGo: "Search now",
  onlSearching: "Searching…",
  onlOff: "not available",
  src_sample: "Made-up examples",
  src_news: "Kenyan news sites",
  src_gdelt: "News worldwide about Kenya (GDELT)",
  src_youtube: "YouTube comments",
  onlSaved: "New: {n}.",
  onlLeftOut:
    "Found {found}. Already known: {known}. About something else: {off_topic}. Too short: {too_short}. Perhaps written by a child, so not saved: {maybe_child}.",
  onlNotSearched: "Nothing was collected.",
  onlWaiting: "To review ({n})",
  onlDone: "Reviewed ({n})",
  onlNone: "Nothing here yet.",
  onlReview: "Review this",
  onlShow: "Show comment",
  onlHide: "Hide comment",
  onlOpen: "Open the source",
  onlDeletedOn: "deleted on {day}",
  onlWords: "Words the app noticed: {words}",
  onlDeleteAll: "Delete everything found online",
  onlDeleteAllText:
    "This deletes everything on this page, also the reviewed items. The stories are not touched.",
  onlCounts: "What reviewers answered",
  onlCountsHint: "Only what is stored now. Every item is deleted after {n} days.",
  what_online: "the online items",
} as const;

export type Key = keyof typeof en;
