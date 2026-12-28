import { inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { ReadableMessages } from "#server/infrastructure/communication/queries/readable-messages.ts"
import {
  actorOf,
  classroom,
  DAY,
  database,
  HOUR,
  join,
  leave,
  type MessageRow,
  message,
  school,
  schoolAdmin,
  shift,
  student,
  teacher,
  teamMember,
  type User,
  update,
} from "./support.ts"

database()
const rule = new ReadableMessages()
const reader = async (user: User) => rule.readerFor({ actor: await actorOf(user) })

async function world() {
  const now = new Date()
  const lauriers = await school({ name: "Collège Les Lauriers" })
  const bouake = await school({ name: "Lycée de Bouaké" })
  const [troisiemeA, troisiemeB, troisiemeC] = [await classroom(lauriers), await classroom(lauriers), await classroom(lauriers)]
  const team = await teamMember()
  return {
    now,
    lauriers,
    bouake,
    troisiemeA,
    troisiemeB,
    troisiemeC,
    team,
    awa: await student(troisiemeB.id),
    titles: async (user: User, at = now) => {
      const rows = await rule
        .scope({ reader: await reader(user), now: at })
        .select("messages.title")
        .execute()
      return rows.map((row) => row.title).sort()
    },
    reads: async (user: User, { public_id }: MessageRow, at = now) =>
      rule.isReadable({ reader: await reader(user), publicId: public_id, now: at }),
    /** Lisible par Awa sauf si le test change une condition : publiée il y a une heure, nationale, pour les élèves. */
    announce: (title: string, columns: Parameters<typeof message>[1] = {}) => message(team, { title, ...columns }),
  }
}

test(
  "readerFor : l'élève par sa classe principale active, l'enseignant et la direction par leur établissement, l'équipe seule",
  inRollback(async () => {
    const { lauriers, bouake, troisiemeB, awa, team } = await world()
    const kouassi = await teacher({ school: lauriers })
    const direction = await schoolAdmin(bouake)

    expect(await reader(awa)).toEqual({ userId: awa.id, role: "student", schoolId: lauriers.id, classroomId: troisiemeB.id })
    expect(await reader(kouassi)).toEqual({ userId: kouassi.id, role: "teacher", schoolId: lauriers.id, classroomId: null })
    expect(await reader(direction)).toEqual({ userId: direction.id, role: "school_admin", schoolId: bouake.id, classroomId: null })
    expect(await reader(team)).toEqual({ userId: team.id, role: "team", schoolId: null, classroomId: null })
  }),
)

test(
  "B-035 : sans classe principale active, pas de classe et l'établissement de la dernière inscription",
  inRollback(async () => {
    const { lauriers, bouake, troisiemeB } = await world()
    const left = await student(troisiemeB.id)
    await leave(left.id)
    const secondary = await student()
    await join(troisiemeB.id, secondary.id)
    const archived = await student((await classroom(lauriers, { status: "archived" })).id)
    for (const user of [left, secondary, archived])
      expect(await reader(user)).toEqual({ userId: user.id, role: "student", schoolId: lauriers.id, classroomId: null })

    const never = await student()
    expect(await reader(never)).toEqual({ userId: never.id, role: "student", schoolId: null, classroomId: null })

    const moved = await student()
    const former = await join(troisiemeB.id, moved.id, { primary: true, left_at: shift(new Date(), -2 * DAY) })
    await update("classroom_students", former.id, { joined_at: shift(new Date(), -365 * DAY) })
    const last = await join((await classroom(bouake)).id, moved.id, { primary: true, left_at: shift(new Date(), -DAY) })
    await update("classroom_students", last.id, { joined_at: shift(new Date(), -30 * DAY) })
    expect((await reader(moved)).schoolId).toBe(bouake.id)
  }),
)

test(
  "B-035 : l'élève parti lit encore les annonces de son école, ni celles d'une autre ni celles d'une classe",
  inRollback(async () => {
    const { lauriers, bouake, troisiemeB, announce, titles } = await world()
    const left = await student(troisiemeB.id)
    await leave(left.id)
    await announce("Collège", { school_id: lauriers.id })
    await announce("Bouaké", { school_id: bouake.id })
    await message(await teacher({ school: lauriers }), { title: "Fiches", audience: "classrooms", classrooms: [troisiemeB] })

    expect(await titles(left)).toEqual(["Collège"])
  }),
)

test(
  "seule une annonce publiée se lit",
  inRollback(async () => {
    const { now, awa, announce, titles } = await world()
    await announce("Publiée")
    await announce("Brouillon", { status: "draft", ends_at: shift(now, DAY) })
    await announce("Programmée", { status: "scheduled" })
    await announce("Archivée", { status: "archived" })
    await announce("Retirée", { status: "withdrawn" })

    expect(await titles(awa)).toEqual(["Publiée"])
  }),
)

test(
  "AN-08 : elle se lit dès sa parution, et plus à partir de sa date de fin",
  inRollback(async () => {
    const { now, awa, announce, reads, titles } = await world()
    const later = await announce("Plus tard", { published_at: shift(now, HOUR) })
    expect(await reads(awa, later)).toBe(false)
    expect(await reads(awa, later, shift(now, HOUR))).toBe(true)
    await update("messages", later.id, { status: "archived" })

    const ended = await announce("Rentrée", { published_at: shift(now, -30 * DAY), ends_at: now })
    expect(await reads(awa, ended, shift(now, -1000))).toBe(true)
    expect(await reads(awa, ended)).toBe(false)
    expect(await titles(awa, shift(now, DAY))).toEqual([])
  }),
)

test(
  "une annonce pour un rôle n'est lue que par lui",
  inRollback(async () => {
    const { lauriers, awa, announce, titles } = await world()
    await announce("Élèves")
    await announce("Enseignants", { audience: "teachers" })
    await announce("Directions", { audience: "school_admins" })

    expect(await titles(awa)).toEqual(["Élèves"])
    expect(await titles(await teacher({ school: lauriers }))).toEqual(["Enseignants"])
    expect(await titles(await schoolAdmin(lauriers))).toEqual(["Directions"])
  }),
)

test(
  "AN-01 : une annonce nationale pour tous se lit dans chaque établissement et chaque rôle",
  inRollback(async () => {
    const { lauriers, bouake, awa, announce, reads } = await world()
    const row = await announce("Rentrée numérique", { audience: "all" })
    const adults = [
      await teacher({ school: lauriers }),
      await teacher({ school: bouake }),
      await schoolAdmin(lauriers),
      await schoolAdmin(bouake),
    ]
    for (const user of [awa, await student((await classroom(bouake)).id), ...adults]) expect(await reads(user, row), user.role).toBe(true)
  }),
)

test(
  "AN-02, AN-03 : une annonce d'établissement ne se lit que là, et par la seule audience choisie",
  inRollback(async () => {
    const { lauriers, bouake, awa, announce, reads, titles } = await world()
    const row = await announce("Concours de maths", { school_id: lauriers.id })
    await message(await schoolAdmin(lauriers), { title: "Devoirs communs", school_id: lauriers.id })

    expect(await titles(awa)).toEqual(["Concours de maths", "Devoirs communs"])
    expect(await titles(await student((await classroom(bouake)).id))).toEqual([])
    for (const user of [await student(), await teacher({ school: lauriers }), await schoolAdmin(lauriers)])
      expect(await reads(user, row), user.role).toBe(false)

    const teachers = await announce("Conseil de classe", { audience: "teachers", school_id: lauriers.id })
    const directions = await announce("Réunion des directions", { audience: "school_admins", school_id: lauriers.id })
    expect(await reads(await teacher({ school: lauriers }), teachers)).toBe(true)
    expect(await reads(await teacher({ school: bouake }), teachers)).toBe(false)
    expect(await reads(await schoolAdmin(lauriers), directions)).toBe(true)
    expect(await reads(await schoolAdmin(bouake), directions)).toBe(false)
  }),
)

test(
  "une annonce sans établissement se lit partout, et par un lecteur sans établissement",
  inRollback(async () => {
    const { bouake, awa, announce, reads } = await world()
    const row = await announce("Rentrée numérique")
    for (const user of [awa, await student((await classroom(bouake)).id), await student()]) expect(await reads(user, row)).toBe(true)
  }),
)

test(
  "AN-05 : les classes ciblées, lues par les élèves dont c'est la classe principale, et par personne d'autre",
  inRollback(async () => {
    const { lauriers, awa, troisiemeA, troisiemeB, troisiemeC, reads } = await world()
    const kouassi = await teacher({ classrooms: [troisiemeB, troisiemeC] })
    const row = await message(kouassi, { audience: "classrooms", classrooms: [troisiemeB, troisiemeC] })
    const secondary = await student(troisiemeA.id)
    await join(troisiemeB.id, secondary.id)

    expect(await reads(awa, row)).toBe(true)
    expect(await reads(await student(troisiemeC.id), row)).toBe(true)
    expect(await reads(await student(troisiemeA.id), row)).toBe(false)
    expect(await reads(secondary, row), "classe secondaire").toBe(false)
    for (const adult of [kouassi, await teacher({ classrooms: [troisiemeB] }), await schoolAdmin(lauriers)])
      expect(await reads(adult, row), adult.role).toBe(false)
  }),
)

test(
  "AN-21 : l'élève jamais inscrit ne lit que les annonces nationales pour tous ou pour les élèves",
  inRollback(async () => {
    const { lauriers, troisiemeB, announce, titles } = await world()
    await announce("Tous", { audience: "all" })
    await announce("Élèves")
    await announce("Enseignants", { audience: "teachers" })
    await announce("Collège", { school_id: lauriers.id })
    await message(await teacher({ school: lauriers }), { title: "Fiches", audience: "classrooms", classrooms: [troisiemeB] })

    expect(await titles(await student())).toEqual(["Tous", "Élèves"])
  }),
)

test(
  "AN-21 : l'élève qui change de classe ne lit plus l'ancienne et lit la nouvelle",
  inRollback(async () => {
    const { lauriers, awa, troisiemeB, titles } = await world()
    const quatrieme = await classroom(lauriers)
    const kouassi = await teacher({ school: lauriers })
    await message(kouassi, { title: "Nouvelles fiches", audience: "classrooms", classrooms: [troisiemeB] })
    await message(kouassi, { title: "Sortie", audience: "classrooms", classrooms: [quatrieme] })
    await leave(awa.id)
    await join(quatrieme.id, awa.id, { primary: true })

    expect(await titles(awa)).toEqual(["Sortie"])
  }),
)

test(
  "l'équipe n'est l'audience d'aucune annonce ; un identifiant inconnu ne se lit pas",
  inRollback(async () => {
    const { now, team, awa, announce, reads, titles } = await world()
    const row = await announce("Rentrée numérique", { audience: "all" })

    expect(await titles(team)).toEqual([])
    expect(await reads(team, row)).toBe(false)
    expect(await reads(awa, row)).toBe(true)
    expect(await rule.isReadable({ reader: await reader(awa), publicId: "inconnu", now })).toBe(false)
  }),
)
