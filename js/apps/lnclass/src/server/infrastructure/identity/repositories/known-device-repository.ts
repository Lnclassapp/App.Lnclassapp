import { db, isUniqueViolation, transaction } from "@lnclass/db"
import { KnownDevice } from "@lnclass/domain/identity/entities/known-device"
import { KnownDeviceAccount } from "@lnclass/domain/identity/entities/known-device-account"
import { MaskedContact } from "@lnclass/domain/identity/entities/masked-contact"
import type { KnownDeviceRepositoryPort } from "@lnclass/domain/identity/ports/known-device-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"

export class KnownDeviceRepository implements KnownDeviceRepositoryPort {
  async remember(input: { tokenDigest: string; userId: number; at: Date; previousDigest?: string | null }): Promise<boolean> {
    const { tokenDigest, userId, at, previousDigest = null } = input
    await transaction(async () => {
      const deviceId = await renewOrCreate(tokenDigest, previousDigest, at)
      await attachAccount(deviceId, userId, at)
      await evictBeyondLimit(deviceId)
    })
    return true
  }

  async findByTokenDigest({ tokenDigest, at }: { tokenDigest: string; at: Date }): Promise<KnownDevice | null> {
    const deviceId = await deviceIdOf(tokenDigest)
    if (deviceId === null) return null
    const rows = await validAccounts(deviceId, at)
      .select([
        "known_device_accounts.public_id",
        "known_device_accounts.user_id",
        "users.first_name",
        "users.contact",
        "known_device_accounts.last_used_at",
      ])
      .orderBy("known_device_accounts.last_used_at", "desc")
      .orderBy("known_device_accounts.id", "desc")
      .execute()
    if (rows.length === 0) return null
    const accounts = rows.map(
      (row) =>
        new KnownDeviceAccount({
          publicId: row.public_id,
          userId: row.user_id,
          firstName: row.first_name,
          maskedContact: MaskedContact.of(row.contact),
          lastUsedAt: row.last_used_at,
        }),
    )
    return new KnownDevice({ id: deviceId, accounts })
  }

  async contactFor({ tokenDigest, publicId, at }: { tokenDigest: string; publicId: string; at: Date }): Promise<string | null> {
    const deviceId = await deviceIdOf(tokenDigest)
    if (deviceId === null) return null
    const row = await validAccounts(deviceId, at)
      .select("users.contact")
      .where("known_device_accounts.public_id", "=", publicId)
      .executeTakeFirst()
    return row?.contact ?? null
  }

  async forget({ tokenDigest, publicId }: { tokenDigest: string; publicId: string }): Promise<number> {
    const deviceId = await deviceIdOf(tokenDigest)
    if (deviceId === null) return 0
    const accounts = db().deleteFrom("known_device_accounts").where("known_device_id", "=", deviceId)
    await accounts.where("public_id", "=", publicId).execute()
    const { remaining } = await db()
      .selectFrom("known_device_accounts")
      .select((eb) => eb.fn.countAll<number>().as("remaining"))
      .where("known_device_id", "=", deviceId)
      .executeTakeFirstOrThrow()
    if (remaining === 0) await db().deleteFrom("known_devices").where("id", "=", deviceId).execute()
    return remaining
  }

  async revokeAllFor({ userId }: { userId: number }): Promise<number> {
    const deleted = await db().deleteFrom("known_device_accounts").where("user_id", "=", userId).executeTakeFirst()
    await deleteEmptyDevices()
    return Number(deleted.numDeletedRows)
  }

  async purgeExpired({ at }: { at: Date }): Promise<number> {
    const deleted = await db().deleteFrom("known_device_accounts").where("last_used_at", "<", oldestKept(at)).executeTakeFirst()
    await deleteEmptyDevices()
    return Number(deleted.numDeletedRows)
  }
}

const oldestKept = (at: Date): Date => new Date(at.getTime() - KnownDevice.RETENTION)

const deviceIdOf = async (tokenDigest: string): Promise<number | null> => {
  const row = await db().selectFrom("known_devices").select("id").where("token_digest", "=", tokenDigest).executeTakeFirst()
  return row?.id ?? null
}

const renewOrCreate = async (tokenDigest: string, previousDigest: string | null, at: Date): Promise<number> => {
  const locked = (digest: string) => db().selectFrom("known_devices").select("id").where("token_digest", "=", digest).forUpdate()
  const device = previousDigest ? await locked(previousDigest).executeTakeFirst() : undefined
  if (device) {
    await db().updateTable("known_devices").set({ token_digest: tokenDigest }).where("id", "=", device.id).execute()
    return device.id
  }
  try {
    const insert = () =>
      db().insertInto("known_devices").values({ token_digest: tokenDigest, created_at: at }).returning("id").executeTakeFirstOrThrow()
    return (await transaction(insert, { requiresNew: true })).id
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    return (await locked(tokenDigest).executeTakeFirstOrThrow()).id
  }
}

const attachAccount = async (deviceId: number, userId: number, at: Date): Promise<void> => {
  const account = await db()
    .selectFrom("known_device_accounts")
    .select("id")
    .where("known_device_id", "=", deviceId)
    .where("user_id", "=", userId)
    .executeTakeFirst()
  if (account) await db().updateTable("known_device_accounts").set({ last_used_at: at }).where("id", "=", account.id).execute()
  else
    await db()
      .insertInto("known_device_accounts")
      .values({ known_device_id: deviceId, user_id: userId, public_id: newPublicId(), last_used_at: at, created_at: at })
      .execute()
}

const evictBeyondLimit = async (deviceId: number): Promise<void> => {
  const kept = await db()
    .selectFrom("known_device_accounts")
    .select("id")
    .where("known_device_id", "=", deviceId)
    .orderBy("last_used_at", "desc")
    .orderBy("id", "desc")
    .limit(KnownDevice.MAX_ACCOUNTS)
    .execute()
  const ids = kept.map((row) => row.id)
  await db().deleteFrom("known_device_accounts").where("known_device_id", "=", deviceId).where("id", "not in", ids).execute()
}

const validAccounts = (deviceId: number, at: Date) =>
  db()
    .selectFrom("known_device_accounts")
    .innerJoin("users", "users.id", "known_device_accounts.user_id")
    .where("known_device_accounts.known_device_id", "=", deviceId)
    .where("known_device_accounts.last_used_at", ">=", oldestKept(at))
    .where("users.anonymized_at", "is", null)
    .where("users.contact", "is not", null)

const deleteEmptyDevices = async (): Promise<void> => {
  await db()
    .deleteFrom("known_devices")
    .where("id", "not in", (eb) => eb.selectFrom("known_device_accounts").select("known_device_id"))
    .execute()
}
