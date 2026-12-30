import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { redirectOf } from "#web/lib/api.ts"
import { closeDialog, openDialog } from "#web/lib/dialog.ts"
import { readStored, store } from "#web/lib/storage.ts"
import { dismissToast, toast } from "#web/lib/toasts.ts"
import { useAction } from "#web/lib/use-action.ts"
import { answersIn, type Draft, draftOf, emptyQuestions, fieldsOf, parseDraft } from "./copy-sheet.ts"

const t = scope(messages, "assessment.exercise_sessions.show")
export const CONFIRM_DIALOG = "copy-confirm"

/** La copie de l'élève : brouillon dans le navigateur, compteur des questions répondues, confirmation des questions vides, envoi. */
export function useCopy({ sessionPublicId, total }: { sessionPublicId: string; total: number }) {
  const key = `lnclass:copy:${sessionPublicId}`
  const form = useRef<HTMLFormElement>(null)
  const alert = useRef<HTMLDivElement>(null)
  const confirmed = useRef(false)
  const unsent = useRef<string[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [answered, setAnswered] = useState(0)
  const [missing, setMissing] = useState(0)

  const count = () => {
    if (form.current) setAnswered(total - emptyQuestions(form.current).length)
  }
  /** Garde les réponses de la feuille dans le navigateur. */
  const keep = (answers: Draft) => store("local", key, JSON.stringify(answers))
  // Avant tout signal des listes : un brouillon déjà gardé l'emporte sur les réponses touchées avant l'arrivée du JavaScript.
  // biome-ignore lint/correctness/useExhaustiveDependencies: une fois par copie
  useLayoutEffect(() => {
    const kept = parseDraft(readStored("local", key))
    setDraft(kept)
    const answers = form.current && draftOf(form.current)
    if (!kept && answers && Object.values(answers).some((values) => values.some((value) => value !== ""))) keep(answers)
  }, [key])
  // biome-ignore lint/correctness/useExhaustiveDependencies: recompte une fois les réponses du brouillon remises dans les champs
  useEffect(count, [draft])

  /** Le serveur a répondu : « Copie non envoyée » n'est plus vrai. */
  const answeredByServer = () => {
    for (const id of unsent.current.splice(0)) dismissToast(id)
  }
  const notSent = () => {
    unsent.current.push(toast(t(".offline"), { type: "error" }))
  }
  const { run, errors, pending, accepted } = useAction({
    onSuccess: (body) => {
      // Notre serveur mène toujours au résultat. Un autre 200 (page de connexion de Rails, portail Wi-Fi) n'a pas reçu la copie.
      if (redirectOf(body) === null) {
        confirmed.current = false
        notSent()
        return false
      }
      store("local", key, null)
      answeredByServer()
      return true
    },
    onFailure: ({ status }) => {
      confirmed.current = false
      if (status !== 0) {
        answeredByServer()
        return closeDialog(CONFIRM_DIALOG)
      }
      notSent()
    },
  })
  useEffect(() => {
    // S'il reste une question vide, la fermeture de la confirmation y ramène déjà l'élève (closed).
    if (Object.keys(errors).length > 0 && form.current && emptyQuestions(form.current).length === 0) alert.current?.focus()
  }, [errors])

  const save = () => {
    count()
    if (form.current) keep(draftOf(form.current))
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const sheet = event.currentTarget
    // Une saisie illisible d'abord : checkValidity() envoie « invalid » au champ, qui écrit son message ; l'élève y est ramené.
    const invalid = fieldsOf(sheet).find((field) => !field.validity.valid)
    if (invalid) {
      confirmed.current = false
      invalid.checkValidity()
      invalid.scrollIntoView({ block: "center" })
      invalid.focus({ preventScroll: true })
      return
    }
    const empty = emptyQuestions(sheet).length
    if (empty > 0 && !confirmed.current) {
      flushSync(() => setMissing(empty))
      openDialog(CONFIRM_DIALOG)
      return
    }
    void run(`/sessions/${sessionPublicId}/copy`, { body: { answers: answersIn(draftOf(sheet)) } })
  }

  /** « Continuer ma copie » ou Échap, ou copie refusée : le focus va à la première question vide. */
  const closed = () => {
    if (!confirmed.current && form.current)
      emptyQuestions(form.current)[0]?.querySelector<HTMLElement>("input:not([type=hidden]), select, button")?.focus()
    confirmed.current = false
  }

  return {
    form,
    alert,
    draft,
    answered,
    missing,
    errors,
    isSending: pending || accepted,
    save,
    submit,
    confirm: () => {
      confirmed.current = true
    },
    closed,
  }
}
