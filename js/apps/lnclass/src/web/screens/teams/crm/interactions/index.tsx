import { type ReactNode, useState } from "react"
import type { InteractionsModel } from "#contracts/teams/crm/interactions.ts"
import interactionTexts from "#i18n/generated/teams/crm/interactions.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { useModel } from "#web/components/lazy.tsx"
import { EmptyState, ErrorState } from "#web/components/states.tsx"
import { useReloadOnRefresh } from "../follow-ups/school.tsx"
import { InteractionItem } from "./interaction.tsx"

const t = scope(interactionTexts, "teams.crm.interactions.index")

/** « Journal des échanges » : la première page, puis les plus anciennes à la demande. */
export function Journal({ reload, ...model }: InteractionsModel & { reload: () => void }) {
  useReloadOnRefresh(reload)
  return (
    <Card title={t(".title")} heading="h3">
      <div className="mb-4">
        <Button href={`/teams/schools/${model.schoolPublicId}/interactions/new`} icon="pencil-square" modal>
          {t(".new")}
        </Button>
      </div>
      {model.interactions.length === 0 ? (
        <EmptyState title={t(".empty.title")} description={t(".empty.description")} icon="chat-bubble-left-right" />
      ) : (
        <Page {...model} />
      )}
    </Card>
  )
}

const Page = ({ schoolPublicId, page, hasOlder, interactions }: InteractionsModel) => (
  <>
    <ol className="divide-y divide-line">
      {interactions.map((interaction, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: un échange n'a pas d'identifiant montré ; la page se relit d'un bloc
        <InteractionItem key={index} interaction={interaction} />
      ))}
    </ol>
    {/* Un nouvel échange décale toutes les pages : les plus anciennes se referment. */}
    {hasOlder && <Older key={JSON.stringify(interactions)} schoolPublicId={schoolPublicId} page={page + 1} />}
  </>
)

function Older({ schoolPublicId, page }: { schoolPublicId: string; page: number }) {
  const path = `/teams/schools/${schoolPublicId}/interactions?page=${page}`
  const [opened, setOpened] = useState(false)
  const link = (
    <a
      href={path}
      className="inline-flex min-h-12 items-center text-sm font-medium text-brand-strong hover:underline"
      aria-busy={opened || undefined}
      onClick={(event) => {
        event.preventDefault()
        setOpened(true)
      }}
    >
      {t(".older")}
    </a>
  )
  return <div id={`school_crm_journal_page_${page}`}>{opened ? <OlderPage path={path}>{link}</OlderPage> : link}</div>
}

function OlderPage({ path, children }: { path: string; children: ReactNode }) {
  const { data, status, reload } = useModel<InteractionsModel>(path)
  if (data) return <Page {...data} />
  return status === null ? children : <ErrorState onRetry={reload} />
}
