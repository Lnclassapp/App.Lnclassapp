import { create } from "@lnclass/db/testing"
import { expect } from "vitest"
import { PrivateStudyRoomsQuery } from "#server/infrastructure/classroom/queries/private-study-rooms-query.ts"
import { update } from "../../assessment/queries/support.ts"
import { createStudent } from "../../catalog/queries/support.ts"
import { actorOf, databaseAt, test } from "./reads-support.ts"

databaseAt("2026-10-15T12:00:00Z")

const query = new PrivateStudyRoomsQuery()

async function setup() {
  const [owner, member] = [await createStudent(), await createStudent()]
  const room = await create("private_study_rooms", { owner_id: owner.id, name: "Maths" })
  const membership = await create("private_study_room_memberships", { private_study_room_id: room.id, student_id: member.id })
  const access = (user: { id: number }, publicId = room.public_id) => query.access({ actor: actorOf(user), publicId })
  return { owner, member, room, membership, access }
}

test("un visiteur ou un autre rôle qu'élève ne voit rien ; le propriétaire et le membre voient la salle", async () => {
  const { owner, member, room } = await setup()
  await create("private_study_rooms", { owner_id: (await createStudent()).id })
  expect(await query.call({ actor: null }).execute()).toEqual([])
  expect(await query.call({ actor: actorOf(owner, "teacher") }).execute()).toEqual([])
  for (const user of [owner, member]) expect(await query.call({ actor: actorOf(user) }).execute()).toEqual([room])
})

test("le propriétaire gère la salle", async () => {
  const { owner, room, access } = await setup()
  expect(await access(owner)).toEqual({ room, canManage: true, owner: true })
})

test("un membre actif lit ; seul un membre administrateur gère", async () => {
  const { member, room, membership, access } = await setup()
  expect(await access(member)).toEqual({ room, canManage: false, owner: false })

  await update("private_study_room_memberships", membership.id, { admin: true })
  expect((await access(member))?.canManage).toBe(true)
})

test("administrateur d'une salle, simple membre d'une autre : chaque salle a son propre droit", async () => {
  const student = await createStudent()
  const member = async (admin: boolean) => {
    const room = await create("private_study_rooms", { owner_id: (await createStudent()).id })
    await create("private_study_room_memberships", { private_study_room_id: room.id, student_id: student.id, admin })
    return room
  }
  const [managed, joined, unknown] = [await member(true), await member(false), await create("private_study_rooms")]
  const access = (room: { public_id: string }) => query.access({ actor: actorOf(student), publicId: room.public_id })
  expect(await access(managed)).toMatchObject({ room: { id: managed.id }, canManage: true })
  expect(await access(joined)).toMatchObject({ room: { id: joined.id }, canManage: false })
  expect(await access(unknown)).toBeNull()
})

test("un membre retiré ou un inconnu n'a aucun accès, ni personne à une salle inconnue", async () => {
  const { owner, member, membership, access } = await setup()
  await update("private_study_room_memberships", membership.id, { revoked_at: new Date() })

  expect(await access(member)).toBeNull()
  expect(await access(await createStudent())).toBeNull()
  expect(await access(owner, "inconnue")).toBeNull()
})
