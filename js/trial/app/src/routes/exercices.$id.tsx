import type { ExercisePack } from "@lnclass/trial-contract"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { plural, STORAGE_TEXTS } from "../components/banners.tsx"
import { Button } from "../components/button.tsx"
import { Dialog } from "../components/dialog.tsx"
import { Icon } from "../components/icon.tsx"
import { Column, Failure, InnerHeader, Skeleton } from "../components/screen.tsx"
import { Count, QuestionList, Sheet } from "../components/sheet.tsx"
import { type Answers, countAnswered, isCounted } from "../lib/answers.ts"
import type { StorageFailure } from "../lib/db.ts"
import { useObservable } from "../lib/observable.ts"
import { useRuntime } from "../store/context.tsx"
import { type ExerciseState, type OpenExercise, openExercise, storageReason } from "../store/exercise.ts"

export const Route = createFileRoute("/exercices/$id")({ component: ExerciseScreen })

function ExerciseScreen() {
  const { id } = Route.useParams()
  // La clé : passer d'un exercice à l'autre repart d'une feuille neuve.
  return <OpenedExercise key={id} id={id} />
}

const LOADING: ExerciseState = { status: "loading" }

function OpenedExercise({ id }: { id: string }) {
  const runtime = useRuntime()
  const [exercise] = useState(() => openExercise(runtime, id))
  const state = useObservable(exercise.state, LOADING)
  const load = () => exercise.load().catch((error: unknown) => console.error("exercice illisible", error))
  // biome-ignore lint/correctness/useExhaustiveDependencies: une seule lecture par exercice ouvert
  useEffect(() => void load(), [exercise])

  if (state.status === "ready") return <Copy exercise={exercise} {...state} />
  return (
    <Column>
      {state.status === "loading" ? (
        <Skeleton />
      ) : (
        <>
          <InnerHeader title="Exercice" back={{ to: "/" }} />
          <Failure reason={state.reason} onRetry={load} />
        </>
      )}
    </Column>
  )
}

const missingOf = (pack: ExercisePack, answers: Answers) => {
  const counted = pack.questions.filter(isCounted)
  return { total: counted.length, answered: countAnswered(counted, answers) }
}

type CopyProps = { exercise: OpenExercise } & Extract<ExerciseState, { status: "ready" }>

function Copy({ exercise, pack, draft, restarted, unsaved }: CopyProps) {
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<StorageFailure | null>(null)
  const { total, answered } = missingOf(pack, draft.answers)

  async function handIn() {
    setAsking(false)
    setBusy(true)
    setProblem(null)
    try {
      const copy = await exercise.handIn()
      await navigate({ to: "/copies/$id", params: { id: copy.client_copy_id }, replace: true })
    } catch (error) {
      console.error("copie non gardée", error)
      setProblem(storageReason(error))
      setBusy(false)
    }
  }

  return (
    <main className="exam-sheet min-h-dvh max-sm:mx-0!">
      <Link
        to="/"
        className="inline-flex min-h-tap items-center gap-2 px-4 text-base font-medium text-ink sm:mx-auto sm:flex sm:max-w-180 sm:px-0"
      >
        <Icon name="arrowLeft" />
        Quitter l'exercice
      </Link>
      <Sheet kind="Interrogation" title={pack.title}>
        <Count pack={pack} />
        <p id="copy-counter" aria-live="polite" className="sticky top-0 z-10 mt-4 bg-paper py-3 text-sm font-medium text-ink tabular-nums">
          {answered}/{total} répondues
        </p>
        {restarted && (
          <p id="copy-restarted" role="status" className="mb-6 rounded-card border bg-warning-soft px-4 py-3 text-sm font-medium">
            Cet exercice a été modifié. Tu recommences sur la nouvelle version.
          </p>
        )}
        <QuestionList pack={pack} answers={draft.answers} onAnswer={exercise.answer} />
        <div className="sticky bottom-0 z-10 mt-6 bg-paper pt-4 pb-safe-action">
          {problem && (
            <p id="copy-not-saved" role="alert" className="mb-3 rounded-card border-2 border-ink px-4 py-3 text-sm font-medium">
              Copie non gardée, elle n'est pas rendue. {STORAGE_TEXTS[problem]}
            </p>
          )}
          {!problem && unsaved && (
            <p id="draft-not-saved" role="status" className="mb-3 text-sm font-medium">
              Ton téléphone ne garde pas tes réponses : rends ta copie avant de fermer l'app.
            </p>
          )}
          <Button size="lg" full disabled={busy} onClick={() => (answered < total ? setAsking(true) : void handIn())}>
            {busy ? "Un instant…" : "Vérifier ma copie"}
          </Button>
          <p className="mt-2 text-center text-sm text-mute">Avec ou sans réseau, ta copie est gardée.</p>
        </div>
      </Sheet>
      {asking && (
        <Dialog
          title={plural(total - answered, "1 question sans réponse", "%{count} questions sans réponse")}
          onClose={() => setAsking(false)}
        >
          <p className="text-base text-ink">{plural(total - answered, "Elle comptera fausse.", "Elles compteront fausses.")}</p>
          <div className="space-y-2">
            <Button full onClick={() => setAsking(false)}>
              Continuer ma copie
            </Button>
            <Button variant="ghost" full onClick={() => void handIn()}>
              Vérifier quand même
            </Button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
