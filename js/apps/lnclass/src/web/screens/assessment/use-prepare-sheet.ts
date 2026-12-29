import { createElement, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { SheetCheckRefusal } from "#contracts/assessment/sheet-checks.ts"
import type { FillExercise, FillQuestion } from "#contracts/catalog/sheets.ts"
import type { ExerciseDraft, SheetDraft } from "#web/screens/catalog/courses/sheets/draft.ts"
import { SheetCheckError } from "./sheet-checks/error.tsx"

type Options = {
  /** À qui est le brouillon : celui d'un élève ne se recharge pas dans le compte d'un autre sur le même appareil. */
  owner: string
  /** L'exercice que la correction demande de remettre à blanc ; il est de la feuille. */
  redo: string | null
  exercises: readonly FillExercise[]
}

/** Ce que le navigateur garde. `c` : les propositions cochées ; `t` : les textes par question ; `redone` : la copie remise à blanc. */
type Kept = { c?: string[]; t?: Record<string, string>; redone?: string }
type Answers = { picks: ReadonlySet<string>; texts: Readonly<Record<string, string>> }
type State = Answers & {
  checked: boolean
  /** La copie que le serveur montrait à la dernière restauration. */
  copy: string | null
}
type Display = { hintOpen: boolean; error: ReactNode }

const BLANK: Answers = { picks: new Set(), texts: {} }
const CLOSED: Display = { hintOpen: false, error: null }
const SCROLL_EVENTS = ["wheel", "touchstart", "keydown", "pointerdown"] as const
const ALIGNING = 2000

const copyOf = ({ copy }: FillExercise): string | null => copy?.sessionPublicId ?? null
const pickKey = ({ number }: FillQuestion, index: number): string => `${number}#${index}`

/** `prepare-sheet` : le brouillon de chaque exercice, l'indice, refaire et recommencer, sans requête. */
export function usePrepareSheet({ owner, redo, exercises }: Options): SheetDraft {
  const ref = useRef<HTMLDivElement>(null)
  const [states, setStates] = useState<Readonly<Record<string, State>>>({})
  const [displays, setDisplays] = useState<Readonly<Record<string, Display>>>({})
  const refusals = useRef(0)
  const redoing = useRef(redo)

  const keyOf = ({ publicId }: FillExercise): string => `lnclass-prepare-${owner}-${publicId}`
  const stateOf = (exercise: FillExercise): State => states[exercise.publicId] ?? served(exercise)
  const displayOf = ({ publicId }: FillExercise): Display => displays[publicId] ?? CLOSED
  const show = ({ publicId }: FillExercise, display: Partial<Display>) =>
    setDisplays((all) => ({ ...all, [publicId]: { ...(all[publicId] ?? CLOSED), ...display } }))

  /** À blanc ; le brouillon retient la copie remise à blanc : au rechargement, l'exercice revient à blanc. */
  const blanked = (exercise: FillExercise): State => {
    const copy = copyOf(exercise)
    write(keyOf(exercise), copy === null ? {} : { redone: copy })
    return { ...BLANK, checked: false, copy }
  }
  const blank = (all: readonly FillExercise[]) => {
    setStates((before) => ({ ...before, ...byId(all, blanked) }))
    for (const exercise of all) show(exercise, { hintOpen: false })
  }
  const answer = (exercise: FillExercise, answers: Partial<Answers>) => {
    const state = { ...stateOf(exercise), ...answers }
    if (state.checked) return
    const texts = Object.fromEntries(Object.entries(state.texts).filter(([, text]) => text !== ""))
    write(keyOf(exercise), { ...read(keyOf(exercise)), c: [...state.picks], t: texts })
    setStates((all) => ({ ...all, [exercise.publicId]: state }))
  }

  // Avant l'affichage, pour que l'élève ne voie pas la feuille se vider puis se remplir. Une page relue rend son état aux seuls
  // exercices dont la copie a changé ; les autres gardent ce que l'élève vient d'écrire.
  const copies = exercises.map((exercise) => `${exercise.publicId}:${copyOf(exercise)}`).join()
  // biome-ignore lint/correctness/useExhaustiveDependencies: seule une copie nouvelle rejoue la restauration
  useLayoutEffect(() => {
    const asked = exercises.find(({ publicId }) => publicId === redoing.current)
    redoing.current = null
    const changed = exercises.filter((exercise) => states[exercise.publicId]?.copy !== copyOf(exercise))
    setStates((all) => ({ ...all, ...byId(changed, (exercise) => restored(exercise, keyOf(exercise))) }))
    if (asked) blank([asked])
    if (redo !== null) forgetRedo()
  }, [copies])
  useEffect(() => alignAnchor(ref.current), [])

  const of = (exercise: FillExercise): ExerciseDraft => {
    const state = stateOf(exercise)
    return {
      ...displayOf(exercise),
      checked: state.checked,
      isPicked: (question, index) => state.picks.has(pickKey(question, index)),
      textOf: ({ number }) => state.texts[number] ?? "",
      pick(question, index) {
        const picks = new Set(state.picks)
        const key = pickKey(question, index)
        if (question.expected === null) {
          for (const { index: other } of question.choices) picks.delete(pickKey(question, other))
          picks.add(key)
        } else if (!picks.delete(key)) picks.add(key)
        answer(exercise, { picks })
      },
      type: ({ number }, text) => answer(exercise, { texts: { ...state.texts, [number]: text } }),
      toggleHint: () => show(exercise, { hintOpen: !displayOf(exercise).hintOpen }),
      redo: () => blank([exercise]),
      refused({ status, data }) {
        const refusal = isRefusal(data) ? data : status === 0 ? { code: "failed" as const } : null
        // Une clé neuve : le même refus deux fois de suite est annoncé deux fois.
        refusals.current += 1
        const props = refusal && { ...refusal, exercisePublicId: exercise.publicId, key: refusals.current }
        show(exercise, { error: props && createElement(SheetCheckError, props) })
      },
    }
  }
  return { ref, of, resetAll: () => blank(exercises) }
}

const byId = (exercises: readonly FillExercise[], state: (exercise: FillExercise) => State): Record<string, State> =>
  Object.fromEntries(exercises.map((exercise) => [exercise.publicId, state(exercise)]))

/** Ce que le serveur montre : la copie corrigée, ou un exercice vide. */
const served = (exercise: FillExercise): State => ({
  checked: exercise.copy !== null,
  copy: copyOf(exercise),
  picks: new Set(
    exercise.questions.flatMap((question) => question.choices.filter(({ picked }) => picked).map(({ index }) => pickKey(question, index))),
  ),
  texts: Object.fromEntries(exercise.questions.map(({ number, response }) => [number, response ?? ""])),
})

function restored(exercise: FillExercise, key: string): State {
  const kept = read(key)
  const copy = copyOf(exercise)
  const answers = { picks: new Set(kept.c), texts: kept.t ?? {} }
  if (copy === null || kept.redone === copy) return { ...answers, checked: false, copy }
  // Une copie plus récente que le brouillon : celui-ci est périmé.
  if (Object.keys(kept).length > 0) write(key, {})
  return served(exercise)
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === "string"
const isRefusal = (data: unknown): data is SheetCheckRefusal => isRecord(data) && isText(data.code) && Array.isArray(data.lines)

/** Le stockage refusé ou un brouillon abîmé valent « rien de gardé ». */
function read(key: string): Kept {
  let kept: unknown
  try {
    kept = JSON.parse(localStorage.getItem(key) ?? "{}")
  } catch {
    return {} // l'élève repart de ce que le serveur montre
  }
  if (!isRecord(kept)) return {}
  const { c, t, redone } = kept
  return {
    ...(Array.isArray(c) && { c: c.filter(isText) }),
    ...(isRecord(t) && { t: Object.fromEntries(Object.entries(t).filter((entry): entry is [string, string] => isText(entry[1]))) }),
    ...(isText(redone) && { redone }),
  }
}

function write(key: string, kept: Kept): void {
  try {
    if (Object.keys(kept).length === 0) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(kept))
  } catch {
    // Stockage plein ou refusé : l'élève garde ses réponses à l'écran, sans brouillon.
  }
}

/** `redo` quitte l'adresse (l'ancre reste) : un rechargement ne vide pas l'exercice une seconde fois. */
function forgetRedo(): void {
  const url = new URL(window.location.href)
  if (!url.searchParams.has("redo")) return
  url.searchParams.delete("redo")
  // Le routeur écoute history.replaceState : l'appel direct évite une visite de plus.
  History.prototype.replaceState.call(window.history, window.history.state, "", url.href)
}

/**
 * Le navigateur saute à l'ancre d'un exercice avant que les formules et les figures ne fixent la hauteur de ce qui précède : pendant
 * deux secondes, chaque changement de hauteur de la feuille ramène l'exercice en haut, sauf si l'élève a fait défiler.
 */
function alignAnchor(sheet: HTMLElement | null): (() => void) | undefined {
  let id: string
  try {
    id = decodeURIComponent(window.location.hash.slice(1))
  } catch {
    return undefined // ancre malformée
  }
  const target = id ? document.getElementById(id) : null
  if (!target || !sheet?.contains(target) || !("ResizeObserver" in window)) return undefined

  const observer = new ResizeObserver(() => target.scrollIntoView({ block: "start" }))
  const stop = () => {
    observer.disconnect()
    clearTimeout(timer)
    for (const name of SCROLL_EVENTS) window.removeEventListener(name, stop)
  }
  const timer = setTimeout(stop, ALIGNING)
  for (const name of SCROLL_EVENTS) window.addEventListener(name, stop, { passive: true })
  observer.observe(sheet)
  return stop
}
