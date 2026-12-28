// Quels textes de config/locales un élève peut lire, et où. Ceux des adultes sont retirés : l'élève ne doit pas les payer.
type Tree = { [key: string]: unknown }
const isTree = (value: unknown): value is Tree => typeof value === "object" && value !== null && !Array.isArray(value)

const ADULT = /^(teacher|teachers|team|school_admin|school_admins)(_|$)/
/** Listes de l'équipe et éditeur riche : aucun écran d'élève ne les montre. */
const STAFF = [
  "import_kinds",
  "school_types",
  "school_statuses",
  "content_status",
  "rich_text_editor",
  "schools",
  "add_material",
  "add_school",
]

export function forPupil(tree: Tree): Tree {
  const kept: Tree = {}
  for (const [key, value] of Object.entries(tree)) {
    if (ADULT.test(key) || STAFF.includes(key)) continue
    const next = isTree(value) ? forPupil(value) : value
    if (!isTree(next) || Object.keys(next).length > 0) kept[key] = next
  }
  return kept
}

export function merge(left: Tree, right: Tree): Tree {
  const merged = { ...left }
  for (const [key, value] of Object.entries(right)) {
    const before = merged[key]
    merged[key] = isTree(before) && isTree(value) ? merge(before, value) : value
  }
  return merged
}

/** common : sur tous les écrans. home, exercise : avec la page. others : les autres écrans de l'élève, pour le total. */
export const FILES = {
  common: [
    "shared/navigation",
    "shared/components",
    "shared/common",
    "shared/layouts",
    "shared/offline",
    "shared/help_sheet",
    "shared/screens",
    "shared/theme_switch",
    "communication/push_subscriptions",
  ],
  home: ["classroom/student_homes", "classroom/student_first_exercises", "shared/due_dates", "communication/messages"],
  exercise: ["assessment/exercises", "assessment/exercise_sessions", "assessment/sheet_checks", "assessment/session_results"],
  others: [
    "assessment/badges",
    "assessment/comprehension",
    "assessment/exercise_cards",
    "billing/subscriptions",
    "catalog/courses",
    "catalog/revision_campaigns",
    "catalog/revision_sheets",
    "classroom/class_invites",
    "classroom/joins",
    "classroom/student_archives",
    "classroom/student_classroom_changes",
    "classroom/student_classroom_choices",
    "classroom/student_classrooms",
    "classroom/student_registrations",
    "communication/articles",
    "communication/help",
    "communication/inboxes",
    "communication/public_pages",
    "errors/pages",
    "identity/known_account",
    "identity/pending_accounts",
    "identity/pin_recovery_codes",
    "identity/pin_resets",
    "identity/profile_contacts",
    "identity/profile_photos",
    "identity/profile_pins",
    "identity/profiles",
    "identity/referrals",
    "identity/sessions",
    "identity/student_entries",
    "school/student_schools",
    "shared/auth",
    "shared/pin_pad",
    "study_room_activity",
    "study_room_composition",
    "study_room_results",
    "study_rooms",
  ],
} as const
export type Share = keyof typeof FILES
