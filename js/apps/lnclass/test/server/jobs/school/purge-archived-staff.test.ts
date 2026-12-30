import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type DB, db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest"
import { config, configure } from "#server/config.ts"
import { captureLogs } from "#server/http/log.ts"
import { ProfilePhotoStore } from "#server/infrastructure/identity/repositories/profile-photo-store.ts"
import purge from "#server/jobs/school/purge-archived-staff.job.ts"
import { withDatabase } from "../../../support/index.ts"

const PHOTO = join(import.meta.dirname, "../../../../../../../test/fixtures/files/photos/photo.jpg")
let root: string
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "purge-staff-"))
  configure({ ...config(), storage: { service: "test", root, bucket: null } })
})
afterAll(async () => {
  configure(null)
  await rm(root, { recursive: true, force: true })
})
afterEach(() => {
  captureLogs(null)
  vi.restoreAllMocks()
})
withDatabase()

const daysAgo = (days: number, minutes = 0) => new Date(Date.now() - days * 86_400_000 - minutes * 60_000)
async function admin(first_name: string, archived_at: Date | null) {
  const user = await create("users", { role: "school_admin", first_name, last_name: "Yao" })
  // Une contrainte de la base lie la date de l'archivage et son auteur.
  const archived_by_id = archived_at ? (await create("users", { role: "team" })).id : null
  const school_id = (await create("schools")).id
  await create("school_staffs", { user_id: user.id, school_id, position: "educator", archived_at, archived_by_id })
  return { ...user, contact: user.contact ?? "" }
}
type Admin = Awaited<ReturnType<typeof admin>>
const reload = ({ id }: Admin) => db().selectFrom("users").selectAll().where("id", "=", id).executeTakeFirstOrThrow()

type Owned = "sessions" | "pin_recovery_codes" | "totp_credentials" | "backup_codes" | "school_staffs" | keyof Pick<DB, Usage>
type Usage = "analytics_user_interviews" | "analytics_daily_presences"
const count = async (table: Owned, { id }: Admin): Promise<number> =>
  (await db().selectFrom(table).select("id").where("user_id", "=", id).execute()).length
const attempts = async (contact: string): Promise<number> =>
  (await db().selectFrom("login_attempts").select("id").where("contact", "=", contact).execute()).length
const photo = (user: Admin) => new ProfilePhotoStore().isAttached({ userId: user.id })

/** Ce qu'un compte direction laisse derrière lui. */
async function leaveTraces(user: Admin): Promise<void> {
  const user_id = user.id
  await create("sessions", { user_id })
  await create("login_attempts", { user_id, contact: user.contact, succeeded: true })
  await create("login_attempts", { contact: user.contact, succeeded: false })
  await create("pin_recovery_codes", { user_id })
  await create("totp_credentials", { user_id, secret: "SECRET", confirmed_at: new Date() })
  await create("backup_codes", { user_id })
  await create("analytics_user_interviews", { user_id, notes: "à rappeler" })
  await create("analytics_daily_presences", { user_id, day: "2026-12-01", seconds: 60 })
  await new ProfilePhotoStore().attach({ userId: user_id, data: new Uint8Array(await readFile(PHOTO)), contentType: "image/jpeg" })
}
const traces = async (user: Admin): Promise<number[]> => [
  await count("sessions", user),
  await count("pin_recovery_codes", user),
  await count("totp_credentials", user),
  await count("backup_codes", user),
  await count("analytics_user_interviews", user),
  await count("analytics_daily_presences", user),
  await attempts(user.contact),
]
function logged(): unknown[] {
  const lines: unknown[] = []
  captureLogs((line) => lines.push(JSON.parse(line)))
  return lines
}

it(
  "ID-22 : archivé depuis 30 jours et 1 minute, le compte est supprimé avec ses traces ; depuis 29 jours, il est gardé",
  inRollback(async () => {
    const [due, kept, active] = [await admin("Aya", daysAgo(30, 1)), await admin("Koffi", daysAgo(29)), await admin("Awa", null)]
    await leaveTraces(due)
    await leaveTraces(kept)

    expect(await purge.perform({})).toBe(1)

    expect(await reload(due)).toMatchObject({
      first_name: "Compte",
      last_name: "supprimé",
      contact: null,
      anonymized_at: expect.any(Date),
    })
    expect(await traces(due)).toEqual([0, 0, 0, 0, 0, 0, 0])
    expect([await photo(due), await count("school_staffs", due)]).toEqual([false, 0])
    const deleted = db().selectFrom("audit_events").selectAll().where("action", "=", "school_staff.deleted")
    expect(await deleted.execute()).toMatchObject([{ actor_id: null, subject_type: "User", subject_id: due.id }])

    expect(await reload(kept)).toMatchObject({ first_name: "Koffi", contact: kept.contact })
    expect(await traces(kept)).toEqual([1, 1, 1, 1, 1, 1, 2])
    expect([await photo(kept), await count("school_staffs", kept), await count("school_staffs", active)]).toEqual([true, 1, 1])
  }),
)

it(
  "un compte en échec est signalé par son numéro, sans donnée personnelle ; les suivants sont supprimés",
  inRollback(async () => {
    const failing = await admin("Aya", daysAgo(32))
    const other = await admin("Koffi", daysAgo(31))
    const { remove } = ProfilePhotoStore.prototype
    vi.spyOn(ProfilePhotoStore.prototype, "remove").mockImplementation(async function (this: ProfilePhotoStore, { userId }) {
      if (userId === failing.id) throw new TypeError("stockage indisponible")
      return remove.call(this, { userId })
    })
    const lines = logged()

    expect(await purge.perform({})).toBe(1)

    expect(lines).toMatchObject([
      { event: "archived_staff_deleted", count: 1 },
      { event: "archived_staff_not_deleted", user_id: failing.id, error: "TypeError" },
      { event: "archived_staff_failures", count: 1 },
    ])
    expect(JSON.stringify(lines)).not.toMatch(/stockage|Aya/)
    expect((await reload(failing)).first_name).toBe("Aya")
    expect(await count("school_staffs", failing)).toBe(1)
    expect((await reload(other)).contact).toBeNull()
  }),
)

it(
  "le nombre de comptes supprimés est journalisé, zéro compris",
  inRollback(async () => {
    await admin("Aya", daysAgo(31))
    const lines = logged()
    await purge.perform({})
    await purge.perform({})
    expect(lines).toMatchObject([
      { event: "archived_staff_deleted", count: 1 },
      { event: "archived_staff_deleted", count: 0 },
    ])
    expect([purge.name, purge.cron]).toEqual(["school/purge_archived_staff", "0 4 * * *"])
  }),
)

it(
  "ses invitations partent avec le compte ; celles qu'il a envoyées restent",
  inRollback(async () => {
    const due = await admin("Aya", daysAgo(31))
    const { contact } = due
    await create("invitations", { contact, accepted_at: daysAgo(40), accepted_user_id: due.id })
    await create("invitations", { contact })
    const sent = await create("invitations", { invited_by_id: due.id })
    await purge.perform({})
    expect(await db().selectFrom("invitations").select("id").execute()).toEqual([{ id: sent.id }])
  }),
)
