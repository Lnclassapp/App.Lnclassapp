import type { PushHistoryModel } from "#contracts/teams/push-settings.ts"
import texts from "#i18n/generated/teams/push_settings.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { PushHistoryEntry } from "./history-entry.tsx"

const t = scope(texts, "teams.push_settings.history")
const SHOWN = 20
const entries = (history: readonly PushHistoryModel[]) =>
  history.map((entry) => <PushHistoryEntry key={`${entry.at}-${entry.motive}-${entry.kind}`} entry={entry} />)

/** `teams/push_settings/_history` : les 14 derniers jours, vingt lignes puis « Voir plus ». */
export function PushHistory({ history }: { history: readonly PushHistoryModel[] }) {
  const more = history.slice(SHOWN)
  return (
    <Card title={t(".title")} subtitle={t(".subtitle")} icon="clock" id="push_history">
      {history.length === 0 && <EmptyState title={t(".empty.title")} icon="clock" />}
      <ol id="push_history_list" className="divide-y divide-line text-sm">
        {entries(history.slice(0, SHOWN))}
      </ol>
      {more.length > 0 && (
        <details className="mt-2">
          <summary className="min-h-tap cursor-pointer py-3 text-sm font-medium text-brand-strong">
            {t(".more", { count: more.length })}
          </summary>
          <ol className="divide-y divide-line text-sm">{entries(more)}</ol>
        </details>
      )}
    </Card>
  )
}
