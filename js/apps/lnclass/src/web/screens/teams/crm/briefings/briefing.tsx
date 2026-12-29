import type { BriefingReady } from "#contracts/teams/crm/generations.ts"
import briefings from "#i18n/generated/teams/crm/briefings.ts"
import { scope, timeAgoInWords } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"

const t = scope(briefings, "teams.crm.briefings.briefing")

/** La fiche prête : cinq lignes à lire avant l'appel. */
export const Briefing = ({ lines, createdAt, onRegenerate }: BriefingReady & { onRegenerate: () => void }) => (
  <>
    <ul className="space-y-2 text-sm">
      {lines.map((line, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: une liste figée, où une ligne peut se répéter
        <li key={index} className="whitespace-pre-line">
          {line}
        </li>
      ))}
    </ul>
    <div className="mt-3 flex items-center justify-between gap-3">
      <p className="text-xs text-mute">{t(".prepared", { time: timeAgoInWords(createdAt) })}</p>
      <Button variant="ghost" size="sm" icon="arrow-path" onClick={onRegenerate}>
        {t(".regenerate")}
      </Button>
    </div>
  </>
)
