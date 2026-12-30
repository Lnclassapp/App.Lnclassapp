import type { FormEvent } from "react"
import type { BackupCodesModel } from "#contracts/identity/second-factor-enrollments.ts"
import texts from "#i18n/generated/identity/second_factors.ts"
import layouts from "#i18n/generated/shared/layouts.ts"
import { l, scope } from "#i18n/index.ts"
import { CopyButton, DownloadButton, PrintButton } from "#web/components/browser-buttons.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { FIELD_CHECKBOX } from "#web/components/field.tsx"
import { Application } from "#web/layouts/application.tsx"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import { markShellStale } from "#web/lib/shell-context.tsx"

const t = scope(texts, "identity.second_factor_enrollments.backup_codes")
const clipboard = scope(layouts, "shared.clipboard")
const HOME = "/teams"

/** Le fichier à garder, écrit dans le navigateur : les codes ne repassent jamais par le serveur. */
export const backupCodesFile = ({ backupCodes, date }: BackupCodesModel): string =>
  [t(".file.heading"), l(date, "long"), t(".file.once"), "", ...backupCodes].join("\n")

/** Les codes de secours, affichés une seule fois, juste après l'activation. */
export function BackupCodes(model: BackupCodesModel) {
  const visit = useVisit()
  // Une visite dans l'application : une page rechargée resterait, codes compris, dans la mémoire du bouton « retour ».
  const leave = (event: FormEvent) => {
    event.preventDefault()
    markShellStale()
    void visit(HOME)
  }
  return (
    <Application title={t(".page_title")}>
      <main id="second-factor-enrollment" className="flex min-h-dvh flex-col items-center justify-center bg-paper px-gutter py-10">
        <div className="w-full max-w-md">
          <Card title={t(".title")} subtitle={t(".subtitle")} icon="key" padding="lg">
            <ul className="grid grid-cols-2 gap-2" aria-label={t(".list_label")}>
              {model.backupCodes.map((code) => (
                <li key={code} className="rounded-ln bg-mist px-3 py-2 text-center font-mono text-base tracking-widest">
                  {code}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm text-mute">{t(".once")}</p>
            {/* Rien ne part sans un clic : un téléchargement automatique peut être bloqué sans prévenir (iOS). */}
            <div className="mt-4 flex flex-wrap gap-3 print:hidden">
              <DownloadButton content={backupCodesFile(model)} filename={t(".file.name")} saved={t(".saved")}>
                {t(".download")}
              </DownloadButton>
              <CopyButton text={model.backupCodes.join("\n")} copied={clipboard(".copied_codes")} aria-label={t(".copy_label")}>
                {t(".copy")}
              </CopyButton>
              <PrintButton variant="secondary" size="sm">
                {t(".print")}
              </PrintButton>
            </div>
            <form id="backup-codes-kept-form" action={HOME} method="get" onSubmit={leave} className="mt-6 space-y-4 print:hidden">
              <label htmlFor="backup_codes_kept" className="flex min-h-tap cursor-pointer items-center gap-3 text-sm font-medium text-ink">
                <input type="checkbox" id="backup_codes_kept" required className={FIELD_CHECKBOX} />
                {t(".kept")}
              </label>
              <Button type="submit" full>
                {t(".continue")}
              </Button>
            </form>
          </Card>
        </div>
      </main>
    </Application>
  )
}
