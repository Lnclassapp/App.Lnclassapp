// La copie faite hors ligne : corrigée sur le téléphone, rangée en file. La note affichée est provisoire et ne part jamais au serveur.
import { gradeCopy, type Outcome } from "@lnclass/grader"
import { type FormEvent, useEffect, useRef, useState } from "react"
import type { OfflinePackModel, OfflinePackQuestion } from "#contracts/assessment/offline-packs.ts"
import { answersIn, draftOf, fieldsOf } from "../assessment/copy-sheet.ts"
import { earnsGrade } from "./grade.ts"
import { currentKey, getPack, listCopies, putCopy } from "./store.ts"
import { QUEUE_EVENT } from "./sync.ts"
import { send } from "./use-sync.ts"

const STREAK = 3
const PAUSE_WINDOW_MS = 30 * 60 * 1000

/** Trois copies d'affilée (moins de 30 minutes d'écart), puis 30 minutes de pause : l'heure de reprise, en ms, ou null. */
export function resumeAt(completions: readonly number[], now: number): number | null {
  const last = [...completions].sort((one, other) => one - other).slice(-STREAK)
  const latest = last.at(-1)
  if (latest === undefined || last.length !== STREAK) return null
  if (!last.every((time, index) => index === 0 || time - (last[index - 1] ?? 0) < PAUSE_WINDOW_MS)) return null
  const resume = latest + PAUSE_WINDOW_MS
  return now < resume ? resume : null
}

/** Le texte de la bonne réponse d'une question notée, tiré du paquet. */
export function solutionText({ kind, unit, answers }: OfflinePackQuestion): string {
  const last = Math.max(0, ...answers.map(({ blank }) => blank ?? 0))
  const cases = Array.from({ length: last + 1 }, (_, blank) => answers.filter((answer) => (answer.blank ?? 0) === blank))
  const inOrder = [...answers].sort((one, other) => one.position - other.position)
  switch (kind) {
    case "choice":
      return answers
        .filter(({ correct }) => correct)
        .map(({ content }) => content)
        .join(" ; ")
    case "select":
      return cases.map((options) => options.find(({ correct }) => correct)?.content ?? "").join(" ; ")
    case "fill_blank":
      return cases.map((accepted) => accepted.map(({ content }) => content).join(" / ")).join(" ; ")
    case "numeric":
      return cases.map(([first]) => [first?.content, unit].filter(Boolean).join(" ")).join(" ; ")
    case "ordering":
      return inOrder.map(({ content }) => content).join(" → ")
    case "matching":
      return inOrder.map(({ content, match_content }) => `${content} → ${match_content}`).join(" ; ")
    default:
      return ""
  }
}

export type ResultRow = {
  readonly verdict: Outcome["results"][number]["verdict"]
  readonly content: string
  /** Vide pour une question non notée. */
  readonly solution: string
  readonly explanation: string
}
export type OfflineResultModel = {
  readonly copyId: string
  readonly percent: number
  readonly earned: boolean
  readonly rows: readonly ResultRow[]
}

/** Une ligne du résultat par question du paquet. */
export const resultRows = ({ questions }: Pick<OfflinePackModel, "questions">, { results }: Pick<Outcome, "results">): ResultRow[] =>
  questions.map((question, index) => {
    const verdict = results[index]?.verdict
    if (!verdict) throw new Error("question sans verdict")
    const solution = verdict === "unscored" ? "" : solutionText(question)
    return { verdict, content: question.content, solution, explanation: question.explanation ?? "" }
  })

/** Les réponses de la feuille, par numéro de question ; une question sans rien de coché n'en a pas. */
export const answersOf = (form: HTMLFormElement) =>
  answersIn(Object.fromEntries(Object.entries(draftOf(form)).filter(([, values]) => values.length > 0)))

/** Une question est répondue quand sa saisie est complète. */
function isFilled(question: Element): boolean {
  const expected = question.querySelector<HTMLElement>("[data-expected-count]")
  if (expected) return question.querySelectorAll("input[type=checkbox]:checked").length === Number(expected.dataset.expectedCount)
  const fields = fieldsOf(question)
  if (fields.some(({ type }) => type === "radio")) return question.querySelector("input[type=radio]:checked") !== null
  return fields.length > 0 && fields.every(({ value }) => value.trim() !== "")
}

/** Corrige avec le paquet gardé et range la copie dans la file. */
async function keepCopy(
  exercisePublicId: string,
  startedAt: string,
  form: HTMLFormElement,
): Promise<{ copyId: string; pack: OfflinePackModel; outcome: Outcome; earned: boolean }> {
  const key = currentKey()
  const pack = key && (await getPack(key, exercisePublicId))
  if (!pack) throw new Error("paquet de corrigé absent")
  // Un paquet reçu de Rails porte les identifiants des questions, la feuille leurs numéros : on corrige par numéro.
  const questions = pack.questions.map((question, index) => ({ ...question, id: index + 1 }))
  const outcome = gradeCopy(questions, answersOf(form))
  const earned = earnsGrade(pack, outcome)
  const copyId = crypto.randomUUID()
  await putCopy(key, {
    client_copy_id: copyId,
    exercise_public_id: exercisePublicId,
    pack_token: pack.token,
    started_at: startedAt,
    submitted_at: new Date().toISOString(),
    answers: outcome.answers,
    provisional_percent: outcome.percent,
    earns_grade: earned,
  })
  return { copyId, pack, outcome, earned }
}

/** L'heure de reprise si trois copies viennent d'être rendues hors ligne ; le serveur la rejoue à l'envoi. */
async function pauseOf(exercisePublicId: string): Promise<number | null> {
  const key = currentKey()
  if (!key) return null
  const copies = await listCopies(key)
  const times = copies
    .filter((copy) => copy.exercise_public_id === exercisePublicId && copy.status !== "rejected")
    .map((copy) => Date.parse(copy.submitted_at))
  return resumeAt(times.filter(Number.isFinite), Date.now())
}

/** La note du serveur dès que la copie est envoyée ; null tant qu'elle attend. L'accueil la dira aussi, puis la retirera du téléphone. */
export function useServerPercent(copyId: string): number | null {
  const [percent, setPercent] = useState<number | null>(null)
  useEffect(() => {
    const read = async () => {
      const key = currentKey()
      const copy = key && (await listCopies(key, { status: "synced" })).find((one) => one.client_copy_id === copyId)
      if (copy) setPercent(copy.server_percent ?? null)
    }
    const refresh = () => void read().catch((error: unknown) => console.error("copie hors ligne : envoi non vérifié", error))
    window.addEventListener(QUEUE_EVENT, refresh)
    refresh()
    return () => window.removeEventListener(QUEUE_EVENT, refresh)
  }, [copyId])
  return percent
}

export function useOfflineCopy(exercisePublicId: string) {
  const form = useRef<HTMLFormElement>(null)
  const notSavedAlert = useRef<HTMLParagraphElement>(null)
  const startedAt = useRef("")
  const isStoring = useRef(false)
  const [answered, setAnswered] = useState(0)
  const [sending, setSending] = useState(false)
  const [notSaved, setNotSaved] = useState(false)
  const [resultFailed, setResultFailed] = useState(false)
  const [result, setResult] = useState<OfflineResultModel | null>(null)
  const [resume, setResume] = useState<number | null>(null)

  const count = () => {
    if (form.current) setAnswered([...form.current.querySelectorAll("[data-counted]")].filter(isFilled).length)
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: une seule fois, à l'ouverture de la feuille
  useEffect(() => {
    startedAt.current = new Date().toISOString()
    count()
    // Une base illisible ne bloque pas la copie.
    pauseOf(exercisePublicId).then(setResume, (error: unknown) => console.warn("copie hors ligne : pause locale non vérifiée", error))
  }, [exercisePublicId])
  useEffect(() => {
    if (notSaved) notSavedAlert.current?.scrollIntoView({ block: "center" })
  }, [notSaved])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isStoring.current) return
    const sheet = event.currentTarget
    isStoring.current = true
    setSending(true)
    try {
      const { copyId, pack, outcome, earned } = await keepCopy(exercisePublicId, startedAt.current, sheet)
      // Le réseau a pu revenir pendant la copie : elle part tout de suite, sans attendre la page suivante.
      if (navigator.onLine !== false) void send()
      try {
        setResult({ copyId, percent: outcome.percent, earned, rows: resultRows(pack, outcome) })
      } catch (error) {
        // La copie est gardée : seule la note ne s'affiche pas.
        console.error("copie hors ligne : note non affichée", error)
        setResultFailed(true)
      }
    } catch (error) {
      // Stockage plein, base absente : l'élève le sait et ses réponses restent dans la feuille.
      console.error("copie hors ligne non gardée", error)
      isStoring.current = false
      setSending(false)
      setNotSaved(true)
    }
  }
  return { form, notSavedAlert, answered, sending, notSaved, resultFailed, result, resume, count, submit }
}
