// @vitest-environment happy-dom
import { act, type ReactNode } from "react"
import { hydrateRoot, type Root } from "react-dom/client"
import { renderToString } from "react-dom/server"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { CopyQuestion } from "#contracts/assessment/exercise-sessions.ts"
import { OfflineBanner } from "#web/components/offline-banner.tsx"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { Written } from "#web/screens/assessment/exercise-sessions/kinds/written.tsx"
import { ExerciseSessionShow } from "#web/screens/assessment/exercise-sessions/show.tsx"
import { Paper } from "#web/screens/catalog/courses/sheets/paper.tsx"
import { StudyRooms } from "#web/screens/classroom/study-rooms/show.tsx"
import { one } from "../communication/support.tsx"

// React refait toute la page (erreur 418) quand le premier affichage du téléphone diffère de celui du serveur.
const SHELL = {
  ...EMPTY_SHELL,
  user: { name: "Awa", role: "student" as const, detail: null, avatarUrl: null, publicId: null, about: null },
}
const STUDENT = "student"
let root: Root | undefined
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"] }))
afterEach(async () => {
  await act(async () => root?.unmount())
  document.body.innerHTML = ""
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
})

/** La page écrite par le serveur, puis reprise par le téléphone après `between`. */
async function hydrated(node: ReactNode, between: () => void) {
  const page = <ShellContext value={{ shell: SHELL, theme: null, path: "/" }}>{node}</ShellContext>
  document.body.innerHTML = `<div>${renderToString(page)}</div>`
  between()
  const container = one(document.body, "body > div")
  const errors: unknown[] = []
  await act(async () => {
    root = hydrateRoot(container, page, { onRecoverableError: (error) => errors.push(error) })
  })
  expect(errors).toEqual([])
  return container
}

it("une page de la veille garde les dates du serveur : heure d'un message, échéance d'une feuille", async () => {
  const at = "2026-12-08T09:30:00Z"
  vi.setSystemTime("2026-12-08T10:00:00Z")
  const rooms = (
    <StudyRooms
      classrooms={[{ publicId: "c1", name: "3e A", preview: { type: "post", author: "Bintou", excerpt: "Quand ?", at } }]}
      privateRooms={[]}
    />
  )
  expect(one(await hydrated(rooms, () => vi.setSystemTime("2026-12-09T10:00:00Z")), "time").textContent).toBe("09:30")

  vi.setSystemTime("2026-12-08T10:00:00Z")
  const paper = (
    <Paper
      kind="devoirs"
      number={1}
      material="Mathématiques"
      headerLeft="3ème"
      headerRight="Thalès"
      title="Thalès"
      exercises={[
        { publicId: "exo1", number: 1, statement: "Énoncé.", statementBlocks: null, figure: null, title: "Titre", questions: [] },
      ]}
      sheetId="sujet-1"
      mode="reading"
      student={{ results: { today: "2026-12-08", done: {}, due: { exo1: "2026-12-09" } }, fillPath: "/remplir" }}
    />
  )
  const page = await hydrated(paper, () => vi.setSystemTime("2026-12-09T10:00:00Z"))
  expect(one(page, ".ps-xcard-tag--due").textContent).toBe("À rendre demain")
})

it("le compteur d'une réponse rédigée s'écrit pareil sur un téléphone qui sépare autrement les milliers", async () => {
  const question = { starter: null } as Parameters<typeof Written>[0]["question"]
  const page = await hydrated(<Written question={question} name="q" number={1} />, () => {
    vi.spyOn(Number.prototype, "toLocaleString").mockReturnValue("2 000")
  })
  expect(one(page, "#q1-counter").textContent).toContain("2\u202f000")
})

it("une page gardée arrive avec son bandeau « Hors ligne » : le téléphone le reprend sans le cacher ni le réécrire", async () => {
  const text = "Hors ligne. Tu lis une page gardée sur ton téléphone. Gardée le 05/11 à 09:07"
  const meta = document.createElement("meta")
  meta.name = "lnclass-offline-served"
  meta.content = new Date(2026, 10, 5, 9, 7).toISOString()
  document.head.append(meta)
  const changes: MutationRecord[] = []
  let observer: MutationObserver | undefined
  const container = await hydrated(<OfflineBanner role={STUDENT} />, () => {
    const banner = one(document.body, "#offline_status")
    expect(banner.hidden).toBe(true)
    // Ce que fait le programme d'arrière-plan en servant la page.
    banner.removeAttribute("hidden")
    one(banner, "span").textContent = text
    observer = new MutationObserver((records) => changes.push(...records))
    observer.observe(banner, { attributes: true, childList: true, characterData: true, subtree: true })
  })
  changes.push(...(observer?.takeRecords() ?? []))
  observer?.disconnect()
  meta.remove()
  const banner = one(container, "#offline_status")
  expect([banner.hidden, banner.textContent]).toEqual([false, text])
  expect(changes).toEqual([])
})

const DRAFT_KEY = "lnclass:copy:copie1"
const question = (number: number, kind: CopyQuestion["kind"], more: Partial<CopyQuestion> = {}): CopyQuestion => ({
  number,
  kind,
  content: "Réponds.",
  answers: [],
  items: ["a", "b", "c"].map((content, index) => ({ index, content })),
  prompts: [],
  image: null,
  unit: null,
  starter: null,
  blanks: 1,
  expectedCount: null,
  counted: true,
  hasHint: false,
  hint: null,
  ...more,
})
const listsOf = (page: ParentNode, number: number) => [...page.querySelectorAll<HTMLSelectElement>(`#question-${number} select`)]
const touch = (number: number, ...values: string[]) => {
  for (const [rank, select] of listsOf(document.body, number).entries()) select.value = values[rank] ?? ""
}
const chosen = (page: ParentNode, number: number) => listsOf(page, number).map(({ value }) => value)
const copy = (
  <ExerciseSessionShow
    sessionPublicId="copie1"
    exercisePublicId="exo1"
    exerciseTitle="Méiose"
    statement="Étudie la méiose."
    statementBlocks={[]}
    figure={null}
    questions={[
      question(1, "ordering"),
      question(2, "matching", { prompts: ["A", "B"] }),
      question(3, "choice", { answers: ["juste", "faux"].map((content, index) => ({ index, content, blank: 0 })), expectedCount: 1 }),
      question(4, "written"),
    ]}
  />
)
const answerEarly = () => {
  touch(1, "2", "0", "1")
  touch(2, "1", "")
  one<HTMLInputElement>(document.body, "#q3-answer_1").checked = true
  one<HTMLTextAreaElement>(document.body, "#q4-response_text").value = "Deux"
}
const steps = (page: ParentNode) => [...page.querySelectorAll("#question-1 li[data-index]")].map((step) => step.getAttribute("data-index"))

it("les réponses touchées avant l'arrivée du JavaScript restent, comptent et sont gardées", async () => {
  const page = await hydrated(copy, answerEarly)
  expect([chosen(page, 1), steps(page)]).toEqual([
    ["2", "0", "1"],
    ["2", "0", "1"],
  ])
  expect(chosen(page, 2)).toEqual(["1", ""])
  expect([...page.querySelectorAll("#question-2 [data-pair]:not([hidden])")].map(({ textContent }) => textContent)).toEqual(["1", "1"])
  expect(one<HTMLInputElement>(page, "#q3-answer_1").checked).toBe(true)
  expect(one(page, "#q4-counter").textContent).toMatch(/^4 /)
  // L'ordre, la proposition cochée et le texte ; relier n'est pas fini.
  expect(one(page, "#copy-counter").textContent).toContain("3")
  expect(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null")).toEqual({
    "copy[answers][1][display_order][]": ["2", "0", "1"],
    "copy[answers][2][display_order][]": ["1", ""],
    "copy[answers][3][display_order][]": ["1"],
    "copy[answers][4][response_text]": ["Deux"],
  })
})

it("un brouillon déjà gardé l'emporte sur les réponses touchées avant l'arrivée du JavaScript", async () => {
  const draft = JSON.stringify({
    "copy[answers][1][display_order][]": ["1", "2", "0"],
    "copy[answers][2][display_order][]": ["", "2"],
    "copy[answers][3][display_order][]": ["0"],
    "copy[answers][4][response_text]": ["Brouillon"],
  })
  localStorage.setItem(DRAFT_KEY, draft)
  const page = await hydrated(copy, answerEarly)
  expect([chosen(page, 1), chosen(page, 2)]).toEqual([
    ["1", "2", "0"],
    ["", "2"],
  ])
  expect(one<HTMLInputElement>(page, "#q3-answer_0").checked).toBe(true)
  expect(one<HTMLTextAreaElement>(page, "#q4-response_text").value).toBe("Brouillon")
  expect(localStorage.getItem(DRAFT_KEY)).toBe(draft)
})

it("un ordre impossible, la même étape deux fois, laisse l'ordre affiché, dans les listes aussi", async () => {
  const page = await hydrated(copy, () => touch(1, "2", "1", "2"))
  expect([chosen(page, 1), steps(page)]).toEqual([
    ["0", "1", "2"],
    ["0", "1", "2"],
  ])
})
