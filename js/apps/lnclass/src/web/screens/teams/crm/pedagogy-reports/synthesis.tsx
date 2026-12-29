import type { PedagogyReady } from "#contracts/teams/crm/generations.ts"
import reports from "#i18n/generated/teams/crm/pedagogy_reports.ts"
import { scope } from "#i18n/index.ts"
import { CopyButton } from "#web/components/browser-buttons.tsx"

const t = scope(reports, "teams.crm.pedagogy_reports.synthesis")

/** Le texte de l'assistant, une idée par ligne. */
export const Synthesis = ({ lines }: PedagogyReady) => (
  <>
    <div className="space-y-2">
      {lines.map((line, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: une liste figée, où une ligne peut se répéter
        <p key={index} className="whitespace-pre-line">
          {line}
        </p>
      ))}
    </div>
    <div className="mt-3 flex items-center justify-between gap-3 print:hidden">
      <p className="text-xs text-mute">{t(".review")}</p>
      <CopyButton text={lines.join("\n")} copied={t(".copied")}>
        {t(".copy")}
      </CopyButton>
    </div>
  </>
)
