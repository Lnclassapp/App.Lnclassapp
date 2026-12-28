import { randomBytes } from "node:crypto"
import type { DB } from "../generated/schema.ts"
import { create, nextNumber } from "./factories.ts"

type Attributes = Record<string, unknown>

const pick = (alphabet: string, length: number): string =>
  Array.from(randomBytes(length), (byte) => alphabet[byte % alphabet.length]).join("")
const code = (length: number): string => pick("abcdefghjkmnpqrstuvwxyz23456789", length)
const token = (): string => randomBytes(6).toString("hex")
const phone = (): string => `07${pick("0123456789", 8)}`
const digest = (): string => randomBytes(32).toString("hex")
const DAY = 86_400_000
const START = new Date("2026-11-02T08:00:00.000Z")

/** Valeurs par défaut des tables dont une contrainte refuse les valeurs automatiques. Toutes fictives. */
export const DEFAULTS: Partial<Record<keyof DB, (given: Attributes) => Attributes | Promise<Attributes>>> = {
  users: (given) => ({
    role: "student",
    first_name: "Awa",
    last_name: "Koné",
    contact: phone(),
    ...(given.role === "team" ? { team_role: "admin" } : {}),
  }),
  schools: () => ({ school_code: code(6), direction_invite_token: token(), team_invite_token: token(), status: "active" }),
  classrooms: (given) => ({
    school_year: "2026-2027",
    join_code: code(6),
    link_token: token(),
    max_students: 80,
    status: "active",
    ...(given.status === "archived" ? { archived_at: START } : {}),
  }),
  teacher_profiles: () => ({ referral_token: token() }),
  teacher_schools: () => ({ invite_token: token() }),
  student_invite_codes: () => ({ code: code(8) }),
  invitations: () => ({ kind: "team", team_role: "admin", contact: phone() }),
  articles: (given) => ({
    title: "Article",
    excerpt: "Extrait",
    ...(given.status && given.status !== "draft" ? { published_at: START } : {}),
    ...(given.status === "archived" ? { archived_at: START } : {}),
  }),
  messages: (given) => ({
    title: "Annonce",
    body: "Texte",
    status: "draft",
    ...(given.illustration_id ? {} : { illustration: "info" }),
    ...(given.status === "published" || given.status === "scheduled"
      ? { published_at: START, ends_at: new Date(START.getTime() + 7 * DAY) }
      : {}),
  }),
  message_illustrations: () => ({ shapes: "[]" }),
  crm_contacts: () => ({ phone: phone() }),
  revision_campaign_contacts: () => ({ phone: phone() }),
  revision_campaign_destinations: () => ({ url: "https://chat.whatsapp.com/Exemple" }),
  courses: () => ({ figures: "[]" }),
  sessions: () => ({ token_digest: digest() }),
  questions: () => ({ points: 1 }),
  analytics_student_facts: () => ({ user_id: nextNumber() }),
  analytics_teacher_facts: () => ({ user_id: nextNumber() }),
  import_reports: () => ({ status: "completed", checksum_sha256: digest() }),
  question_attempts: (given) => (given.selected_answer_ids || given.response_text ? {} : { unanswered: true }),
  materials: () => ({ shortname: `M${nextNumber()}` }),
  levels: () => ({ position: nextNumber() }),
  classroom_assignments: async (given) => ({
    assignable_type: "Exercise",
    ...(given.assignable_id ? {} : { assignable_id: (await create("exercises")).id }),
  }),
  classroom_session_days: async (given) => {
    if (given.teacher_id && given.classroom_id) return {}
    const { teacher_id, classroom_id } = await create("teacher_classrooms")
    return { teacher_id, classroom_id }
  },
  analytics_daily_actives: () => ({ all_schools: false, school_id: nextNumber() }),
  analytics_weekly_actives: () => ({ user_id: nextNumber() }),
  revision_campaigns: () => ({ short_path: `campagne-${nextNumber()}` }),
  push_approvals: () => ({ on_date: new Date(START.getTime() + nextNumber() * DAY) }),
  study_room_sessions: async (given) => ({
    title: "Séance",
    starts_at: START,
    ends_at: new Date(START.getTime() + 2 * 3_600_000),
    ...(given.classroom_id || given.private_study_room_id ? {} : { classroom_id: (await create("classrooms")).id }),
    ...(given.organizer_id || given.organizer_invitation_id ? {} : { organizer_id: (await create("users", { role: "teacher" })).id }),
    ...(given.course_id ? {} : { custom_questions: '[{"key":"q1"}]' }),
  }),
  study_room_posts: async (given) => ({
    ...(given.author_id || given.author_invitation_id ? {} : { author_id: (await create("users")).id }),
    ...(given.classroom_id || given.private_study_room_id ? {} : { classroom_id: (await create("classrooms")).id }),
  }),
  study_room_answer_keys: async (given) =>
    given.published_by_id || given.published_by_invitation_id ? {} : { published_by_id: (await create("users", { role: "teacher" })).id },
  study_room_grades: async (given) => ({
    mark: 12,
    ...(given.graded_by_id || given.graded_by_invitation_id ? {} : { graded_by_id: (await create("users", { role: "teacher" })).id }),
  }),
}
