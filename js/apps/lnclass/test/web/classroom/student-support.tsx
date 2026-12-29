import { type ReactNode, use } from "react"
import type { HomeExercise, HomeNextStep, StudentHome, StudentHomeModel } from "#contracts/classroom/student-homes.ts"
import type { ShellModel } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { mount, render } from "../communication/support.tsx"

type Options = { shell?: Partial<ShellModel>; path?: string }
function WithShell({ shell, children }: { shell: Partial<ShellModel>; children: ReactNode }) {
  const outer = use(ShellContext)
  return <ShellContext value={{ ...outer, shell: { ...outer.shell, ...shell } }}>{children}</ShellContext>
}
const page = (node: ReactNode, shell: Partial<ShellModel> = {}) => <WithShell shell={shell}>{node}</WithShell>
/** L'écran d'un élève : le HTML du serveur, ou l'écran vivant ; `shell` change ce que la coque sait. */
export const renderFor = (node: ReactNode, { shell, path = "/students" }: Options = {}) => render(page(node, shell), { path })
export const mountFor = (node: ReactNode, { shell, path = "/students" }: Options = {}) => mount(page(node, shell), { path })

export const TODAY = "2026-12-09"
export const exercise = (attributes: Partial<HomeExercise> = {}): HomeExercise => ({
  publicId: "ex1",
  title: "Méiose, les étapes",
  materialName: "SVT",
  startedSessionPublicId: null,
  dueOn: "2026-12-11",
  questionCount: 6,
  answeredCount: 0,
  ...attributes,
})
export const step = (attributes: Partial<HomeNextStep> = {}): HomeNextStep => ({
  state: "due",
  exercise: exercise(),
  assigner: { gender: "male", lastName: "Touré" },
  otherLateCount: 0,
  recommended: null,
  review: null,
  doneCount: 0,
  totalCount: 3,
  ...attributes,
})
const COMMON: Pick<StudentHomeModel, "today" | "access" | "announcements" | "subjects"> = {
  today: TODAY,
  access: { status: "beta", daysLeft: null },
  announcements: { cards: [], anyReadable: false },
  subjects: [{ slug: "svt", name: "SVT", late: false }],
}
type Given = Partial<typeof COMMON>
export const home = (attributes: Partial<StudentHome> = {}, given: Given = {}): StudentHomeModel => ({
  ...COMMON,
  ...given,
  home: {
    classroomName: "Tle D 1",
    schoolName: "Lycée Classique",
    schoolLabel: "LCA",
    daysWorked: 3,
    activated: true,
    nextStep: step(),
    toDo: [],
    teacherSignupUrl: null,
    ...attributes,
  },
  withoutClassroom: null,
})
export const withoutClass = (removed: string | null = null, archived = false, given: Given = {}): StudentHomeModel => ({
  ...COMMON,
  ...given,
  home: null,
  withoutClassroom: { archived, removed },
})
