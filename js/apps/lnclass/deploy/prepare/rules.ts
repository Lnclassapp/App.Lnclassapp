// Ce que l'export retire de la base de référence, et ce que la préparation tire à la place.
// La recette de la référence est publique (js/tools/compare/seed) : aucun de ses accès ne doit entrer dans reference/.
// Une colonne ajoutée ici se retire puis se tire sans autre changement : export.ts et reference.ts lisent la même liste.

export type Row = Record<string, unknown>

/** L'instant figé de la référence, et son jour. */
export const REFERENCE_INSTANT = "2026-12-16T10:30:00Z"

/** Une valeur retirée à l'export ; tirée au hasard sur le serveur. */
export const DRAWN = "{{tire-sur-le-serveur}}"
/** L'identifiant signé d'une image citée dans un texte riche : signé avec la clé du serveur. */
export const SIGNED_ID = /\{\{image:([\w:]+):(\d+)\}\}/g

/** Sessions, appareils, doubles facteurs, notifications d'un téléphone, files de tâches et marques de Rails : jamais repris. */
export const LEFT_OUT = [
  "ar_internal_metadata",
  "backup_codes",
  "known_device_accounts",
  "known_devices",
  "login_attempts",
  "pin_recovery_codes",
  "push_subscriptions",
  "schema_migrations",
  "sessions",
  "totp_credentials",
] as const
export const isLeftOut = (table: string): boolean => table.startsWith("solid_") || LEFT_OUT.some((name) => name === table)

/** Remplacées une à une par reference.ts. */
export const DRAWN_COLUMNS = {
  phone: ["users.contact", "invitations.contact", "billing_relay_points.phone", "crm_contacts.phone", "revision_campaign_contacts.phone"],
  digest: ["invitations.token_digest", "private_study_room_invitations.code_digest"],
  pin: ["users.pin_digest"],
  schoolCode: ["schools.school_code"],
  inviteCode: ["student_invite_codes.code"],
  cardCode: ["billing_activation_cards.code"],
} as const
export type DrawnKind = keyof typeof DRAWN_COLUMNS

/** La base les tire elle-même, par sa valeur par défaut : l'export les omet, tout simplement. */
export const DRAWN_BY_DATABASE = [
  "classrooms.join_code",
  "classrooms.link_token",
  "schools.direction_invite_token",
  "schools.team_invite_token",
  "teacher_profiles.referral_token",
  "teacher_schools.invite_token",
] as const

/** Une fin d'année scolaire ou des congés : ils changent d'année, jamais de jour. */
export const SCHOOL_YEAR_DATES = [
  "billing_activation_cards.valid_until",
  "billing_card_batches.valid_until",
  "school_holidays.starts_on",
  "school_holidays.ends_on",
] as const
/** Écrits à l'heure réelle du semis, ou plus tard dans la journée figée : ramenés à l'instant de la référence, jamais après maintenant. */
export const PAST_INSTANT = /\.(?:created_at|updated_at|last_beat_at)$/
/** Une date écrite dans un texte : active:18:2026-11-02. */
export const DATES_IN_TEXT = ["analytics_events.dedup_key", "push_deliveries.object_key", "push_approval_recipients.object_key"] as const
/** Le lundi d'une semaine. */
export const MONDAYS = ["analytics_weekly_actives.week_start"] as const

export const includes = (list: readonly string[], column: string): boolean => list.includes(column)
