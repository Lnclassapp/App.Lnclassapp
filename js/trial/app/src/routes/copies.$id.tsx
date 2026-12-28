import { gradeCopy } from "@lnclass/grader"
import type { ExercisePack } from "@lnclass/trial-contract"
import type { KeptCopy } from "@lnclass/trial-queue"
import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { CopyStatus, refusalText } from "../components/copy-status.tsx"
import { Review } from "../components/review.tsx"
import { Column, Failure, InnerHeader, Skeleton } from "../components/screen.tsx"
import { useObservable } from "../lib/observable.ts"
import { useRuntime } from "../store/context.tsx"

export const Route = createFileRoute("/copies/$id")({ component: ResultScreen })

const NONE: KeptCopy[] = []

function ResultScreen() {
  const { id } = Route.useParams()
  const runtime = useRuntime()
  const copy = useObservable(runtime.copies, NONE).find((one) => one.client_copy_id === id)
  const [read, setRead] = useState(false)

  useEffect(() => {
    const refresh = () => runtime.refreshCopies()
    refresh()
      .catch((error: unknown) => console.warn("copies illisibles", error))
      .finally(() => setRead(true))
  }, [runtime])

  return (
    <Column>
      <InnerHeader title="Ta note" back={{ to: "/copies" }} />
      {copy ? <Result copy={copy} /> : read ? <Failure reason="missing" onRetry={() => void runtime.refreshCopies()} /> : <Skeleton />}
    </Column>
  )
}

function Result({ copy }: { copy: KeptCopy }) {
  const pack = usePackOf(copy)
  return (
    <>
      <section aria-label="Note" className="rounded-card bg-white p-6 text-center">
        <Grade copy={copy} />
      </section>
      {pack && <Review pack={pack} results={gradeCopy(pack.questions, copy.answers).results} />}
    </>
  )
}

function Grade({ copy }: { copy: KeptCopy }) {
  if (copy.status === "rejected")
    return (
      <>
        <CopyStatus status="rejected" />
        <p className="mt-2 text-base text-ink">{refusalText(copy)}</p>
      </>
    )
  const confirmed = copy.server_percent !== null
  return (
    <>
      <p id="copy-percent" className="font-display text-5xl font-medium text-ink tabular-nums">
        {copy.server_percent ?? copy.provisional_percent} %
      </p>
      <p className="mt-2">
        {confirmed ? (
          <CopyStatus status="synced" />
        ) : (
          <span id="copy-provisional" className="rounded-full bg-warning-soft px-3 py-1 text-sm font-medium text-ink">
            Provisoire
          </span>
        )}
      </p>
      <p id="copy-handed-in" className="mt-3 text-base text-ink">
        {confirmed ? "Copie rendue. Ta note est confirmée." : "Copie rendue. Ta note sera confirmée à l'envoi, dès que tu auras du réseau."}
      </p>
    </>
  )
}

/** Le corrigé se lit dans le paquet de cette copie, pas dans un plus récent : l'ordre des propositions peut avoir changé. */
function usePackOf(copy: KeptCopy): ExercisePack | null {
  const runtime = useRuntime()
  const [pack, setPack] = useState<ExercisePack | null>(null)
  const { exercise_public_id: exercise, pack_token: token } = copy
  useEffect(() => {
    const read = async () => {
      const stored = await runtime.source("pack", exercise).read()
      if (stored?.pack_token === token) setPack(stored)
    }
    read().catch((error: unknown) => console.warn("corrigé illisible", error))
  }, [runtime, exercise, token])
  return pack
}
