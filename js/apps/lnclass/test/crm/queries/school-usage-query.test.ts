import { inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { SchoolUsageQuery } from "#server/infrastructure/crm/queries/school-usage-query.ts"
import {
  assignment,
  classroom,
  database,
  dayOf,
  daysAgo,
  exercised,
  exerciseWith,
  pupil,
  queriesOf,
  school,
  schoolAdmin,
  student,
  TODAY,
  teacher,
} from "./support.ts"

database()
const usage = (...schoolIds: number[]) => new SchoolUsageQuery().call({ schoolIds, today: TODAY })

async function world() {
  const own = await school()
  const { id: classroomId } = await classroom(own)
  return { own, classroomId, read: async () => (await usage(own.id)).get(own.id) }
}

test(
  "chaque école demandée a sa réponse, des zéros et aucune date sans rattachement ; aucune école, rien",
  inRollback(async () => {
    const { own, read } = await world()
    expect(await usage()).toEqual(new Map())
    expect(await read()).toEqual({
      schoolId: own.id,
      accountsCount: 0,
      activeStudentsCount: 0,
      lastActivityOn: null,
      firstAttachedOn: null,
    })
    const other = await school()
    expect([...(await usage(own.id, other.id)).keys()].sort()).toEqual([own.id, other.id].sort())
  }),
)

test(
  "les comptes : enseignants, direction non archivée et élèves placés, jamais un anonymisé ni un élève parti",
  inRollback(async () => {
    const { own, classroomId, read } = await world()
    await teacher({ school: own, anonymized_at: daysAgo(1) })
    await pupil(classroomId, { anonymized_at: daysAgo(1) })
    await pupil(classroomId, { leftAt: daysAgo(1) })
    await schoolAdmin(own, { staff: { archived_at: daysAgo(1), archived_by_id: (await student()).id } })
    await student()
    await teacher()
    expect((await read())?.accountsCount).toBe(0)

    await teacher({ school: own })
    await schoolAdmin(own)
    await pupil(classroomId)
    expect((await read())?.accountsCount).toBe(3)
  }),
)

test(
  "élèves actifs : les placés qui ont commencé un exercice sur 14 jours, comptés une fois",
  inRollback(async () => {
    const { classroomId, read } = await world()
    const recent = await pupil(classroomId)
    await exercised(recent.id, 2)
    await exercised(recent.id, 13)
    await exercised((await pupil(classroomId)).id, 14)
    await exercised((await student()).id, 1)

    expect((await read())?.activeStudentsCount).toBe(1)
  }),
)

test(
  "dernière activité : la plus récente d'une session et d'un devoir donné ; premier rattachement : le plus ancien",
  inRollback(async () => {
    const { own, classroomId, read } = await world()
    await exercised((await pupil(classroomId, { joinedAt: daysAgo(10) })).id, 10)
    await teacher({ school: own, attachedAt: daysAgo(30) })
    expect(await read()).toMatchObject({ lastActivityOn: dayOf(-10), firstAttachedOn: dayOf(-30) })

    await assignment(classroomId, (await exerciseWith()).id, { assigned_at: daysAgo(4) })
    await schoolAdmin(own, { staff: { created_at: daysAgo(50) } })
    expect(await read()).toMatchObject({ lastActivityOn: dayOf(-4), firstAttachedOn: dayOf(-50) })
  }),
)

test(
  "l'usage reste séparé entre écoles, en trois requêtes quel que soit leur nombre",
  inRollback(async () => {
    const [one, two] = [await school(), await school()]
    await teacher({ school: one })
    for (let index = 0; index < 2; index++) await teacher({ school: two })
    const ids = [one.id, two.id]
    const few = await queriesOf(() => usage(...ids))
    expect(ids.map((id) => few.result.get(id)?.accountsCount)).toEqual([1, 2])

    for (let index = 0; index < 4; index++) ids.push((await school()).id)
    const many = await queriesOf(() => usage(...ids))
    expect([few.statements.length, many.statements.length]).toEqual([3, 3])
  }),
)
