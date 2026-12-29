import type { PushHistoryModel } from "#contracts/teams/push-settings.ts"
import texts from "#i18n/generated/teams/push_settings.ts"
import { l, scope } from "#i18n/index.ts"

const t = scope(texts, "teams.push_settings")

/** `teams/push_settings/_history_entry` : « 25 nov. 10 h 12 · Awa K. a validé Élève inactif — 42 élèves ». */
export const PushHistoryEntry = ({ entry: { kind, at, byName, motive, count } }: { entry: PushHistoryModel }) => (
  <li className="py-2 text-ink">
    {t(`.history.${kind}`, { at: l(at, "%-d %b %-H h %M"), name: byName, motive: t.dynamic(`.motives.${motive}`), count })}
  </li>
)
