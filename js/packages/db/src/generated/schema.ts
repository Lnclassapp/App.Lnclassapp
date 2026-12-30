// Généré par scripts/generate.ts depuis la base de Rails. Ne pas éditer.
import type { ColumnType } from "kysely"

export type Timestamp = ColumnType<Date, Date | string, Date | string>
/** Facultative à l'écriture : la base a une valeur par défaut. Une colonne « unknown » est du jsonb, écrite avec jsonb(). */
export type Generated<T> =
  T extends ColumnType<infer S, infer I, infer U> ? ColumnType<S, I | undefined, U> : ColumnType<T, T | undefined, T>

export interface AccountDeletionRequestsTable {
  id: Generated<number>
  user_id: number
  requested_on: string
  recorded_by_id: number
  status: Generated<string>
  closed_at: Timestamp | null
  closed_by_id: number | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface ActionTextRichTextsTable {
  id: Generated<number>
  name: string
  body: string | null
  record_type: string
  record_id: number
  created_at: Timestamp
  updated_at: Timestamp
}

export interface ActiveStorageAttachmentsTable {
  id: Generated<number>
  name: string
  record_type: string
  record_id: number
  blob_id: number
  created_at: Timestamp
}

export interface ActiveStorageBlobsTable {
  id: Generated<number>
  key: string
  filename: string
  content_type: string | null
  metadata: string | null
  service_name: string
  byte_size: number
  checksum: string | null
  created_at: Timestamp
}

export interface ActiveStorageVariantRecordsTable {
  id: Generated<number>
  blob_id: number
  variation_digest: string
}

export interface AnalyticsDailyActivesTable {
  id: Generated<number>
  day: string
  role: string
  school_id: number | null
  all_schools: Generated<boolean>
  dau: Generated<number>
  wau: Generated<number>
  mau: Generated<number>
  actives_by_hour: Generated<number[]>
  signups_by_hour: Generated<number[]>
  exercises_by_hour: Generated<number[]>
}

export interface AnalyticsDailyCountsTable {
  id: Generated<number>
  day: string
  name: string
  role: string | null
  school_id: number | null
  classroom_id: number | null
  source: string | null
  events: Generated<number>
  users: Generated<number>
}

export interface AnalyticsDailyPresencesTable {
  id: Generated<number>
  user_id: number
  day: string
  seconds: Generated<number>
  last_beat_at: Timestamp
}

export interface AnalyticsEventsTable {
  id: Generated<number>
  name: string
  user_id: number | null
  visitor_id: string | null
  role: string | null
  school_id: number | null
  classroom_id: number | null
  occurred_at: Timestamp
  occurred_on: string
  properties: Generated<unknown>
  dedup_key: string | null
  backfilled: Generated<boolean>
}

export interface AnalyticsStudentFactsTable {
  id: Generated<number>
  user_id: number
  school_id: number | null
  classroom_id: number | null
  signed_up_on: string
  signed_up_at: Timestamp
  first_lesson_on: string | null
  first_exercise_on: string | null
  activated: Generated<boolean>
  active_week_2: Generated<boolean>
  active_day_7: Generated<boolean>
  card_activated_on: string | null
  last_active_on: string | null
  active_offsets: Generated<number[]>
  active_weeks: Generated<number[]>
}

export interface AnalyticsTeacherFactsTable {
  id: Generated<number>
  user_id: number
  school_id: number | null
  signed_up_on: string
  active_offsets: Generated<number[]>
}

export interface AnalyticsUserInterviewsTable {
  id: Generated<number>
  user_id: number
  contacted_at: Timestamp | null
  interviewed_at: Timestamp | null
  notes: string | null
  updated_by_id: number | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface AnalyticsWeeklyActivesTable {
  id: Generated<number>
  week_start: string
  user_id: number
  role: string
  school_id: number | null
  classroom_id: number | null
}

export interface AnswersTable {
  id: Generated<number>
  question_id: number
  position: number
  content: string
  correct: boolean
  created_at: Timestamp
  updated_at: Timestamp
  match_content: string | null
  blank: Generated<number>
}

export interface ArticleImagesTable {
  id: Generated<number>
  public_id: string
  article_id: number | null
  alt: string | null
  content_type: string
  byte_size: number
  width: number
  height: number
  created_at: Timestamp
  updated_at: Timestamp
}

export interface ArticlesTable {
  id: Generated<number>
  public_id: string
  slug: string
  title: string
  excerpt: string | null
  cover_image_id: number | null
  cover_alt: string | null
  signature: Generated<string>
  status: Generated<string>
  published_at: Timestamp | null
  archived_at: Timestamp | null
  author_id: number
  reads_count: Generated<number>
  created_at: Timestamp
  updated_at: Timestamp
}

export interface AuditEventsTable {
  id: Generated<number>
  actor_id: number | null
  action: string
  subject_type: string | null
  subject_id: number | null
  metadata: Generated<unknown>
  ip_address: string | null
  created_at: Timestamp
}

export interface BackupCodesTable {
  id: Generated<number>
  user_id: number
  code_digest: string
  used_at: Timestamp | null
  created_at: Timestamp
}

export interface BillingActivationCardsTable {
  id: Generated<number>
  public_id: string
  batch_id: number
  relay_point_id: number
  serial: Generated<number>
  code: string
  price_xof: number
  valid_until: string
  state: Generated<string>
  student_id: number | null
  school_id: number | null
  activated_at: Timestamp | null
  cancelled_at: Timestamp | null
  cancelled_by_id: number | null
  cancel_reason: string | null
}

export interface BillingCardBatchesTable {
  id: Generated<number>
  public_id: string
  relay_point_id: number
  quantity: number
  unit_price_xof: number
  valid_until: string
  created_by_id: number | null
  created_at: Timestamp
}

export interface BillingRelayPointSchoolsTable {
  id: Generated<number>
  relay_point_id: number
  school_id: number
}

export interface BillingRelayPointsTable {
  id: Generated<number>
  public_id: string
  name: string
  location: string
  phone: string
  active: Generated<boolean>
  created_at: Timestamp
  updated_at: Timestamp
}

export interface BillingRemittancesTable {
  id: Generated<number>
  public_id: string
  relay_point_id: number
  amount_xof: number
  received_at: Timestamp
  reference: string | null
  reason: string | null
  recorded_by_id: number | null
  created_at: Timestamp
}

export interface ClassroomAssignmentsTable {
  id: Generated<number>
  public_id: string
  classroom_id: number
  assignable_type: string
  assignable_id: number
  assigned_by_id: number
  status: Generated<string>
  assigned_at: Timestamp
  archived_at: Timestamp | null
  archived_by_id: number | null
  created_at: Timestamp
  updated_at: Timestamp
  due_on: string | null
  batch_public_id: string | null
}

export interface ClassroomPlanEntriesTable {
  id: Generated<number>
  school_type: string
  level_id: number
  series_id: number | null
  count: number
  created_at: Timestamp
  updated_at: Timestamp
}

export interface ClassroomSessionDaysTable {
  id: Generated<number>
  teacher_id: number
  classroom_id: number
  weekday: number
  created_at: Timestamp
}

export interface ClassroomStudentsTable {
  id: Generated<number>
  classroom_id: number
  student_id: number
  primary: Generated<boolean>
  joined_at: Timestamp
  left_at: Timestamp | null
  joined_via: string
  removed_at: Timestamp | null
  removed_by_id: number | null
}

export interface ClassroomsTable {
  id: Generated<number>
  public_id: string
  school_id: number
  level_id: number
  series_id: number | null
  name: string
  school_year: string
  status: Generated<string>
  archived_at: Timestamp | null
  max_students: Generated<number>
  created_at: Timestamp
  updated_at: Timestamp
  link_token: Generated<string>
  link_token_rotated_at: Timestamp | null
  join_code: Generated<string>
  study_room_pilot: Generated<boolean>
}

export interface CoursesTable {
  id: Generated<number>
  slug: string
  name: string
  subtitle: string | null
  level_id: number
  material_id: number
  series_id: number | null
  author_id: number
  status: Generated<string>
  published_at: Timestamp | null
  archived_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
  figures: Generated<unknown>
  sheet_theme: Generated<string>
}

export interface CrmAccountsTable {
  id: Generated<number>
  school_id: number
  stage: Generated<string>
  owner_id: number | null
  lost_reason: string | null
  stage_changed_at: Timestamp
  created_at: Timestamp
  updated_at: Timestamp
}

export interface CrmContactsTable {
  id: Generated<number>
  public_id: string
  school_id: number
  full_name: string
  position: string
  phone: string | null
  note: string | null
  created_by_id: number
  archived_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface CrmFollowUpsTable {
  id: Generated<number>
  public_id: string
  school_id: number
  assignee_id: number
  due_on: string
  reason: string
  status: Generated<string>
  done_at: Timestamp | null
  done_by_id: number | null
  created_by_id: number
  interaction_id: number | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface CrmGenerationsTable {
  id: Generated<number>
  public_id: string
  school_id: number
  kind: string
  status: Generated<string>
  requested_by_id: number
  follow_up_id: number | null
  input_fingerprint: string | null
  content: string | null
  error_code: string | null
  model: string | null
  input_tokens: number | null
  output_tokens: number | null
  duration_ms: number | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface CrmInteractionsTable {
  id: Generated<number>
  public_id: string
  school_id: number
  author_id: number
  kind: string
  occurred_at: Timestamp
  contact_id: number | null
  contact_name: string | null
  outcome: string
  next_step: string | null
  note: string | null
  source: Generated<string>
  created_at: Timestamp
  updated_at: Timestamp
}

export interface DrenasTable {
  id: Generated<number>
  public_id: string
  name: string
  slug: string
  created_at: Timestamp
  updated_at: Timestamp
}

export interface EssentialReadsTable {
  id: Generated<number>
  student_id: number
  essential_id: number
  first_read_at: Timestamp
  last_read_at: Timestamp
  created_at: Timestamp
  updated_at: Timestamp
}

export interface EssentialsTable {
  id: Generated<number>
  course_id: number
  slug: string
  name: string
  subtitle: string | null
  position: number
  author_id: number
  status: Generated<string>
  published_at: Timestamp | null
  archived_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
  sheet: Generated<unknown>
}

export interface ExerciseBadgesTable {
  id: Generated<number>
  student_id: number
  exercise_id: number
  exercise_session_id: number
  level: string
  awarded_at: Timestamp
  created_at: Timestamp
  updated_at: Timestamp
}

export interface ExerciseSessionsTable {
  id: Generated<number>
  public_id: string
  student_id: number
  exercise_id: number
  status: Generated<string>
  question_count: number
  answered_count: Generated<number>
  correct_count: Generated<number>
  progress_percent: Generated<number>
  score_percent: number | null
  kind: Generated<string>
  knowledge_gap_id: number | null
  classroom_assignment_id: number | null
  started_at: Timestamp
  completed_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
  hinted_question_ids: Generated<number[]>
  client_copy_id: string | null
  received_at: Timestamp | null
}

export interface ExercisesTable {
  id: Generated<number>
  public_id: string
  essential_id: number | null
  title: string
  statement: string | null
  exercise_type: Generated<string>
  position: number
  author_id: number
  status: Generated<string>
  published_at: Timestamp | null
  archived_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
  course_id: number
  statement_blocks: unknown
  figure_key: string | null
  subject_id: number | null
  hint: string | null
}

export interface GrowthVisitsTable {
  id: Generated<number>
  source: string
  campaign: string | null
  student_id: number | null
  created_at: Timestamp
}

export interface HealthSamplesTable {
  id: Generated<number>
  hour: Timestamp
  kind: string
  key: string
  count: number
  failures: Generated<number>
  duration_ms_sum: Generated<number>
  duration_ms_max: Generated<number>
  le_100: Generated<number>
  le_200: Generated<number>
  le_300: Generated<number>
  le_500: Generated<number>
  le_750: Generated<number>
  le_1000: Generated<number>
  le_1500: Generated<number>
  le_2000: Generated<number>
  le_3000: Generated<number>
  le_10000: Generated<number>
  gt_10000: Generated<number>
}

export interface ImportReportsTable {
  id: Generated<number>
  public_id: string
  kind: string
  format_version: number | null
  checksum_sha256: string | null
  status: Generated<string>
  total_count: Generated<number>
  processed_count: Generated<number>
  imported_count: Generated<number>
  skipped_count: Generated<number>
  error_count: Generated<number>
  details: Generated<unknown>
  import_errors: Generated<unknown>
  imported_by_id: number
  started_at: Timestamp | null
  finished_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
  files: Generated<unknown>
}

export interface InvitationsTable {
  id: Generated<number>
  kind: string
  contact: string
  team_role: string | null
  school_id: number | null
  position: string | null
  invited_by_id: number | null
  token_digest: string
  expires_at: Timestamp
  accepted_at: Timestamp | null
  accepted_user_id: number | null
  revoked_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface KnowledgeGapsTable {
  id: Generated<number>
  public_id: string
  student_id: number
  essential_id: number
  source_session_id: number
  status: Generated<string>
  failed_sessions_count: Generated<number>
  resolved_at: Timestamp | null
  resolved_by_session_id: number | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface KnownDeviceAccountsTable {
  id: Generated<number>
  known_device_id: number
  user_id: number
  public_id: string
  last_used_at: Timestamp
  created_at: Timestamp
}

export interface KnownDevicesTable {
  id: Generated<number>
  token_digest: string
  created_at: Timestamp
}

export interface LevelSeriesTable {
  id: Generated<number>
  level_id: number
  series_id: number
  created_at: Timestamp
}

export interface LevelsTable {
  id: Generated<number>
  name: string
  slug: string
  position: number
  cycle: string
  created_at: Timestamp
  updated_at: Timestamp
  study_room_pilot: Generated<boolean>
}

export interface LoginAttemptsTable {
  id: Generated<number>
  contact: string
  user_id: number | null
  ip_address: string | null
  succeeded: boolean
  kind: string
  created_at: Timestamp
}

export interface MaterialsTable {
  id: Generated<number>
  name: string
  shortname: string
  slug: string
  category: string
  created_at: Timestamp
  updated_at: Timestamp
  position: number | null
}

export interface MessageClassroomsTable {
  id: Generated<number>
  message_id: number
  classroom_id: number
}

export interface MessageDismissalsTable {
  id: Generated<number>
  message_id: number
  user_id: number
  dismissed_at: Timestamp
}

export interface MessageIllustrationsTable {
  id: Generated<number>
  public_id: string
  name: string
  view_box: string
  shapes: unknown
  created_by_id: number
  retired_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface MessagesTable {
  id: Generated<number>
  public_id: string
  author_id: number
  title: string
  body: string
  audience: string
  school_id: number | null
  status: string
  illustration: string | null
  published_at: Timestamp | null
  ends_at: Timestamp | null
  edited_at: Timestamp | null
  withdrawn_at: Timestamp | null
  withdrawn_by_id: number | null
  created_at: Timestamp
  updated_at: Timestamp
  theme: Generated<string>
  illustration_id: number | null
  push_requested: Generated<boolean>
}

export interface OfflinePackDeliveriesTable {
  id: Generated<number>
  student_id: number
  exercise_id: number
  first_delivered_at: Timestamp
  last_delivered_at: Timestamp
  created_at: Timestamp
  updated_at: Timestamp
}

export interface PinRecoveryCodesTable {
  id: Generated<number>
  user_id: number
  issued_by_id: number
  code_digest: string
  expires_at: Timestamp
  failed_attempts: Generated<number>
  used_at: Timestamp | null
  revoked_at: Timestamp | null
  created_at: Timestamp
}

export interface PrivateStudyRoomInvitationsTable {
  id: Generated<number>
  private_study_room_id: number
  public_id: string
  code_digest: string
  role: string
  guest_name: string | null
  expires_at: Timestamp
  activated_at: Timestamp | null
  revoked_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface PrivateStudyRoomMembershipsTable {
  id: Generated<number>
  private_study_room_id: number
  student_id: number
  admin: Generated<boolean>
  revoked_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface PrivateStudyRoomsTable {
  id: Generated<number>
  public_id: string
  name: string
  owner_id: number
  created_at: Timestamp
  updated_at: Timestamp
}

export interface PushApprovalRecipientsTable {
  id: Generated<number>
  push_approval_id: number
  user_id: number
  object_key: string
}

export interface PushApprovalsTable {
  id: Generated<number>
  on_date: string
  motive: string
  approved_by_id: number
  approved_at: Timestamp
  recipients_count: Generated<number>
}

export interface PushDeliveriesTable {
  id: Generated<number>
  user_id: number
  motive: string
  object_key: string
  sent_at: Timestamp
  status: string
}

export interface PushMotiveSettingChangesTable {
  id: Generated<number>
  motive: string
  automatic: boolean
  changed_by_id: number
  changed_at: Timestamp
}

export interface PushMotiveSettingsTable {
  id: Generated<number>
  motive: string
  automatic: Generated<boolean>
  updated_by_id: number
  updated_at: Timestamp
}

export interface PushPreferencesTable {
  id: Generated<number>
  user_id: number
  turned_off_at: Timestamp | null
  invitation_postponed_until: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface PushSubscriptionsTable {
  id: Generated<number>
  user_id: number
  session_id: number | null
  endpoint: string
  p256dh: string
  auth: string
  last_success_at: Timestamp | null
  failure_count: Generated<number>
  created_at: Timestamp
  updated_at: Timestamp
}

export interface QuestionAttemptsTable {
  id: Generated<number>
  exercise_session_id: number
  question_id: number
  selected_answer_ids: number[]
  correct: boolean
  answered_at: Timestamp
  response_text: string | null
  unanswered: Generated<boolean>
  blank_responses: Generated<string[]>
  blank_results: Generated<boolean[]>
}

export interface QuestionImagesTable {
  id: Generated<number>
  public_id: string
  question_id: number | null
  alt: string | null
  content_type: string
  byte_size: number
  width: number
  height: number
  created_at: Timestamp
  updated_at: Timestamp
}

export interface QuestionsTable {
  id: Generated<number>
  exercise_id: number
  position: number
  content: string
  explanation: string | null
  question_type: string
  created_at: Timestamp
  updated_at: Timestamp
  image_description: string | null
  numeric_tolerance: number | null
  points: Generated<number>
  unit: string | null
  starter: string | null
  criteria: Generated<string[]>
  hint: string | null
}

export interface ReferralSharesTable {
  id: Generated<number>
  user_id: number
  channel: string
  created_at: Generated<Timestamp>
}

export interface ReferralsTable {
  id: Generated<number>
  referrer_id: number
  referee_id: number
  school_id: number
  source: string
  created_at: Generated<Timestamp>
}

export interface RevisionCampaignContactsTable {
  id: Generated<number>
  revision_campaign_id: number
  phone: string
  created_at: Timestamp
}

export interface RevisionCampaignDestinationsTable {
  id: Generated<number>
  public_id: string
  revision_campaign_id: number
  url: string
  author_id: number
  created_at: Timestamp
}

export interface RevisionCampaignsTable {
  id: Generated<number>
  public_id: string
  essential_id: number | null
  short_path: string
  status: Generated<string>
  author_id: number
  published_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface SchoolHolidaysTable {
  id: Generated<number>
  public_id: string
  starts_on: string
  ends_on: string
  label: string
  created_at: Timestamp
  updated_at: Timestamp
}

export interface SchoolJoinRequestsTable {
  id: Generated<number>
  public_id: string
  teacher_id: number
  school_id: number
  status: Generated<string>
  decided_at: Timestamp | null
  decided_by_id: number | null
  decided_via: string | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface SchoolStaffsTable {
  id: Generated<number>
  user_id: number
  school_id: number
  invited_by_id: number | null
  created_at: Timestamp
  joined_via: Generated<string>
  archived_at: Timestamp | null
  archived_by_id: number | null
  position: string
}

export interface SchoolsTable {
  id: Generated<number>
  public_id: string
  drena_id: number
  name: string
  sigle: string | null
  school_type: string
  cycle: Generated<string>
  status: Generated<string>
  created_at: Timestamp
  updated_at: Timestamp
  school_code: string
  school_code_rotated_at: Timestamp | null
  national_code: string | null
  direction_invite_token: Generated<string>
  team_invite_token: Generated<string>
}

export interface SeriesTable {
  id: Generated<number>
  name: string
  slug: string
  created_at: Timestamp
  updated_at: Timestamp
}

export interface SessionsTable {
  id: Generated<number>
  user_id: number
  token_digest: string
  ip_address: string | null
  user_agent: string | null
  created_at: Timestamp
  last_seen_at: Timestamp
  second_factor_verified_at: Timestamp | null
  current_school_id: number | null
}

export interface SignupAttributionsTable {
  id: Generated<number>
  student_id: number
  classroom_id: number
  source: string
  inviter_id: number | null
  created_at: Generated<Timestamp>
}

export interface SolidCableMessagesTable {
  id: Generated<number>
  channel: Buffer
  payload: Buffer
  created_at: Timestamp
  channel_hash: number
}

export interface SolidCacheEntriesTable {
  id: Generated<number>
  key: Buffer
  value: Buffer
  created_at: Timestamp
  key_hash: number
  byte_size: number
}

export interface SolidQueueBatchExecutionsTable {
  id: Generated<number>
  job_id: number
  batch_id: number
  created_at: Timestamp
}

export interface SolidQueueBatchesTable {
  id: Generated<number>
  active_job_batch_id: string | null
  description: string | null
  on_finish: string | null
  on_success: string | null
  on_failure: string | null
  metadata: string | null
  total_jobs: Generated<number>
  completed_jobs: Generated<number>
  failed_jobs: Generated<number>
  enqueued_at: Timestamp | null
  finished_at: Timestamp | null
  failed_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface SolidQueueBlockedExecutionsTable {
  id: Generated<number>
  job_id: number
  queue_name: string
  priority: Generated<number>
  concurrency_key: string
  expires_at: Timestamp
  created_at: Timestamp
}

export interface SolidQueueClaimedExecutionsTable {
  id: Generated<number>
  job_id: number
  process_id: number | null
  created_at: Timestamp
}

export interface SolidQueueFailedExecutionsTable {
  id: Generated<number>
  job_id: number
  error: string | null
  created_at: Timestamp
}

export interface SolidQueueJobsTable {
  id: Generated<number>
  queue_name: string
  class_name: string
  arguments: string | null
  priority: Generated<number>
  active_job_id: string | null
  scheduled_at: Timestamp | null
  finished_at: Timestamp | null
  concurrency_key: string | null
  created_at: Timestamp
  updated_at: Timestamp
  batch_id: number | null
}

export interface SolidQueuePausesTable {
  id: Generated<number>
  queue_name: string
  created_at: Timestamp
}

export interface SolidQueueProcessesTable {
  id: Generated<number>
  kind: string
  last_heartbeat_at: Timestamp
  supervisor_id: number | null
  pid: number
  hostname: string | null
  metadata: string | null
  created_at: Timestamp
  name: string
}

export interface SolidQueueReadyExecutionsTable {
  id: Generated<number>
  job_id: number
  queue_name: string
  priority: Generated<number>
  created_at: Timestamp
}

export interface SolidQueueRecurringExecutionsTable {
  id: Generated<number>
  job_id: number
  task_key: string
  run_at: Timestamp
  created_at: Timestamp
}

export interface SolidQueueRecurringTasksTable {
  id: Generated<number>
  key: string
  schedule: string
  command: string | null
  class_name: string | null
  arguments: string | null
  queue_name: string | null
  priority: Generated<number | null>
  static: Generated<boolean>
  description: string | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface SolidQueueScheduledExecutionsTable {
  id: Generated<number>
  job_id: number
  queue_name: string
  priority: Generated<number>
  scheduled_at: Timestamp
  created_at: Timestamp
}

export interface SolidQueueSemaphoresTable {
  id: Generated<number>
  key: string
  value: Generated<number>
  expires_at: Timestamp
  created_at: Timestamp
  updated_at: Timestamp
}

export interface StudentInviteCodesTable {
  id: Generated<number>
  student_id: number
  code: string
  created_at: Generated<Timestamp>
}

export interface StudyRoomAnswerKeysTable {
  id: Generated<number>
  study_room_session_id: number
  entries: Generated<unknown>
  published_by_id: number | null
  published_by_invitation_id: number | null
  published_at: Timestamp
  created_at: Timestamp
  updated_at: Timestamp
}

export interface StudyRoomCopiesTable {
  id: Generated<number>
  study_room_session_id: number
  student_id: number
  answers: Generated<unknown>
  revision: Generated<number>
  saved_at: Timestamp
  frozen_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface StudyRoomGradesTable {
  id: Generated<number>
  study_room_session_id: number
  student_id: number
  mark: number | null
  comment: string | null
  graded_by_id: number | null
  graded_by_invitation_id: number | null
  created_at: Timestamp
  updated_at: Timestamp
  question_points: Generated<unknown>
}

export interface StudyRoomMutesTable {
  id: Generated<number>
  classroom_id: number
  student_id: number
  teacher_id: number
  expires_at: Timestamp
  created_at: Timestamp
  updated_at: Timestamp
}

export interface StudyRoomParticipationsTable {
  id: Generated<number>
  study_room_session_id: number
  student_id: number
  removed_at: Timestamp | null
  removed_by_id: number | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface StudyRoomPostsTable {
  id: Generated<number>
  public_id: string
  classroom_id: number | null
  private_study_room_id: number | null
  author_id: number | null
  author_invitation_id: number | null
  reply_to_id: number | null
  study_room_session_id: number | null
  hidden_by_id: number | null
  hidden_at: Timestamp | null
  kind: string
  body: string
  created_at: Timestamp
  updated_at: Timestamp
}

export interface StudyRoomReportsTable {
  id: Generated<number>
  study_room_post_id: number
  reporter_id: number
  resolved_by_id: number | null
  resolved_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface StudyRoomSessionsTable {
  id: Generated<number>
  public_id: string
  classroom_id: number | null
  private_study_room_id: number | null
  organizer_id: number | null
  organizer_invitation_id: number | null
  course_id: number | null
  sheet_key: string | null
  exercise_public_ids: Generated<string[]>
  custom_questions: Generated<unknown>
  title: string
  instructions: Generated<string>
  starts_at: Timestamp
  ends_at: Timestamp
  created_at: Timestamp
  updated_at: Timestamp
  closed_at: Timestamp | null
}

export interface StudyRoomSubjectsTable {
  id: Generated<number>
  study_room_session_id: number
  questions: Generated<unknown>
  corrections: Generated<unknown>
  frozen_at: Timestamp
  created_at: Timestamp
  updated_at: Timestamp
}

export interface SubjectsTable {
  id: Generated<number>
  course_id: number
  position: number
  title: string
  notions: string
  created_at: Timestamp
  updated_at: Timestamp
}

export interface TeacherClassroomsTable {
  id: Generated<number>
  teacher_id: number
  classroom_id: number
  created_at: Timestamp
}

export interface TeacherProfilesTable {
  id: Generated<number>
  user_id: number
  onboarding_completed_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
  referral_token: Generated<string>
  joined_via: string
}

export interface TeacherSchoolDeparturesTable {
  id: Generated<number>
  teacher_id: number
  school_id: number
  detached_by_id: number
  detached_at: Timestamp
  reinstated_by_id: number | null
  reinstated_at: Timestamp | null
}

export interface TeacherSchoolMaterialsTable {
  id: Generated<number>
  teacher_id: number
  school_id: number
  material_id: number
  created_at: Timestamp
}

export interface TeacherSchoolsTable {
  id: Generated<number>
  teacher_id: number
  school_id: number
  primary: Generated<boolean>
  created_at: Timestamp
  invite_token: Generated<string>
}

export interface TotpCredentialsTable {
  id: Generated<number>
  user_id: number
  secret: string
  confirmed_at: Timestamp | null
  last_used_step: number | null
  created_at: Timestamp
  updated_at: Timestamp
}

export interface UsersTable {
  id: Generated<number>
  public_id: string
  last_name: string
  first_name: string
  contact: string | null
  gender: string
  role: string
  team_role: string | null
  pin_digest: string
  anonymized_at: Timestamp | null
  created_at: Timestamp
  updated_at: Timestamp
  app_opened_at: Timestamp | null
  android_opened_at: Timestamp | null
  origin_source: string | null
  origin_campaign: string | null
  origin_visitor_id: string | null
  origin_seen_at: Timestamp | null
}

export interface DB {
  account_deletion_requests: AccountDeletionRequestsTable
  action_text_rich_texts: ActionTextRichTextsTable
  active_storage_attachments: ActiveStorageAttachmentsTable
  active_storage_blobs: ActiveStorageBlobsTable
  active_storage_variant_records: ActiveStorageVariantRecordsTable
  analytics_daily_actives: AnalyticsDailyActivesTable
  analytics_daily_counts: AnalyticsDailyCountsTable
  analytics_daily_presences: AnalyticsDailyPresencesTable
  analytics_events: AnalyticsEventsTable
  analytics_student_facts: AnalyticsStudentFactsTable
  analytics_teacher_facts: AnalyticsTeacherFactsTable
  analytics_user_interviews: AnalyticsUserInterviewsTable
  analytics_weekly_actives: AnalyticsWeeklyActivesTable
  answers: AnswersTable
  article_images: ArticleImagesTable
  articles: ArticlesTable
  audit_events: AuditEventsTable
  backup_codes: BackupCodesTable
  billing_activation_cards: BillingActivationCardsTable
  billing_card_batches: BillingCardBatchesTable
  billing_relay_point_schools: BillingRelayPointSchoolsTable
  billing_relay_points: BillingRelayPointsTable
  billing_remittances: BillingRemittancesTable
  classroom_assignments: ClassroomAssignmentsTable
  classroom_plan_entries: ClassroomPlanEntriesTable
  classroom_session_days: ClassroomSessionDaysTable
  classroom_students: ClassroomStudentsTable
  classrooms: ClassroomsTable
  courses: CoursesTable
  crm_accounts: CrmAccountsTable
  crm_contacts: CrmContactsTable
  crm_follow_ups: CrmFollowUpsTable
  crm_generations: CrmGenerationsTable
  crm_interactions: CrmInteractionsTable
  drenas: DrenasTable
  essential_reads: EssentialReadsTable
  essentials: EssentialsTable
  exercise_badges: ExerciseBadgesTable
  exercise_sessions: ExerciseSessionsTable
  exercises: ExercisesTable
  growth_visits: GrowthVisitsTable
  health_samples: HealthSamplesTable
  import_reports: ImportReportsTable
  invitations: InvitationsTable
  knowledge_gaps: KnowledgeGapsTable
  known_device_accounts: KnownDeviceAccountsTable
  known_devices: KnownDevicesTable
  level_series: LevelSeriesTable
  levels: LevelsTable
  login_attempts: LoginAttemptsTable
  materials: MaterialsTable
  message_classrooms: MessageClassroomsTable
  message_dismissals: MessageDismissalsTable
  message_illustrations: MessageIllustrationsTable
  messages: MessagesTable
  offline_pack_deliveries: OfflinePackDeliveriesTable
  pin_recovery_codes: PinRecoveryCodesTable
  private_study_room_invitations: PrivateStudyRoomInvitationsTable
  private_study_room_memberships: PrivateStudyRoomMembershipsTable
  private_study_rooms: PrivateStudyRoomsTable
  push_approval_recipients: PushApprovalRecipientsTable
  push_approvals: PushApprovalsTable
  push_deliveries: PushDeliveriesTable
  push_motive_setting_changes: PushMotiveSettingChangesTable
  push_motive_settings: PushMotiveSettingsTable
  push_preferences: PushPreferencesTable
  push_subscriptions: PushSubscriptionsTable
  question_attempts: QuestionAttemptsTable
  question_images: QuestionImagesTable
  questions: QuestionsTable
  referral_shares: ReferralSharesTable
  referrals: ReferralsTable
  revision_campaign_contacts: RevisionCampaignContactsTable
  revision_campaign_destinations: RevisionCampaignDestinationsTable
  revision_campaigns: RevisionCampaignsTable
  school_holidays: SchoolHolidaysTable
  school_join_requests: SchoolJoinRequestsTable
  school_staffs: SchoolStaffsTable
  schools: SchoolsTable
  series: SeriesTable
  sessions: SessionsTable
  signup_attributions: SignupAttributionsTable
  solid_cable_messages: SolidCableMessagesTable
  solid_cache_entries: SolidCacheEntriesTable
  solid_queue_batch_executions: SolidQueueBatchExecutionsTable
  solid_queue_batches: SolidQueueBatchesTable
  solid_queue_blocked_executions: SolidQueueBlockedExecutionsTable
  solid_queue_claimed_executions: SolidQueueClaimedExecutionsTable
  solid_queue_failed_executions: SolidQueueFailedExecutionsTable
  solid_queue_jobs: SolidQueueJobsTable
  solid_queue_pauses: SolidQueuePausesTable
  solid_queue_processes: SolidQueueProcessesTable
  solid_queue_ready_executions: SolidQueueReadyExecutionsTable
  solid_queue_recurring_executions: SolidQueueRecurringExecutionsTable
  solid_queue_recurring_tasks: SolidQueueRecurringTasksTable
  solid_queue_scheduled_executions: SolidQueueScheduledExecutionsTable
  solid_queue_semaphores: SolidQueueSemaphoresTable
  student_invite_codes: StudentInviteCodesTable
  study_room_answer_keys: StudyRoomAnswerKeysTable
  study_room_copies: StudyRoomCopiesTable
  study_room_grades: StudyRoomGradesTable
  study_room_mutes: StudyRoomMutesTable
  study_room_participations: StudyRoomParticipationsTable
  study_room_posts: StudyRoomPostsTable
  study_room_reports: StudyRoomReportsTable
  study_room_sessions: StudyRoomSessionsTable
  study_room_subjects: StudyRoomSubjectsTable
  subjects: SubjectsTable
  teacher_classrooms: TeacherClassroomsTable
  teacher_profiles: TeacherProfilesTable
  teacher_school_departures: TeacherSchoolDeparturesTable
  teacher_school_materials: TeacherSchoolMaterialsTable
  teacher_schools: TeacherSchoolsTable
  totp_credentials: TotpCredentialsTable
  users: UsersTable
}
