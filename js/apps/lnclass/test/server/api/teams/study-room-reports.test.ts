import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { expect } from "vitest"
import type { StudyRoomReportsModel } from "#contracts/teams/study-room-reports.ts"
import studyRoomReports from "#server/api/teams/study-room-reports.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { allPosts, allReports } from "../classroom/study-room-activity-support.ts"
import { pilotClassroom, studentIn, test } from "../classroom/study-rooms-support.ts"

withDatabase()
testApp(studyRoomReports)

const LIST = "/api/teams/study-room-reports"
const REDIRECT = { status: 200, json: { redirect: "/teams/study-room-reports" } }

async function reported(hidden = false) {
  const classroom = await pilotClassroom({ name: "3ème 2" })
  const [author, reporter] = [await studentIn(classroom, { first_name: "Awa", last_name: "Koné" }), await studentIn(classroom)]
  const moderation = hidden ? { hidden_at: new Date(Date.now() - 86_400_000), hidden_by_id: author.user.id } : {}
  const given = { classroom_id: classroom.id, kind: "message", body: "À instruire", author_id: author.user.id, ...moderation }
  const post = await create("study_room_posts", given)
  await create("study_room_reports", { study_room_post_id: post.id, reporter_id: reporter.user.id })
  const team = await signInAs("team")
  return { author, post, team, send: (operation: string, id = post.public_id) => team.patch(`${LIST}/${id}`, { operation }) }
}

test("l'équipe seule lit les signalements et les traite", async () => {
  const refused = { visitor: 401, student: 403, teacher: 403, school_admin: 403 }
  await expectRights(`GET ${LIST}`, { ...refused, team: 200 })
  await expectRights(`PATCH ${LIST}/inconnu`, { ...refused, team: 404 }, { body: { operation: "hide" } })
})

test("masquer retire le message et classe ses signalements", async () => {
  const { team, post, send } = await reported()
  const { json, headers } = await team.get<StudyRoomReportsModel>(LIST)
  expect(headers.get("Cache-Control")).toBe("no-store")
  expect(json.posts).toEqual([{ publicId: post.public_id, author: "Awa Koné", room: "3ème 2", body: "À instruire" }])
  expect(await send("hide")).toMatchObject(REDIRECT)
  expect(await allPosts()).toMatchObject([{ hidden_by_id: team.user.id }])
  expect(await allReports()).toMatchObject([{ resolved_by_id: team.user.id }])
  expect((await team.get(LIST)).json).toEqual({ posts: [] })
})

test("classer garde le message visible", async () => {
  const { team, send } = await reported()
  expect(await send("dismiss")).toMatchObject(REDIRECT)
  expect(await allPosts()).toMatchObject([{ hidden_at: null }])
  expect(await allReports()).toMatchObject([{ resolved_by_id: team.user.id }])
})

test("un message déjà masqué garde son premier modérateur", async () => {
  const { author, team, send } = await reported(true)
  await send("hide")
  expect(await allPosts()).toMatchObject([{ hidden_by_id: author.user.id }])
  expect(await allReports()).toMatchObject([{ resolved_by_id: team.user.id }])
})

test("message inconnu : 404 ; opération inconnue : 422 ; rien ne change", async () => {
  const { send } = await reported()
  expect((await send("hide", "inconnu")).status).toBe(404)
  expect((await send("delete")).status).toBe(422)
  expect(await allPosts()).toMatchObject([{ hidden_at: null }])
  expect(await allReports()).toMatchObject([{ resolved_at: null }])
})

test("sans signalement en attente : 404", async () => {
  const { team, send } = await reported()
  await db().updateTable("study_room_reports").set({ resolved_at: new Date(), resolved_by_id: team.user.id }).execute()
  expect((await send("hide")).status).toBe(404)
  expect(await allPosts()).toMatchObject([{ hidden_at: null }])
})
