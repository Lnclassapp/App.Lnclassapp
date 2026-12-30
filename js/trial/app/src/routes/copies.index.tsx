import type { KeptCopy } from "@lnclass/trial-queue"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { CopyStatus, refusalText } from "../components/copy-status.tsx"
import { Icon } from "../components/icon.tsx"
import { Column, Group, InnerHeader, Row } from "../components/screen.tsx"
import { useObservable } from "../lib/observable.ts"
import { useRuntime } from "../store/context.tsx"

export const Route = createFileRoute("/copies/")({ component: CopiesScreen })

const when = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
const NONE: KeptCopy[] = []

function CopiesScreen() {
  const runtime = useRuntime()
  const copies = useObservable(runtime.copies, NONE)
  const [titles, setTitles] = useState(new Map<string, string>())

  useEffect(() => {
    const readTitles = async () => {
      const home = await runtime.source("home", "").read()
      setTitles(new Map(home?.lessons.map((lesson) => [lesson.exercise_public_id, lesson.title])))
    }
    readTitles().catch((error: unknown) => console.warn("titres des copies illisibles", error))
  }, [runtime])

  return (
    <Column>
      <InnerHeader title="Mes copies" back={{ to: "/" }} />
      {copies.length === 0 && (
        <p className="rounded-card bg-white p-6 text-center text-base text-ink">Tu n'as pas encore rendu de copie.</p>
      )}
      {groupsOf(copies).map(({ title, copies: list }) => (
        <Group key={title} title={title}>
          {list.map((copy) => (
            <Row
              key={copy.client_copy_id}
              to={{ to: "/copies/$id", params: { id: copy.client_copy_id } }}
              icon={<Icon name="pencil" className="size-5" />}
              title={titles.get(copy.exercise_public_id) ?? "Exercice"}
              detail={copy.status === "rejected" ? refusalText(copy) : when.format(new Date(copy.submitted_at))}
              trailing={
                <>
                  {copy.status !== "rejected" && (
                    <span className="block text-lg font-medium text-ink tabular-nums">
                      {copy.server_percent ?? copy.provisional_percent} %
                    </span>
                  )}
                  <CopyStatus status={copy.status} />
                </>
              }
            />
          ))}
        </Group>
      ))}
      <p className="text-center">
        <Link to="/mesures" className="inline-flex min-h-tap items-center gap-2 text-sm text-mute underline underline-offset-4">
          <Icon name="chart" />
          Mesures de l'essai
        </Link>
      </p>
    </Column>
  )
}

/** Ce qui attend d'abord ; un groupe vide ne s'affiche pas. */
function groupsOf(copies: readonly KeptCopy[]) {
  const pick = (title: string, status: KeptCopy["status"]) => ({ title, copies: copies.filter((copy) => copy.status === status) })
  return [pick("À envoyer", "pending"), pick("Refusées", "rejected"), pick("Envoyées", "synced")].filter((group) => group.copies.length > 0)
}
