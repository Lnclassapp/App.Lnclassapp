// @vitest-environment happy-dom
import { act } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { PrivateStudyRoomModel } from "#contracts/classroom/private-study-rooms.ts"
import { IssuedInvitation } from "#web/screens/classroom/private-study-rooms/issued.tsx"
import { PrivateStudyRoom } from "#web/screens/classroom/private-study-rooms/show.tsx"
import { GuestStudyRoom } from "#web/screens/classroom/study-room-invitations/guest.tsx"
import { InvitationPreview } from "#web/screens/classroom/study-room-invitations/preview.tsx"
import { ClassroomStudyRoom } from "#web/screens/classroom/study-rooms/classroom.tsx"
import { StudyRooms } from "#web/screens/classroom/study-rooms/show.tsx"
import { StudyRoomPilots } from "#web/screens/teams/study-room-pilots/show.tsx"
import { one, press, render, stubApi, texts } from "../communication/support.tsx"
import { mountFor, renderFor } from "./student-support.tsx"

const HOME = "/salle-de-revision"
const ROOM: PrivateStudyRoomModel = {
  publicId: "p1",
  name: "Révision en groupe",
  ownerName: "Awa Koné",
  members: [
    { name: "Bintou Diallo", admin: true, publicId: "b1" },
    { name: "Moussa Traoré", admin: false, publicId: "m1" },
    { name: "Fatou Bamba", admin: false, publicId: "f1" },
  ],
  canManage: true,
  isOwner: true,
  invitations: [
    { publicId: "i1", guestName: "M. Touré", expiresAt: "2026-12-20T10:00:00Z" },
    { publicId: "i2", guestName: null, expiresAt: "2026-12-21T10:00:00Z" },
  ],
}
beforeEach(() => void vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} })))
const hrefs = (root: ParentNode) => [...root.querySelectorAll("a")].map((link) => link.getAttribute("href"))

describe("la liste des salles", () => {
  const at = "2026-12-08T09:30:00Z"
  it("montre les salles de classe et privées, et la fenêtre vide où elles s'ouvrent", async () => {
    const root = await renderFor(
      <StudyRooms
        classrooms={[{ publicId: "c1", name: "3e A", preview: { type: "post", author: "Bintou", excerpt: "C'est <b>quand</b> ?", at } }]}
        privateRooms={[{ publicId: "p1", name: "Révision en groupe", preview: null }]}
      />,
      { path: HOME },
    )
    expect(texts(root, "h1")).toEqual(["Révisions"])
    expect(root.textContent).toContain("Bintou : C'est <b>quand</b> ?")
    expect(hrefs(root)).toEqual(expect.arrayContaining([`${HOME}/classe/c1/seances`, `${HOME}/privees/p1/seances`]))
    const dialog = one(root, "dialog#study_room_window_dialog")
    expect([dialog.hasAttribute("open"), one(dialog, "button").getAttribute("aria-label")]).toEqual([false, "Fermer"])
    expect(dialog.querySelector("h1")).toBeNull()
  })
  it("sans salle, elle s'affiche quand même", async () => {
    const root = await renderFor(<StudyRooms classrooms={[]} privateRooms={[]} />, { path: HOME })
    expect(texts(root, "h1")).toEqual(["Révisions"])
  })
})

describe("l'entrée d'une salle", () => {
  it("la salle d'une classe annonce sa prochaine séance et ouvre ses activités", async () => {
    const next = { publicId: "s1", title: "Fractions", startsAt: "2026-12-10T15:00:00Z" }
    const root = await renderFor(<ClassroomStudyRoom publicId="c1" name="3e A" next={next} sessionsCount={2} postsCount={5} />)
    expect(texts(root, "h1")).toEqual(["3e A"])
    expect(root.textContent).toContain("Fractions")
    expect(hrefs(root)).toEqual(expect.arrayContaining([`${HOME}/classe/c1/seances`, `${HOME}/classe/c1/recre`]))
  })
  it("l'enseignant invité n'a que sa salle, sans la coque ; une invitation passée le dit", async () => {
    const shell = { user: null }
    const root = await renderFor(<GuestStudyRoom room={{ publicId: "p1", name: "Révision en groupe", guestName: "M. Touré" }} />, { shell })
    expect(root.textContent).toContain("M. Touré")
    expect(root.querySelector("aside")).toBeNull()
    expect(hrefs(root)).toEqual(expect.arrayContaining([`${HOME}/invite/p1/seances`, `${HOME}/invite/p1/recre`]))
    const gone = await renderFor(<GuestStudyRoom room={{ errors: {} }} />, { shell })
    expect(hrefs(gone)).toContain(`${HOME}/rejoindre`)
  })
  it("rejoindre : le code du lien part caché, sinon il se saisit ; un code refusé montre la page « plus disponible »", async () => {
    const link = await renderFor(<InvitationPreview invitation={{ code: "abc", guest: true }} />, { shell: { user: null } })
    expect(one<HTMLInputElement>(link, "input[name=code]").type).toBe("hidden")
    stubApi({ [`POST /api${HOME}/rejoindre`]: { status: 404, body: { errors: {} } } })
    const typed = await mountFor(<InvitationPreview invitation={{ code: null, guest: false }} />)
    const field = one<HTMLInputElement>(typed, "input[name=code]")
    expect([field.type, field.required]).toEqual(["text", true])
    field.value = "faux"
    await press(one(typed, "form[data-action-form] button[type=submit]"))
    expect(typed.querySelector("input[name=code]")).toBeNull()
    expect(hrefs(typed)).toContain(`${HOME}/rejoindre`)
  })
})

describe("une salle privée", () => {
  it("qui la crée gère ses membres et ses invitations ; trois lignes, puis le reste", async () => {
    const root = await renderFor(<PrivateStudyRoom room={ROOM} />)
    expect(texts(root, "#room-members li:not([hidden]) .font-medium")).toEqual(["Awa Koné", "Bintou Diallo", "Moussa Traoré"])
    expect(root.querySelectorAll("#room-members li[hidden]")).toHaveLength(1)
    const actions = [...root.querySelectorAll("form")].map((form) => form.getAttribute("action"))
    expect(actions).toEqual(expect.arrayContaining([`${HOME}/privees/p1/membres/b1`, `${HOME}/privees/p1/invitations/i1`]))
  })
  it("un simple membre lit les noms, sans un seul geste ni identifiant", async () => {
    const members = ROOM.members.map((member) => ({ ...member, publicId: null }))
    const root = await renderFor(<PrivateStudyRoom room={{ ...ROOM, members, canManage: false, isOwner: false, invitations: [] }} />)
    expect(root.textContent).toContain("Bintou Diallo")
    expect(root.querySelectorAll("form")).toHaveLength(0)
  })
  it("l'invitation créée remplace l'écran : lien et code pour un élève, le lien seul pour un enseignant", async () => {
    const invitation = { link: "http://test.host/salle-de-revision/rejoindre?code=abc", code: "ABCD", expiresAt: "2026-12-20T10:00:00Z" }
    stubApi({ [`POST /api${HOME}/privees/p1/invitations`]: { status: 201, body: invitation } })
    const root = await mountFor(<PrivateStudyRoom room={ROOM} />)
    const button = [...root.querySelectorAll<HTMLButtonElement>(`form[action$='/p1/invitations'] button`)][0]
    if (!button) throw new Error("pas de bouton d'invitation")
    await press(button)
    await act(async () => {})
    expect(one<HTMLInputElement>(root, "#study-room-invite-link").value).toBe(invitation.link)
    expect(texts(root, "#study-room-student-code")).toEqual(["ABCD"])
    const teacher = await renderFor(<IssuedInvitation {...invitation} code={null} backHref={`${HOME}/privees/p1`} />)
    expect(teacher.querySelector("#study-room-student-code")).toBeNull()
  })
})

it("« Pilote Révisions » : les niveaux, puis les classes de l'établissement choisi", async () => {
  const level = { key: "3e", name: "3e", enabled: true, enabledByLevel: false }
  const classroom = { key: "c1", name: "3e A", enabled: false, enabledByLevel: true }
  const schools = [{ publicId: "e1", name: "Lycée Classique" }]
  const team = { role: "team" as const, path: "/teams/study-room-pilot" }
  const root = await render(<StudyRoomPilots levels={[level]} schools={schools} school="e1" classrooms={[classroom]} />, team)
  expect(texts(root, "h1")).toEqual(["Pilote Révisions"])
  expect(one<HTMLSelectElement>(root, "select#school").value).toBe("e1")
  expect(one(root, "section[aria-labelledby=study-room-classes]").textContent).toContain("3e A")
  const before = await render(<StudyRoomPilots levels={[level]} schools={schools} school={null} classrooms={[]} />, team)
  expect(texts(before, "section[aria-labelledby=study-room-classes] li")).toEqual([])
})
