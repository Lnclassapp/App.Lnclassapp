import { db } from "@lnclass/db"
import { describe, expect, it } from "vitest"
import { StudentWorkQuery } from "#server/infrastructure/school/queries/student-work-query.ts"
import * as support from "./support.ts"
import {
  assignment,
  countQueries,
  create,
  currentYear,
  DAY,
  database,
  daysAgo,
  done,
  handIn,
  hoursAgo,
  type Id,
  inRollback,
  join,
  leave,
  level,
  medal,
  remediation,
  school,
  session,
  student,
  teacher,
} from "./support.ts"

database()

type Room = Awaited<ReturnType<typeof support.classroom>>
const query = new StudentWorkQuery()

async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  const [seconde, terminale] = [await level("2nde", 5), await level("Tle", 7)]
  const by = await teacher({ school: here })
  const classroom = (name = "2nde C 1", attributes: Parameters<typeof support.classroom>[0] = {}) =>
    support.classroom({ school_id: here.id, level_id: seconde.id, name, ...attributes })
  const given = (room: Room, attributes: Parameters<typeof assignment>[1] = {}) =>
    assignment(room, { assigned_by_id: by.id, ...attributes })
  const overview = (of: Id = here) => query.classrooms({ schoolId: of.id })
  const row = async (room: Room) => {
    const found = (await overview()).classrooms.find(({ publicId }) => publicId === room.public_id)
    if (!found) throw new Error("classe absente")
    return found
  }
  const page = (publicId: string) => query.classroom({ schoolId: here.id, publicId })
  const detail = async (room: Room) => {
    const found = await page(room.public_id)
    if (!found) throw new Error("classe sans page")
    return found
  }
  const works = async (room: Room) => (await detail(room)).members.map(({ work }) => work)
  const readLevel = (slug: string, options: { archives?: boolean; now?: Date } = {}) => query.level({ schoolId: here.id, slug, ...options })
  const levelOf = async (options: { archives?: boolean; now?: Date } = {}) => {
    const found = await readLevel("2nde", options)
    if (!found) throw new Error("niveau sans page")
    return found
  }
  return { here, terminale, classroom, given, overview, row, page, detail, works, readLevel, levelOf }
}
type Lycee = Awaited<ReturnType<typeof setup>>

// Arrivé depuis longtemps : jamais « nouveau », la liste suit les noms (UDR-0081 §3.7).
const settled = (room: Room, first_name: string, last_name: string) =>
  student({ classroom: room, first_name, last_name, joinedAt: daysAgo(30) })

/** DS-07 et DS-09 : 4 élèves, 2 devoirs ; Aya rend les deux, Moussa un (puis en remédiation), les autres aucun. */
async function secondeC1({ classroom, given }: Lycee): Promise<Room> {
  const room = await classroom()
  const [first, second] = [await given(room), await given(room)]
  const [aya, moussa] = [await settled(room, "Aya", "Bamba"), await settled(room, "Moussa", "Coulibaly")]
  await settled(room, "Fanta", "Diabaté")
  await settled(room, "Koffi", "Diallo")
  await handIn(aya, first, 80)
  await handIn(aya, second, 60)
  const copy = await handIn(moussa, first, 70)
  await remediation(copy, { id: first.assignable_id }, 100, { classroom_assignment_id: first.id })
  return room
}
const names = (rows: { name: string }[]) => rows.map(({ name }) => name)
const headcounts = (rows: { studentsCount: number }[]) => rows.map(({ studentsCount }) => studentsCount)

describe("StudentWorkQuery#classrooms", () => {
  it(
    "DS-07 : élèves, devoirs, taux de rendu, sans médaille",
    inRollback(async () => {
      const lycee = await setup()
      const room = await secondeC1(lycee)
      expect(await lycee.row(room)).toEqual({
        publicId: room.public_id,
        name: "2nde C 1",
        levelName: "2nde",
        levelSlug: "2nde",
        studentsCount: 4,
        assignmentsCount: 2,
        submittedCount: 3,
        submissionRate: 38,
        medals: {},
        teachersCount: 0,
        archivedAt: null,
        isArchived: false,
      })
    }),
  )

  it(
    "l'établissement et l'année ; seulement les classes actives de l'année ; les médailles non lues restent null",
    inRollback(async () => {
      const { here, classroom, overview } = await setup()
      await classroom()
      await classroom("2nde C 2", { status: "archived" })
      await classroom("2nde C 3", { school_year: "2020-2021" })
      const board = await overview()
      expect([board.schoolName, board.schoolYear, names(board.classrooms)]).toEqual([
        "Lycée Moderne de Bouaké",
        currentYear(),
        ["2nde C 1"],
      ])
      expect((await query.classrooms({ schoolId: here.id, medals: false })).classrooms.map(({ medals }) => medals)).toEqual([null])
    }),
  )

  it(
    "chaque élève présent compte une fois dans l'établissement, quel que soit le nombre de ses classes",
    inRollback(async () => {
      const { classroom, overview } = await setup()
      const [first, second] = [await classroom(), await classroom("2nde C 2")]
      await join(await student({ classroom: first }), second, { primary: false })
      await student({ classroom: second })
      await student({ classroom: second, anonymized_at: new Date() })
      await leave(await student({ classroom: first }))
      const board = await overview()
      expect([headcounts(board.classrooms), board.studentsCount]).toEqual([[1, 2], 2])
      expect((await overview(await school())).studentsCount).toBe(0)
    }),
  )

  it(
    "triées par position du niveau, puis par nom",
    inRollback(async () => {
      const { classroom, terminale, overview } = await setup()
      expect((await overview()).classrooms).toEqual([])
      await classroom("Tle D 2", { level_id: terminale.id })
      await classroom("2nde C 2")
      await classroom("2nde A 1")
      expect(names((await overview()).classrooms)).toEqual(["2nde A 1", "2nde C 2", "Tle D 2"])
    }),
  )

  it(
    "sans élève ou sans devoir : ni taux ni médaille",
    inRollback(async () => {
      const { classroom, given, row } = await setup()
      const [empty, lonely, unfollowed] = [await classroom(), await classroom("2nde C 2"), await classroom("2nde C 3")]
      await student({ classroom: lonely })
      await given(unfollowed)
      const none = { submittedCount: 0, submissionRate: null, medals: {} }
      expect(await row(empty)).toMatchObject({ studentsCount: 0, assignmentsCount: 0, ...none })
      expect(await row(lonely)).toMatchObject({ studentsCount: 1, assignmentsCount: 0, ...none })
      expect(await row(unfollowed)).toMatchObject({ studentsCount: 0, assignmentsCount: 1, ...none })
    }),
  )

  it(
    "un devoir archivé reste donné et rendu",
    inRollback(async () => {
      const { classroom, given, row } = await setup()
      const room = await classroom()
      await handIn(await student({ classroom: room }), await given(room, { status: "archived" }), 50)
      expect(await row(room)).toMatchObject({ studentsCount: 1, assignmentsCount: 1, submissionRate: 100 })
    }),
  )

  it(
    "un élève parti ou anonymisé n'est ni compté ni lu",
    inRollback(async () => {
      const { classroom, given, row, works } = await setup()
      const room = await classroom()
      const devoir = await given(room)
      const gone = await student({ classroom: room })
      const others = [await student({ classroom: room }), gone, await student({ classroom: room, anonymized_at: new Date() })]
      for (const one of others) await handIn(one, devoir)
      await leave(gone)
      expect(await row(room)).toMatchObject({ studentsCount: 1, submittedCount: 1, submissionRate: 100 })
      expect((await works(room)).map(({ submittedCount }) => submittedCount)).toEqual([1])
    }),
  )

  it(
    "rendu : une session terminée, sur un devoir de la classe, par l'un de ses élèves",
    inRollback(async () => {
      const { classroom, given, row, works } = await setup()
      const room = await classroom()
      const devoir = await given(room)
      const one = await student({ classroom: room })
      const exercise = { id: devoir.assignable_id }
      await session(one, exercise, { status: "abandoned", classroom_assignment_id: devoir.id })
      await session(one, exercise, { classroom_assignment_id: devoir.id })
      await done(one, exercise, 90)
      await handIn(one, await given(await classroom("2nde C 2")), 90)
      expect((await row(room)).submissionRate).toBe(0)
      expect(await works(room)).toMatchObject([{ submittedCount: 0, medals: {} }])
    }),
  )

  it(
    "un exercice fait en remédiation est rendu, et compte dans le taux",
    inRollback(async () => {
      const { classroom, given, row, works } = await setup()
      const room = await classroom("3ème B")
      const [x, y] = [await given(room), await given(room)]
      const failed = await handIn(await settled(room, "Aya", "Bamba"), x, 25)
      await remediation(failed, { id: y.assignable_id }, 80, { classroom_assignment_id: y.id })
      for (const index of [1, 2, 3, 4]) await handIn(await settled(room, "Awa", `Zz${index}`), x, 50)
      expect((await row(room)).submissionRate, "6 sur 10").toBe(60)
      expect((await works(room))[0]).toEqual({ displayName: "Aya Bamba", submittedCount: 2, medals: {} })
    }),
  )

  it(
    "rendu par la seule remédiation, ou rendu deux fois : une fois",
    inRollback(async () => {
      const { classroom, given, row, works } = await setup()
      const [remedied, twice] = [await classroom(), await classroom("2nde C 2")]
      const [first, second] = [await given(remedied), await given(twice)]
      const failed = await done(await student({ classroom: remedied }), await create("exercises"), 30)
      await remediation(failed, { id: first.assignable_id }, 90, { classroom_assignment_id: first.id })
      const one = await student({ classroom: twice })
      for (const score of [40, 70]) await handIn(one, second, score)
      for (const room of [remedied, twice]) {
        expect((await row(room)).submissionRate).toBe(100)
        expect((await works(room)).map(({ submittedCount }) => submittedCount)).toEqual([1])
      }
    }),
  )

  it(
    "un élève de deux classes ne compte que dans la classe du devoir, et seulement s'il y est présent",
    inRollback(async () => {
      const { classroom, given, row, works } = await setup()
      const [first, second] = [await classroom(), await classroom("2nde C 2")]
      const [firstDevoir, secondDevoir] = [await given(first), await given(second)]
      const both = await settled(first, "Awa", "Koné")
      await join(both, second, { primary: false })
      await handIn(both, firstDevoir, 40)
      for (const score of [80, 60]) await handIn(both, secondDevoir, score)
      const left = await settled(first, "Yao", "Kouassi")
      await join(left, second, { leftAt: new Date() })
      await handIn(left, secondDevoir)
      await handIn(left, firstDevoir, 20)
      expect(await row(first)).toMatchObject({ studentsCount: 2, assignmentsCount: 1, submissionRate: 100 })
      expect(await row(second)).toMatchObject({ studentsCount: 1, assignmentsCount: 1, submissionRate: 100 })
      const [awa, yao] = [
        { displayName: "Awa Koné", submittedCount: 1 },
        { displayName: "Yao Kouassi", submittedCount: 1 },
      ]
      expect([await works(first), await works(second)]).toMatchObject([[awa, yao], [awa]])
      expect(await works(second)).toHaveLength(1)
    }),
  )
})

describe("StudentWorkQuery, médailles", () => {
  const award = async (to: Id, on: Awaited<ReturnType<typeof assignment>>, tier: string) =>
    medal(await done(to, await create("exercises"), 80, { classroom_assignment_id: on.id }), tier)

  it(
    "DS-08 : une répartition par exercice, des seuls élèves présents et non anonymisés",
    inRollback(async () => {
      const { classroom, given, row, detail, works } = await setup()
      const room = await classroom()
      const [first, second] = [await given(room), await given(room)]
      const [aya, moussa] = [await settled(room, "Aya", "Bamba"), await settled(room, "Moussa", "Coulibaly")]
      await settled(room, "Fanta", "Diabaté")
      const gone = await student({ classroom: room })
      await award(aya, first, "gold")
      await award(aya, second, "bronze")
      await award(moussa, first, "bronze")
      await award(gone, first, "diamond")
      await award(await student({ classroom: room, anonymized_at: new Date() }), first, "diamond")
      await leave(gone)
      expect((await row(room)).medals).toEqual({ bronze: 2, gold: 1 })
      expect((await detail(room)).classroom.medals).toEqual({ bronze: 2, gold: 1 })
      expect((await works(room)).map(({ displayName, medals }) => [displayName, medals])).toEqual([
        ["Aya Bamba", { bronze: 1, gold: 1 }],
        ["Moussa Coulibaly", { bronze: 1 }],
        ["Fanta Diabaté", {}],
      ])
    }),
  )

  it(
    "une médaille gagnée dans une autre classe de l'élève n'est pas lue ici",
    inRollback(async () => {
      const { classroom, given, row } = await setup()
      const [room, other] = [await classroom(), await classroom("2nde C 2")]
      const one = await student({ classroom: room })
      await join(one, other, { primary: false })
      await award(one, await given(other), "gold")
      expect([(await row(room)).medals, (await row(other)).medals]).toEqual([{}, { gold: 1 }])
    }),
  )
})

describe("StudentWorkQuery#classroom", () => {
  it(
    "DS-09 : chaque élève présent, rendus et médailles ; CA-B7 : le lien et le code de la classe",
    inRollback(async () => {
      const lycee = await setup()
      const room = await secondeC1(lycee)
      await leave(await student({ classroom: room, first_name: "Awa", last_name: "Adou" }))
      await student({ classroom: room, first_name: "Awa", last_name: "Aka", anonymized_at: new Date() })
      const found = await lycee.detail(room)
      expect(found.classroom).toEqual(await lycee.row(room))
      expect(found.link).toEqual({ publicId: room.public_id, name: "2nde C 1", linkToken: room.link_token, joinCode: room.join_code })
      expect(found.newStudentsCount).toBe(0)
      expect(found.members.map(({ work }) => work)).toEqual([
        { displayName: "Aya Bamba", submittedCount: 2, medals: {} },
        { displayName: "Moussa Coulibaly", submittedCount: 1, medals: {} },
        { displayName: "Fanta Diabaté", submittedCount: 0, medals: {} },
        { displayName: "Koffi Diallo", submittedCount: 0, medals: {} },
      ])
    }),
  )

  it(
    "les nouveaux d'abord, du plus récent au plus ancien, puis les autres par nom ; une classe vide ne liste personne",
    inRollback(async () => {
      const { classroom, detail } = await setup()
      const room = await classroom()
      expect((await detail(room)).members).toEqual([])
      const arrivals = { Adjobi: daysAgo(30), Bamba: daysAgo(3), Zadi: hoursAgo(1), Kone: daysAgo(20) }
      for (const [last_name, joinedAt] of Object.entries(arrivals))
        await student({ classroom: room, first_name: "Awa", last_name, joinedAt, joinedVia: "link" })
      const { members, newStudentsCount } = await detail(room)
      expect(members.map(({ displayName, newcomer }) => [displayName, newcomer])).toEqual([
        ["Awa Zadi", true],
        ["Awa Bamba", true],
        ["Awa Adjobi", false],
        ["Awa Kone", false],
      ])
      expect([newStudentsCount, members[0]?.joinedVia]).toEqual([2, "link"])
    }),
  )

  it(
    "DS-10 : rien d'un autre établissement, et sa classe n'a pas de page ici",
    inRollback(async () => {
      const lycee = await setup()
      await secondeC1(lycee)
      const elsewhere = await school({ name: "Lycée Classique d'Abidjan" })
      const other = await lycee.classroom("Tle D 1", { school_id: elsewhere.id })
      await handIn(await student({ classroom: other }), await lycee.given(other))
      expect(names((await lycee.overview()).classrooms)).toEqual(["2nde C 1"])
      expect(await lycee.page(other.public_id)).toBeNull()
      expect(names((await lycee.overview(elsewhere)).classrooms)).toEqual(["Tle D 1"])
    }),
  )

  it(
    "une classe inconnue, archivée ou d'une autre année n'a pas de page",
    inRollback(async () => {
      const { classroom, page } = await setup()
      const archived = await classroom("2nde C 2", { status: "archived" })
      const past = await classroom("2nde C 3", { school_year: "2020-2021" })
      for (const publicId of ["inconnu", archived.public_id, past.public_id]) expect(await page(publicId)).toBeNull()
    }),
  )
})

describe("StudentWorkQuery#level", () => {
  /** ADR-0088 : une classe active, une archivée il y a 3 jours, une il y a 8 jours ; un élève dans chacune. */
  async function archivedLevel({ classroom }: Lycee) {
    await student({ classroom: await classroom("2nde C 1") })
    for (const [name, days] of [
      ["2nde A 9", 3],
      ["2nde A 8", 8],
    ] as const)
      await student({ classroom: await classroom(name, { status: "archived", archived_at: daysAgo(days) }) })
  }

  it(
    "AD-09 : ses classes actives de l'année, par nom, avec les lignes de l'accueil",
    inRollback(async () => {
      const lycee = await setup()
      const room = await secondeC1(lycee)
      const second = await lycee.classroom("2nde A 2")
      await lycee.classroom("Tle D 1", { level_id: lycee.terminale.id })
      const classrooms = [await lycee.row(second), await lycee.row(room)]
      expect(await lycee.levelOf()).toEqual({
        levelName: "2nde",
        levelSlug: "2nde",
        studentsCount: 4,
        teachersCount: 0,
        olderArchivesCount: 0,
        classrooms,
        activeClassrooms: classrooms,
      })
    }),
  )

  it(
    "AD-09 : un élève de deux classes du niveau compte une fois dans le niveau",
    inRollback(async () => {
      const { classroom, levelOf } = await setup()
      const [first, second] = [await classroom(), await classroom("2nde A 2")]
      await join(await student({ classroom: first }), second, { primary: false })
      await student({ classroom: second })
      await leave(await student({ classroom: second }))
      await student({ classroom: second, anonymized_at: new Date() })
      const found = await levelOf()
      expect([headcounts(found.classrooms), found.studentsCount]).toEqual([[2, 1], 2])
    }),
  )

  it(
    "AD-10 et AD-11 : ni autre établissement ni autre année ; un niveau inconnu ou sans classe n'a pas de page",
    inRollback(async () => {
      const { classroom, terminale, levelOf, readLevel } = await setup()
      const elsewhere = { school_id: (await school()).id }
      await classroom()
      await classroom("2nde C 3", { school_year: "2020-2021" })
      await classroom("2nde C 4", elsewhere)
      await classroom("Tle D 1", { level_id: terminale.id, ...elsewhere })
      await classroom("Tle D 2", { level_id: terminale.id, school_year: "2020-2021" })
      expect(names((await levelOf()).classrooms)).toEqual(["2nde C 1"])
      for (const slug of ["7eme", "tle", ""]) expect(await readLevel(slug), slug).toBeNull()
    }),
  )

  it(
    "ADR-0088 : une archivée récente suit les actives, avec son effectif ; les plus anciennes sur demande ; 7 jours comptés de maintenant",
    inRollback(async () => {
      const lycee = await setup()
      await archivedLevel(lycee)
      const seen = await lycee.levelOf()
      expect(seen.classrooms.map((row) => [row.name, row.isArchived, row.archivedAt !== null, row.studentsCount])).toEqual([
        ["2nde C 1", false, false, 1],
        ["2nde A 9", true, true, 1],
      ])
      expect(seen.olderArchivesCount).toBe(1)
      const all = await lycee.levelOf({ archives: true })
      expect([names(all.classrooms), all.olderArchivesCount]).toEqual([["2nde C 1", "2nde A 8", "2nde A 9"], 1])
      const later = await lycee.levelOf({ now: new Date(Date.now() + 5 * DAY) })
      expect([names(later.classrooms), later.olderArchivesCount]).toEqual([["2nde C 1"], 2])
    }),
  )

  it(
    "ADR-0088 : les totaux du niveau et l'accueil ne comptent pas les archivées ; lire n'écrit rien",
    inRollback(async () => {
      const lycee = await setup()
      await archivedLevel(lycee)
      const rooms = () => db().selectFrom("classrooms").orderBy("id").select(["id", "status", "archived_at", "updated_at"]).execute()
      const before = await rooms()
      expect(await lycee.levelOf({ archives: true })).toMatchObject({ studentsCount: 1, teachersCount: 0 })
      expect(await rooms()).toEqual(before)
      const home = await lycee.overview()
      expect([names(home.classrooms), home.studentsCount]).toEqual([["2nde C 1"], 1])
    }),
  )

  it(
    "ADR-0088 : un niveau dont toutes les classes sont archivées garde sa page",
    inRollback(async () => {
      const { classroom, levelOf } = await setup()
      await classroom("2nde C 1", { status: "archived", archived_at: daysAgo(9) })
      expect(await levelOf()).toMatchObject({ classrooms: [], studentsCount: 0, teachersCount: 0, olderArchivesCount: 1 })
      expect(names((await levelOf({ archives: true })).classrooms)).toEqual(["2nde C 1"])
    }),
  )

  it(
    "ADR-0088 : les enseignants par classe, une fois dans le niveau, les archivées à part",
    inRollback(async () => {
      const { here, classroom, levelOf } = await setup()
      const [first, second] = [await classroom(), await classroom("2nde C 2")]
      const gone = await classroom("2nde C 3", { status: "archived", archived_at: daysAgo(1) })
      await teacher({ school: here, classrooms: [first, second, gone] })
      await teacher({ school: here, classrooms: [second] })
      const found = await levelOf()
      expect([found.classrooms.map(({ teachersCount }) => teachersCount), found.teachersCount]).toEqual([[1, 2, 1], 2])
    }),
  )

  it(
    "le nombre de requêtes ne suit pas le volume",
    inRollback(async () => {
      const { classroom, terminale, given, overview, detail, levelOf } = await setup()
      const build = async (count: number, from = 0) => {
        const rooms: Room[] = []
        for (let index = from; index < from + count; index++) {
          await student({ classroom: await classroom(`A${index}`, { status: "archived", archived_at: daysAgo(1) }) })
          const room = await classroom(`C${index}`, index % 2 ? { level_id: terminale.id } : {})
          const devoir = await given(room)
          for (const _ of [1, 2]) await handIn(await student({ classroom: room }), devoir, 50)
          rooms.push(room)
        }
        return rooms
      }
      const counts = async ([room]: Room[]) => {
        if (!room) throw new Error("aucune classe")
        return [await countQueries(overview), await countQueries(() => detail(room)), await countQueries(levelOf)]
      }
      const small = await counts(await build(1))
      expect(await counts(await build(3, 1))).toEqual(small)
    }),
  )
})
