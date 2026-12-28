import { useState } from "react"
import texts from "#i18n/generated/identity/school_staff_registrations.ts"
import common from "#i18n/generated/shared/common.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Card } from "#web/components/card.tsx"
import { ErrorState } from "#web/components/states.tsx"
import { WelcomeFrame } from "../welcome-frame.tsx"
import { SchoolStaffRegistrationForm } from "./form.tsx"

const t = scope(texts, "identity.school_staff_registrations.new")
const codes = scope(common, "errors.codes")

/** L'inscription de la direction, avec le code de son établissement. */
export function NewSchoolStaffRegistration() {
  const [rateLimited, setRateLimited] = useState(false)
  return (
    <WelcomeFrame
      title={t(".page_title")}
      logoLabel={t(".logo_home")}
      welcome={t(".welcome")}
      hint={t(".welcome_hint")}
      tone="bg-school/10"
    >
      {rateLimited ? (
        <ErrorState title={t(".rate_limited_title")} message={codes(".rate_limited")} />
      ) : (
        <Card padding="lg">
          <div className="mb-8 text-center">
            <h2 className="font-display text-xl font-medium text-ink">{t(".title")}</h2>
            <p className="mt-1 text-sm text-mute">{t(".subtitle")}</p>
          </div>
          <SchoolStaffRegistrationForm onRateLimited={() => setRateLimited(true)} />
          <p className="mt-6 text-center text-sm text-mute">
            {t(".have_account")}{" "}
            <A href="/login" className="font-medium text-brand-strong underline-offset-4 hover:underline">
              {t(".sign_in")}
            </A>
          </p>
        </Card>
      )}
    </WelcomeFrame>
  )
}
