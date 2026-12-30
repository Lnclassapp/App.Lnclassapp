import { useState } from "react"
import type { BackupCodesModel, QrDrawing, SecondFactorEnrollmentModel } from "#contracts/identity/second-factor-enrollments.ts"
import texts from "#i18n/generated/identity/second_factors.ts"
import common from "#i18n/generated/shared/common.ts"
import layouts from "#i18n/generated/shared/layouts.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Autosubmit } from "#web/components/autosubmit.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { Application } from "#web/layouts/application.tsx"
import { BackupCodes } from "./backup-codes.tsx"

const t = scope(texts, "identity.second_factor_enrollments.new")
const attribute = scope(common, "activemodel.attributes.dtos/identity/second_factor_code_input")
const autosubmit = scope(layouts, "shared.autosubmit")

/** L'activation de la vérification en deux étapes, puis ses codes de secours, gardés dans l'état de cet écran seulement. */
export function NewSecondFactorEnrollment({ secret, qr }: SecondFactorEnrollmentModel) {
  const [activated, setActivated] = useState<BackupCodesModel | null>(null)
  if (activated) return <BackupCodes backupCodes={activated.backupCodes} date={activated.date} />
  return (
    <Application title={t(".page_title")}>
      <main id="second-factor-enrollment" className="flex min-h-dvh flex-col items-center justify-center bg-paper px-gutter py-10">
        <div className="w-full max-w-md">
          <Card title={t(".title")} subtitle={t(".subtitle")} icon="qr-code" padding="lg">
            <ol className="space-y-6 text-sm text-ink">
              <li className="space-y-3">
                <div className="font-medium">
                  {t(".scan")} <InfoTip label={t(".app_tip_label")}>{t(".app_tip")}</InfoTip>
                </div>
                <QrCode {...qr} />
              </li>
              <li className="space-y-2">
                <p className="font-medium">{t(".manual")}</p>
                <p className="rounded-ln bg-mist px-4 py-3 text-center font-mono text-sm tracking-wider" id="second-factor-secret">
                  {(secret.match(/.{1,4}/g) ?? []).join(" ")}
                </p>
              </li>
              <li>
                {/* Le champ ne prend pas le focus à l'ouverture : le QR code est à lire d'abord (UDR-0054 §3.3). */}
                <ActionForm<BackupCodesModel>
                  action="/identity/second-factor/enrollment"
                  scope="second_factor"
                  id="second-factor-enrollment-form"
                  className="space-y-5"
                  onSuccess={(reply) => {
                    // Déjà activée dans un autre onglet : la réponse est un renvoi, sans codes.
                    if (!Array.isArray(reply.backupCodes)) return true
                    setActivated(reply)
                    return false
                  }}
                >
                  <Autosubmit pattern={/^\d{6}$/}>
                    <Field
                      name="code"
                      label={attribute(".code")}
                      required
                      hint={autosubmit(".hint_second_factor")}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      pattern="\d{6}"
                      data-secret=""
                    />
                  </Autosubmit>
                  <Button type="submit" full>
                    {t(".submit")}
                  </Button>
                </ActionForm>
              </li>
            </ol>
            <div className="mt-5 flex justify-center">
              <Button href="/session" method="delete" variant="ghost" size="sm">
                {t(".sign_out")}
              </Button>
            </div>
          </Card>
        </div>
      </main>
    </Application>
  )
}

const QrCode = ({ size, path }: QrDrawing) => (
  <div className="mx-auto size-48 rounded-ln border border-line bg-white p-2" role="img" aria-label={t(".qr_label")}>
    <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" aria-hidden="true">
      <path d={path} fill="#000" />
    </svg>
  </div>
)
