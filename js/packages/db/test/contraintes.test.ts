import { afterAll, beforeAll, expect, test } from "vitest"
import { db, sql } from "../src/index.ts"
import { useTestDatabase } from "../src/testing/index.ts"

// Les listes de ce fichier sont comparées au catalogue de PostgreSQL dans les deux sens : une règle retirée le fait échouer, une règle ajoutée aussi.

/** Toute unicité hors clé primaire, public_id et slug : « colonnes [NULLS NOT DISTINCT] [WHERE condition] ». */
const UNIQUES: Record<string, string[]> = {
  account_deletion_requests: ["user_id WHERE status = 'pending'"],
  action_text_rich_texts: ["record_type record_id name"],
  analytics_daily_actives: ["day role school_id all_schools NULLS NOT DISTINCT"],
  analytics_daily_counts: ["day name role school_id classroom_id source NULLS NOT DISTINCT"],
  analytics_daily_presences: ["user_id day"],
  analytics_events: ["name dedup_key WHERE dedup_key IS NOT NULL"],
  analytics_student_facts: ["user_id"],
  analytics_teacher_facts: ["user_id"],
  analytics_user_interviews: ["user_id"],
  analytics_weekly_actives: ["week_start role user_id school_id classroom_id NULLS NOT DISTINCT"],
  answers: ["question_id position"],
  billing_activation_cards: ["code", "serial", "student_id valid_until WHERE state = 'activated'"],
  billing_relay_point_schools: ["relay_point_id school_id"],
  classroom_assignments: ["classroom_id assignable_type assignable_id WHERE status = 'active'"],
  classroom_plan_entries: ["school_type level_id WHERE series_id IS NULL", "school_type level_id series_id WHERE series_id IS NOT NULL"],
  classroom_session_days: ["teacher_id classroom_id weekday"],
  classroom_students: ["classroom_id student_id", "student_id WHERE primary AND left_at IS NULL"],
  classrooms: ["join_code", "link_token", "school_id school_year name"],
  courses: ["level_id material_id name WHERE series_id IS NULL", "level_id material_id series_id name WHERE series_id IS NOT NULL"],
  crm_accounts: ["school_id"],
  crm_generations: ["school_id kind WHERE status = 'pending'"],
  drenas: ["name"],
  essential_reads: ["student_id essential_id"],
  essentials: ["course_id name", "course_id position"],
  exercise_badges: ["student_id exercise_id"],
  exercise_sessions: ["student_id client_copy_id", "student_id exercise_id WHERE status = 'started'"],
  exercises: ["course_id position"],
  growth_visits: ["student_id"],
  health_samples: ["hour kind key"],
  import_reports: ["kind WHERE status = ANY ARRAY['queued', 'validating', 'importing']"],
  invitations: ["kind contact WHERE accepted_at IS NULL AND revoked_at IS NULL", "token_digest"],
  knowledge_gaps: ["student_id essential_id WHERE status = 'pending'"],
  known_device_accounts: ["known_device_id user_id"],
  known_devices: ["token_digest"],
  level_series: ["level_id series_id"],
  levels: ["name", "position"],
  materials: ["name", "shortname"],
  message_classrooms: ["message_id classroom_id"],
  message_dismissals: ["message_id user_id"],
  offline_pack_deliveries: ["student_id exercise_id"],
  pin_recovery_codes: ["user_id WHERE used_at IS NULL AND revoked_at IS NULL"],
  private_study_room_invitations: ["code_digest"],
  private_study_room_memberships: ["private_study_room_id student_id"],
  push_approval_recipients: ["push_approval_id user_id object_key"],
  push_approvals: ["on_date motive"],
  push_deliveries: ["user_id motive object_key"],
  push_motive_settings: ["motive"],
  push_preferences: ["user_id"],
  push_subscriptions: ["endpoint"],
  question_attempts: ["exercise_session_id question_id"],
  question_images: ["question_id WHERE question_id IS NOT NULL"],
  questions: ["exercise_id position"],
  referrals: ["referee_id"],
  revision_campaign_contacts: ["revision_campaign_id phone"],
  revision_campaigns: ["short_path"],
  school_join_requests: ["teacher_id"],
  school_staffs: ["school_id WHERE position = 'head' AND archived_at IS NULL", "user_id"],
  schools: ["direction_invite_token", "drena_id name", "national_code WHERE national_code IS NOT NULL", "school_code", "team_invite_token"],
  series: ["name"],
  sessions: ["token_digest"],
  signup_attributions: ["student_id"],
  student_invite_codes: ["code", "student_id"],
  study_room_answer_keys: ["study_room_session_id"],
  study_room_copies: ["study_room_session_id student_id"],
  study_room_grades: ["study_room_session_id student_id"],
  study_room_mutes: ["classroom_id student_id"],
  study_room_participations: ["study_room_session_id student_id"],
  study_room_reports: ["study_room_post_id reporter_id"],
  study_room_subjects: ["study_room_session_id"],
  subjects: ["course_id position"],
  teacher_classrooms: ["teacher_id classroom_id"],
  teacher_profiles: ["referral_token", "user_id"],
  teacher_school_departures: ["teacher_id school_id WHERE reinstated_at IS NULL"],
  teacher_school_materials: ["teacher_id school_id material_id"],
  teacher_schools: ["invite_token", "teacher_id WHERE primary", "teacher_id school_id"],
  totp_credentials: ["user_id"],
  users: ["contact WHERE contact IS NOT NULL"],
}

/** Toute colonne dont un CHECK liste les valeurs permises. */
const ENUMERATIONS: Record<string, string> = {
  "account_deletion_requests.status": "pending processed cancelled",
  "analytics_daily_actives.role": "student teacher school_admin",
  "analytics_events.name":
    "visit_landed signup_started signup_completed classroom_joined login_succeeded lesson_read exercise_started exercise_completed class_created assignment_created active_day app_opened pwa_installed push_sent push_opened share_clicked invite_opened referral_signup card_activated card_cancelled remittance_recorded revision_sheet_opened notion_practice_started notion_practice_completed revision_contact_submitted revision_pdf_requested whatsapp_group_clicked followup_viewed reminder_sent class_link_shared school_joined exercise_abandoned correction_opened remediation_assigned study_room_created study_room_joined study_room_session_completed study_room_reported announcement_published announcement_viewed offline_copy_downloaded offline_copy_synced push_opted_out pin_reset_requested pin_reset_completed help_requested feature_interest empty_state_seen",
  "analytics_events.role": "student teacher school_admin team",
  "analytics_weekly_actives.role": "student teacher",
  "article_images.content_type": "image/jpeg image/png image/webp",
  "articles.signature": "team author",
  "articles.status": "draft published archived",
  "billing_activation_cards.state": "issued activated cancelled",
  "classroom_assignments.status": "active archived",
  "classroom_assignments.assignable_type": "Exercise",
  "classroom_plan_entries.school_type": "public private",
  "classroom_students.joined_via": "standard link code",
  "classrooms.status": "active archived",
  "courses.sheet_theme": "blue teal burgundy",
  "courses.status": "draft published archived",
  "crm_accounts.lost_reason": "price equipment network calendar competitor no_interest other",
  "crm_accounts.stage": "prospect demo_done subscribed lost",
  "crm_contacts.position": "director censor educator teacher founder other",
  "crm_follow_ups.status": "open done",
  "crm_generations.kind": "briefing dictation whatsapp_draft pedagogy_report",
  "crm_generations.status": "pending done failed",
  "crm_interactions.kind": "call whatsapp visit demo other",
  "crm_interactions.outcome": "positive neutral negative",
  "crm_interactions.source": "manual dictation",
  "essentials.status": "draft published archived",
  "exercise_badges.level": "bronze silver gold diamond",
  "exercise_sessions.kind": "standard remediation",
  "exercise_sessions.status": "started completed abandoned",
  "exercises.exercise_type": "fixation evaluation",
  "exercises.status": "draft published archived",
  "health_samples.kind": "request job error",
  "import_reports.kind": "schools course_tree exercises classrooms drenas school_codes classroom_links",
  "import_reports.status": "queued validating importing completed rejected failed",
  "invitations.kind": "team school_staff",
  "invitations.position": "head deputy educator secretary",
  "invitations.team_role": "admin content field",
  "knowledge_gaps.status": "pending remediated self_corrected",
  "levels.cycle": "first second",
  "login_attempts.kind": "pin second_factor",
  "materials.category": "literature science other",
  "messages.audience": "all students teachers school_admins classrooms",
  "messages.illustration": "info calendar homework sheets exam meeting celebration holidays",
  "messages.status": "draft scheduled published archived withdrawn",
  "messages.theme": "ciel lagune menthe citron mangue corail hibiscus lavande indigo nuit",
  "private_study_room_invitations.role": "student teacher",
  "push_approvals.motive": "quiz_prep assignment_due assignment_new unfinished result inactive",
  "push_deliveries.motive": "inactive assignment_due assignment_new quiz_prep announcement result unfinished teacher_assignment",
  "push_deliveries.status": "delivered gone retry failed disabled not_configured",
  "push_motive_setting_changes.motive":
    "quiz_prep assignment_due assignment_new announcement unfinished result inactive teacher_assignment",
  "push_motive_settings.motive": "quiz_prep assignment_due assignment_new announcement unfinished result inactive teacher_assignment",
  "question_images.content_type": "image/jpeg image/png image/webp",
  "questions.question_type":
    "true_false single_choice multiple_correct_2 multiple_correct_3 fill_blank numeric ordering matching select written notebook",
  "referral_shares.channel": "whatsapp sms copy native",
  "referrals.source": "link sponsor",
  "revision_campaigns.status": "draft active closed",
  "school_join_requests.decided_via": "team sponsor auto",
  "school_join_requests.status": "pending approved rejected",
  "school_staffs.joined_via": "invitation code",
  "school_staffs.position": "head deputy educator secretary",
  "schools.cycle": "first both",
  "schools.school_type": "public private mixed",
  "schools.status": "draft active inactive",
  "signup_attributions.source": "qr student_invite teacher_link code cold",
  "study_room_posts.kind": "message announcement",
  "teacher_profiles.joined_via": "standard colleague direction team code",
  "users.gender": "male female",
  "users.role": "student teacher school_admin team",
  "users.team_role": "admin content field",
}

/** Les seules suppressions qui ne sont pas refusées ; toute autre clé étrangère est en RESTRICT. */
const CASCADES = `
  analytics_daily_presences.user_id>users analytics_user_interviews.user_id>users backup_codes.user_id>users login_attempts.user_id>users
  pin_recovery_codes.user_id>users sessions.user_id>users totp_credentials.user_id>users
  crm_accounts.school_id>schools crm_contacts.school_id>schools crm_follow_ups.school_id>schools
  crm_generations.school_id>schools crm_interactions.school_id>schools
  essential_reads.essential_id>essentials message_classrooms.message_id>messages message_dismissals.message_id>messages
  known_device_accounts.known_device_id>known_devices known_device_accounts.user_id>users
  push_approval_recipients.push_approval_id>push_approvals push_approval_recipients.user_id>users
  signup_attributions.student_id>users student_invite_codes.student_id>users`
const NULLIFIES = `
  analytics_user_interviews.updated_by_id>users growth_visits.student_id>users push_subscriptions.session_id>sessions
  revision_campaigns.essential_id>essentials sessions.current_school_id>schools signup_attributions.inviter_id>users`

const PUBLIC_IDS = `article_images articles billing_activation_cards billing_card_batches billing_relay_points billing_remittances
  classroom_assignments classrooms crm_contacts crm_follow_ups crm_generations crm_interactions drenas exercise_sessions exercises
  import_reports knowledge_gaps known_device_accounts message_illustrations messages private_study_room_invitations private_study_rooms
  question_images revision_campaign_destinations revision_campaigns school_holidays school_join_requests schools study_room_posts
  study_room_sessions users`
const SLUGS = "articles courses drenas essentials levels materials series"

const HEX_TOKEN = "character varying(12) not null default substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 12)"
/** Type, caractère obligatoire et valeur par défaut des colonnes dont une règle dépend. */
const COLUMNS: Record<string, string> = {
  "article_images.alt": "character varying(150)",
  "articles.cover_alt": "character varying(150)",
  "articles.excerpt": "character varying(200)",
  "articles.slug": "character varying(140) not null",
  "articles.title": "character varying(120) not null",
  "classroom_assignments.due_on": "date",
  "classroom_students.joined_via": "character varying not null",
  "classrooms.link_token": HEX_TOKEN,
  "classrooms.link_token_rotated_at": "timestamp(6) without time zone",
  "message_illustrations.name": "character varying(30) not null",
  "message_illustrations.shapes": "jsonb not null",
  "message_illustrations.view_box": "character varying not null",
  "messages.illustration": "character varying",
  "messages.theme": "character varying not null default 'ciel'::character varying",
  "school_staffs.joined_via": "character varying not null default 'invitation'::character varying",
  "school_staffs.position": "character varying not null",
  "schools.direction_invite_token": HEX_TOKEN,
  "schools.national_code": "character varying(6)",
  "schools.school_code": "character varying(6) not null",
  "schools.school_code_rotated_at": "timestamp(6) without time zone",
  "schools.team_invite_token": HEX_TOKEN,
  "teacher_profiles.joined_via": "character varying not null",
  "teacher_profiles.referral_token": HEX_TOKEN,
  "teacher_schools.invite_token": HEX_TOKEN,
}

const FRAMEWORK = /^(active_storage_|action_text_|solid_(queue|cache|cable)_|schema_migrations|ar_internal_metadata)/
const PERSON = /^(author|student|teacher|actor|user|\w+_by|accepted_user)_id$/
/** Les mesures d'usage survivent au compte : leur colonne n'a volontairement pas de clé étrangère. */
const PERSONS_WITHOUT_KEY = ["analytics_events", "analytics_student_facts", "analytics_teacher_facts", "analytics_weekly_actives"]

type Column = { table: string; name: string; type: string; required: boolean; default: string | null }
type ForeignKey = { table: string; columns: string; parent: string; rule: string }
type Index = { table: string; columns: string; unique: boolean; condition: string | null; nullsNotDistinct: boolean }

let drop: () => Promise<void>
let columns: Column[]
let foreignKeys: ForeignKey[]
let indexes: Index[]

beforeAll(async () => {
  drop = (await useTestDatabase()).drop
  columns = (
    await sql<Column>`
      SELECT c.relname AS "table", a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS required,
             pg_get_expr(d.adbin, d.adrelid) AS "default"
      FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE c.relkind IN ('r', 'p') AND c.relnamespace = 'public'::regnamespace AND a.attnum > 0 AND NOT a.attisdropped
      ORDER BY 1, 2`.execute(db())
  ).rows
  foreignKeys = (
    await sql<ForeignKey>`
      SELECT c.relname AS "table", p.relname AS parent, k.confdeltype AS rule,
             (SELECT string_agg(a.attname, ' ' ORDER BY x.o) FROM unnest(k.conkey) WITH ORDINALITY x(n, o)
              JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = x.n) AS columns
      FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN pg_class p ON p.oid = k.confrelid
      WHERE k.contype = 'f' ORDER BY 1, 4`.execute(db())
  ).rows.filter(({ table }) => !FRAMEWORK.test(table))
  indexes = (
    await sql<Index>`
      SELECT c.relname AS "table", i.indisunique AS "unique", i.indnullsnotdistinct AS "nullsNotDistinct",
             pg_get_expr(i.indpred, i.indrelid) AS condition,
             (SELECT string_agg(a.attname, ' ' ORDER BY x.o) FROM unnest(i.indkey) WITH ORDINALITY x(n, o)
              JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = x.n) AS columns
      FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
      WHERE NOT i.indisprimary AND c.relnamespace = 'public'::regnamespace`.execute(db())
  ).rows
}, 60_000)
afterAll(() => drop())

const words = (text: string) => text.trim().split(/\s+/)
const bare = (expression: string) => expression.replace(/::(character varying|text)(\[\])?|[()"]/g, "").trim()
const tables = () => [...new Set(columns.map(({ table }) => table))].filter((table) => !FRAMEWORK.test(table))
const columnsOf = (table: string) => columns.filter((column) => column.table === table)
const requiredOf = (table: string) => columnsOf(table).flatMap(({ name, required }) => (required && name !== "id" ? [name] : []))
const describeIndex = ({ columns, condition, nullsNotDistinct }: Index) =>
  `${columns}${nullsNotDistinct ? " NULLS NOT DISTINCT" : ""}${condition ? ` WHERE ${bare(condition)}` : ""}`
const indexesOf = (table: string) => indexes.filter((index) => index.table === table && !index.unique).map(describeIndex)
const keysOf = (table: string) => foreignKeys.filter((key) => key.table === table).map((key) => `${key.columns}>${key.parent} ${key.rule}`)
const deletions = (rule: string) => foreignKeys.filter((key) => key.rule === rule).map((key) => `${key.table}.${key.columns}>${key.parent}`)

test("toute unicité est dans la liste, et la liste est dans la base", () => {
  const actual: Record<string, string[]> = {}
  for (const index of indexes) {
    if (!index.unique || /^(active_storage_|solid_)/.test(index.table) || ["public_id", "slug"].includes(index.columns)) continue
    actual[index.table] = [...(actual[index.table] ?? []), describeIndex(index)].sort()
  }
  expect(actual).toEqual(Object.fromEntries(Object.entries(UNIQUES).map(([table, list]) => [table, [...list].sort()])))
})

test("toute énumération est dans la liste avec ses valeurs exactes, sur une colonne de texte", async () => {
  const { rows } = await sql<{ table: string; definition: string }>`
    SELECT c.relname AS "table", pg_get_constraintdef(k.oid) AS definition FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
    WHERE k.contype = 'c' AND cardinality(k.conkey) = 1`.execute(db())
  const actual: Record<string, string> = {}
  for (const { table, definition } of rows) {
    const [, , column, list, single] =
      bare(definition.replace(/^CHECK/, "")).match(/^(?:(\w+) IS NULL OR )?(?!jsonb_typeof)(\w+) = (?:ANY ARRAY\[(.*)\]|('[^']*'))$/) ?? []
    if (column) actual[`${table}.${column}`] = (list ?? single ?? "").replace(/[',]/g, "")
  }
  expect(actual).toEqual(ENUMERATIONS)
  const types = columns.filter(({ table, name }) => `${table}.${name}` in ENUMERATIONS).map(({ type }) => type.replace(/\(\d+\)$/, ""))
  expect(types).toHaveLength(Object.keys(ENUMERATIONS).length)
  expect([...new Set(types)]).toEqual(["character varying"])
})

test("une suppression est refusée tant qu'une ligne y tient, sauf la liste fermée", () => {
  expect(deletions("c").sort()).toEqual(words(CASCADES).sort())
  expect(deletions("n").sort()).toEqual(words(NULLIFIES).sort())
  expect(deletions("r").length).toBeGreaterThan(100)
  expect([...new Set(foreignKeys.map(({ rule }) => rule))].sort()).toEqual(["c", "n", "r"])
})

test("chaque départ d'enseignant, article, image, annonce, dessin et jour de séance tient ses parents", () => {
  expect(keysOf("teacher_school_departures")).toEqual([
    "detached_by_id>users r",
    "reinstated_by_id>users r",
    "school_id>schools r",
    "teacher_id>users r",
  ])
  expect(keysOf("articles")).toEqual(["author_id>users r", "cover_image_id>article_images r"])
  expect(keysOf("article_images")).toEqual(["article_id>articles r"])
  expect(keysOf("message_illustrations")).toEqual(["created_by_id>users r"])
  expect(keysOf("messages")).toContain("illustration_id>message_illustrations r")
  expect(keysOf("classroom_students")).toContain("removed_by_id>users r")
  expect(keysOf("essential_reads")).toEqual(["essential_id>essentials c", "student_id>users r"])
  expect(keysOf("classroom_session_days")).toEqual(["teacher_id>users r", "teacher_id classroom_id>teacher_classrooms r"])
})

test("toute colonne qui nomme une personne pointe vers users", () => {
  const persons = columns.filter(({ table, name }) => !FRAMEWORK.test(table) && PERSON.test(name))
  expect(persons.length).toBeGreaterThan(50)
  const loose = persons.filter(
    ({ table, name }) => !foreignKeys.some((key) => key.table === table && key.columns === name && key.parent === "users"),
  )
  expect(loose.map(({ table, name }) => `${table}.${name}`)).toEqual(PERSONS_WITHOUT_KEY.map((table) => `${table}.user_id`))
})

test.each([
  ["public_id", PUBLIC_IDS, /^character varying\(14\)$/],
  ["slug", SLUGS, /^character varying(\(\d+\))?$/],
])("%s : obligatoire et unique, dans ces tables et aucune autre", (name, list, type) => {
  const found = columns.filter((column) => column.name === name)
  expect(found.map(({ table }) => table).sort()).toEqual(words(list).sort())
  for (const column of found) {
    expect(column, column.table).toMatchObject({ required: true, type: expect.stringMatching(type) })
    expect(
      indexes.some((index) => index.table === column.table && index.unique && index.columns === name && !index.condition),
      column.table,
    ).toBe(true)
  }
})

test("toute table a un identifiant bigint", () => {
  expect(tables().length).toBeGreaterThan(80)
  for (const table of tables()) expect(columnsOf(table).find(({ name }) => name === "id")?.type, table).toBe("bigint")
})

test("les colonnes dont une règle dépend gardent leur type, leur limite et leur valeur par défaut", () => {
  const actual = columns
    .filter(({ table, name }) => `${table}.${name}` in COLUMNS)
    .map((column) => [
      `${column.table}.${column.name}`,
      `${column.type}${column.required ? " not null" : ""}${column.default ? ` default ${column.default}` : ""}`,
    ])
  expect(Object.fromEntries(actual)).toEqual(COLUMNS)
  expect(columnsOf("classrooms").find(({ name }) => name === "join_code")).toMatchObject({ type: "character varying(6)", required: true })
})

test("les tables fermées n'ont que leurs colonnes, et exigent celles qu'il faut", () => {
  expect(columnsOf("school_staffs").map(({ name }) => name)).toEqual(
    words("archived_at archived_by_id created_at id invited_by_id joined_via position school_id user_id"),
  )
  expect(requiredOf("teacher_school_departures")).toEqual(words("detached_at detached_by_id school_id teacher_id"))
  expect(requiredOf("essential_reads")).toEqual(words("created_at essential_id first_read_at last_read_at student_id updated_at"))
})

test("les lectures fréquentes ont leur index, et le compteur de lectures n'en a pas", () => {
  expect(indexesOf("articles").sort()).toEqual(["author_id", "published_at id WHERE status = 'published'"])
  expect(indexesOf("messages")).toContain("illustration_id")
  expect(indexesOf("teacher_school_departures")).toContain("school_id detached_at")
})

test("ce qui a été retiré ne revient pas", () => {
  const names = columns.map(({ table, name }) => `${table}.${name}`)
  expect(names).toEqual(expect.arrayContaining(["question_attempts.id", "levels.slug", "series.slug", "courses.id", "essentials.id"]))
  for (const name of words(
    "question_attempts.created_at question_attempts.updated_at levels.code series.code courses.content essentials.content",
  ))
    expect(names).not.toContain(name)
  for (const table of ["course_sheets", "essential_images", "friendly_id_slugs"]) expect(tables()).not.toContain(table)
})

test("aucune contrainte n'est posée sans avoir été vérifiée sur les lignes existantes", async () => {
  const { rows } = await sql<{ name: string; validated: boolean }>`
    SELECT conname AS name, convalidated AS validated FROM pg_constraint WHERE connamespace = 'public'::regnamespace`.execute(db())
  expect(rows.length).toBeGreaterThan(300)
  expect(rows.filter(({ validated }) => !validated)).toEqual([])
})
