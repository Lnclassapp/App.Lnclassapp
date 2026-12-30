import texts from "#i18n/generated/identity/pin_resets.ts"
import sessions from "#i18n/generated/identity/sessions.ts"
import common from "#i18n/generated/shared/common.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { Application } from "#web/layouts/application.tsx"
import { HomeLogo } from "../welcome-frame.tsx"

const t = scope(texts, "identity.pin_resets.new")
const session = scope(sessions, "identity.sessions.new")
const attribute = scope(common, "activemodel.attributes.dtos/identity/pin_reset_input")

/** « Code secret oublié » : un code de récupération dicté permet de choisir un nouveau code secret. */
export const NewPinReset = () => (
  <Application title={t(".page_title")}>
    <main className="flex min-h-dvh flex-col items-center justify-center bg-paper px-gutter py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <HomeLogo label={t(".logo_home")} size="size-14" />
        </div>
        <BackLink label={t(".back")} href="/login" />
        <Card title={t(".title")} subtitle={t(".subtitle")} heading="h1" padding="lg">
          <ActionForm action="/identity/pin-reset" scope="pin_reset" id="pin-reset-form" className="space-y-5">
            <Alert />
            <Field
              name="contact"
              label={attribute(".contact")}
              as="tel"
              required
              maxLength={15}
              placeholder={session(".contact_placeholder")}
              inputMode="tel"
              autoComplete="tel"
            />
            <div>
              <Field
                name="code"
                label={attribute(".code")}
                required
                maxLength={9}
                inputMode="numeric"
                autoComplete="one-time-code"
                data-secret=""
              />
              <InfoTip label={attribute(".code")}>{t(".code_info_tip")}</InfoTip>
            </div>
            <div>
              <Field
                name="pin"
                label={attribute(".pin")}
                as="password"
                reveal
                required
                maxLength={4}
                inputMode="numeric"
                autoComplete="new-password"
              />
              <InfoTip label={attribute(".pin")}>{t(".pin_info_tip")}</InfoTip>
            </div>
            <Field
              name="pin_confirmation"
              label={attribute(".pin_confirmation")}
              as="password"
              reveal
              required
              maxLength={4}
              inputMode="numeric"
              autoComplete="new-password"
            />
            <Button type="submit" full>
              {t(".submit")}
            </Button>
          </ActionForm>
        </Card>
      </div>
    </main>
  </Application>
)
