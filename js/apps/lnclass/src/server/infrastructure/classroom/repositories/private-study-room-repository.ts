import { createHash, randomBytes } from "node:crypto"
import { db, type PrivateStudyRoomInvitationsTable, type PrivateStudyRoomsTable, transaction } from "@lnclass/db"
import { PrivateStudyRoomPolicy } from "@lnclass/domain/classroom/policies/private-study-room-policy"
import type {
  IssuedStudyRoomInvitation,
  PrivateStudyRoomCreated,
  PrivateStudyRoomRepositoryPort,
  StudyRoomInvitationRole,
} from "@lnclass/domain/classroom/ports/private-study-room-repository-port"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"

type RoomRow = Selectable<PrivateStudyRoomsTable>
type InvitationRow = Selectable<PrivateStudyRoomInvitationsTable>
type Manage = (typeof PrivateStudyRoomPolicy)["manage"]

/** Une invitation et sa salle, telles que les lit l'écran « Rejoindre une salle » ; jamais l'empreinte du code. */
export type PrivateStudyRoomInvitation = {
  readonly id: number
  readonly publicId: string
  readonly role: StudyRoomInvitationRole
  readonly guestName: string | null
  readonly expiresAt: Date
  readonly activatedAt: Date | null
  readonly revokedAt: Date | null
  readonly room: { readonly id: number; readonly publicId: string; readonly name: string; readonly ownerId: number }
}

const digest = (code: string): string => createHash("sha256").update(code).digest("hex")

const toInvitation = (row: InvitationRow, room: RoomRow): PrivateStudyRoomInvitation => ({
  id: row.id,
  publicId: row.public_id,
  role: row.role as StudyRoomInvitationRole,
  guestName: row.guest_name,
  expiresAt: row.expires_at,
  activatedAt: row.activated_at,
  revokedAt: row.revoked_at,
  room: { id: room.id, publicId: room.public_id, name: room.name, ownerId: room.owner_id },
})

const lockRoom = (id: number): Promise<RoomRow> =>
  db().selectFrom("private_study_rooms").selectAll().where("id", "=", id).forUpdate().executeTakeFirstOrThrow()

const membershipOf = (roomId: number, studentId: number) =>
  db()
    .selectFrom("private_study_room_memberships")
    .select(["admin", "revoked_at"])
    .where("private_study_room_id", "=", roomId)
    .where("student_id", "=", studentId)
    .executeTakeFirst()

/** Salles privées, adhésions et invitations, toujours écrites sous le verrou de la salle (ADR-0153). */
export class PrivateStudyRoomRepository implements PrivateStudyRoomRepositoryPort {
  async create({ ownerId, name }: { ownerId: number; name: string }): Promise<Result<PrivateStudyRoomCreated>> {
    const now = new Date()
    const room = await db()
      .insertInto("private_study_rooms")
      .values({ public_id: newPublicId(), owner_id: ownerId, name, created_at: now, updated_at: now })
      .returning(["id", "public_id", "name"])
      .executeTakeFirstOrThrow()
    return success({ id: room.id, publicId: room.public_id, name: room.name })
  }

  issue(input: {
    actor: Actor
    roomId: string
    role: StudyRoomInvitationRole
    guestName: string | null
    expiresAt: Date
    policy: Manage
  }): Promise<Result<IssuedStudyRoomInvitation>> {
    const { role, guestName, expiresAt } = input
    return this.#withManager<IssuedStudyRoomInvitation>(input, async (room) => {
      const code = randomBytes(role === "teacher" ? 24 : 8).toString("hex")
      const publicId = newPublicId()
      const now = new Date()
      await db()
        .insertInto("private_study_room_invitations")
        .values({
          private_study_room_id: room.id,
          public_id: publicId,
          role,
          guest_name: guestName,
          code_digest: digest(code),
          expires_at: expiresAt,
          created_at: now,
          updated_at: now,
        })
        .execute()
      return success({ invitation: { publicId, role, expiresAt, roomPublicId: room.public_id }, code })
    })
  }

  async invitationFor({ code, at }: { code: string; at: Date }): Promise<PrivateStudyRoomInvitation | null> {
    if (!/^(?:[0-9a-f]{16}|[0-9a-f]{48})$/.test(code)) return null
    const row = await db()
      .selectFrom("private_study_room_invitations")
      .selectAll()
      .where("revoked_at", "is", null)
      .where("expires_at", ">", at)
      .where("code_digest", "=", digest(code))
      .executeTakeFirst()
    if (!row) return null
    const room = await db()
      .selectFrom("private_study_rooms")
      .selectAll()
      .where("id", "=", row.private_study_room_id)
      .executeTakeFirstOrThrow()
    return toInvitation(row, room)
  }

  async redeem({ code, actor, at }: { code: string; actor: Actor | null; at: Date }): Promise<Result<PrivateStudyRoomInvitation>> {
    const found = await this.invitationFor({ code, at })
    if (!found) return failure("not_found")

    return transaction<Result<PrivateStudyRoomInvitation>>(async () => {
      const room = await lockRoom(found.room.id)
      // Relue sous le verrou : elle a pu être révoquée ou servie entre-temps.
      const invitation = await db()
        .selectFrom("private_study_room_invitations")
        .selectAll()
        .where("id", "=", found.id)
        .executeTakeFirstOrThrow()
      if (invitation.revoked_at || invitation.expires_at <= at) return failure("not_found")
      return invitation.role === "teacher" ? this.#activateGuest(invitation, room, at) : this.#enrollStudent(invitation, room, actor)
    })
  }

  revokeInvitation(input: { actor: Actor; roomId: string; invitationId: string; at: Date }): Promise<Result> {
    return this.#withManager<null>(input, async (room) => {
      const invitation = await db()
        .selectFrom("private_study_room_invitations")
        .select(["id", "revoked_at"])
        .where("private_study_room_id", "=", room.id)
        .where("public_id", "=", input.invitationId)
        .executeTakeFirst()
      if (!invitation) return failure("not_found")
      if (!invitation.revoked_at) {
        await db()
          .updateTable("private_study_room_invitations")
          .set({ revoked_at: input.at, updated_at: new Date() })
          .where("id", "=", invitation.id)
          .execute()
      }
      return success()
    })
  }

  /** Une gestionnaire retire un membre ; seul le propriétaire nomme ou destitue. */
  updateMember(input: { actor: Actor; roomId: string; studentPublicId: string; operation: string | null; at: Date }): Promise<Result> {
    const { actor, operation, at } = input
    return this.#withManager<null>(input, async (room) => {
      const membership = await db()
        .selectFrom("private_study_room_memberships as membership")
        .innerJoin("users", "users.id", "membership.student_id")
        .select(["membership.id", "membership.admin"])
        .where("membership.private_study_room_id", "=", room.id)
        .where("membership.revoked_at", "is", null)
        .where("users.public_id", "=", input.studentPublicId)
        .executeTakeFirst()
      if (!membership) return failure("not_found")
      if (operation !== "remove" && actor.userId !== room.owner_id) return failure("forbidden")

      const write = (values: { admin: boolean; revoked_at?: Date }) =>
        db()
          .updateTable("private_study_room_memberships")
          .set({ ...values, updated_at: new Date() })
          .where("id", "=", membership.id)
          .execute()
      if (operation === "remove") {
        await write({ revoked_at: at, admin: false })
      } else if (operation === "promote" || operation === "demote") {
        const admin = operation === "promote"
        if (membership.admin !== admin) await write({ admin })
      } else {
        return failure("invalid")
      }
      return success()
    })
  }

  /** Une salle inconnue et un acteur sans droit reçoivent la même réponse. */
  async #withManager<T>(
    { actor, roomId, policy = PrivateStudyRoomPolicy.manage }: { actor: Actor; roomId: string; policy?: Manage },
    block: (room: RoomRow) => Promise<Result<T>>,
  ): Promise<Result<T>> {
    const found = await db().selectFrom("private_study_rooms").select("id").where("public_id", "=", roomId).executeTakeFirst()
    if (!found) return failure("not_found")
    return transaction<Result<T>>(async () => {
      const room = await lockRoom(found.id)
      const row = await membershipOf(room.id, actor.userId)
      const membership = row ? { admin: row.admin, revokedAt: row.revoked_at } : null
      if (!policy({ actor, ownerId: room.owner_id, membership })) return failure("not_found")
      return block(room)
    })
  }

  async #activateGuest(invitation: InvitationRow, room: RoomRow, at: Date): Promise<Result<PrivateStudyRoomInvitation>> {
    if (invitation.activated_at) return failure("not_found")
    const activated = await db()
      .updateTable("private_study_room_invitations")
      .set({ activated_at: at, updated_at: new Date() })
      .where("id", "=", invitation.id)
      .returningAll()
      .executeTakeFirstOrThrow()
    return success(toInvitation(activated, room))
  }

  async #enrollStudent(invitation: InvitationRow, room: RoomRow, actor: Actor | null): Promise<Result<PrivateStudyRoomInvitation>> {
    if (!actor?.isStudent) return failure("forbidden")
    if (actor.userId === room.owner_id) return success(toInvitation(invitation, room))

    const membership = await membershipOf(room.id, actor.userId)
    if (membership?.revoked_at) return failure("forbidden")
    if (!membership) {
      const now = new Date()
      await db()
        .insertInto("private_study_room_memberships")
        .values({ private_study_room_id: room.id, student_id: actor.userId, created_at: now, updated_at: now })
        .execute()
    }
    return success(toInvitation(invitation, room))
  }
}
