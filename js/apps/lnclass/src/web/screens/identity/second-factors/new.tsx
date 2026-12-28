import type { SecondFactorModel } from "#contracts/identity/second-factors.ts"
import texts from "#i18n/generated/identity/second_factors.ts"
import common from "#i18n/generated/shared/common.ts"
import layouts from "#i18n/generated/shared/layouts.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Autosubmit } from "#web/components/autosubmit.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { Application } from "#web/layouts/application.tsx"

const t = scope(texts, "identity.second_factors.new")
const attribute = scope(common, "activemodel.attributes.dtos/identity/second_factor_code_input")
const autosubmit = scope(layouts, "shared.autosubmit")
const PATH = "/identity/second-factor"
const LINK = "font-medium text-brand-strong underline-offset-4 hover:underline"

/** La seconde étape de la connexion de l'équipe : le code de l'application, ou un code de secours. */
export const NewSecondFactor = ({ backup }: SecondFactorModel) => (
  <Application title={t(".page_title")}>
    <main className="flex min-h-dvh flex-col items-center justify-center bg-paper px-gutter py-10">
      <div className="w-full max-w-sm">
        <Card title={t(".title")} subtitle={backup ? t(".backup_subtitle") : t(".subtitle")} icon="shield-check" padding="lg">
          {/* Une clé par variante : le champ, ses erreurs et le focus repartent de zéro. */}
          <ActionForm key={backup ? "backup" : "app"} action={PATH} scope="second_factor" id="second-factor-form" className="space-y-5">
            <Alert />
            {backup ? (
              <>
                {/* Son propre champ, sans envoi automatique : le code de secours ne part pas tronqué au 6ᵉ caractère. */}
                <Field
                  name="code"
                  label={t(".backup_label")}
                  required
                  autofocus
                  inputMode="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  maxLength={12}
                  data-secret=""
                />
                <p className="text-sm">
                  <A href={`${PATH}/new`} className={LINK}>
                    {t(".use_app")}
                  </A>
                </p>
              </>
            ) : (
              <>
                <Autosubmit pattern={/^\d{6}$/}>
                  <Field
                    name="code"
                    label={attribute(".code")}
                    required
                    autofocus
                    hint={autosubmit(".hint_second_factor")}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    pattern="\d{6}"
                    data-secret=""
                  />
                </Autosubmit>
                <p className="text-sm">
                  <A href={`${PATH}/new?backup=1`} className={LINK}>
                    {t(".use_backup")}
                  </A>
                </p>
              </>
            )}
            <Button type="submit" full>
              {t(".submit")}
            </Button>
          </ActionForm>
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
