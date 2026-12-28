import type { SignInModel, WrongAppModel } from "#contracts/identity/sessions.ts"
import sessions from "#i18n/generated/identity/sessions.ts"
import teacherEntries from "#i18n/generated/identity/teacher_entries.ts"
import common from "#i18n/generated/shared/common.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { PinPad } from "#web/components/pin-pad.tsx"
import { SESSION_PATH, SIGN_IN_PATH } from "#web/lib/paths.ts"
import { ENTRY_LINK, EntryFrame, EntryNumber, HiddenUsername, SubmitText } from "../entry-frame.tsx"
import { BaseErrors } from "../student-entries/base-errors.tsx"
import { usePhoneDigits } from "../use-phone-digits.ts"
import { useRefusedScreen } from "../use-refused-screen.ts"
import { KnownAccount } from "./known-account.tsx"

const t = scope(sessions, "identity.sessions.new")
const LABELS = common.activemodel.attributes["dtos/identity/credentials_input"]
const TEXTS = { site: t, teacher: scope(teacherEntries, "identity.teacher_entries.new") }
const PATHS = { site: { page: SIGN_IN_PATH, action: SESSION_PATH }, teacher: { page: "/teacher", action: "/teacher" } }

/** La connexion, numéro d'abord, pour tous les rôles (au « vous ») ; `teacher` : le même écran à /teacher, « Je suis enseignant(e) ». */
export function SignIn({ model: loaded, teacher = false }: { model: SignInModel; teacher?: boolean }) {
  const { model, version, onFailure } = useRefusedScreen(loaded)
  const { stage, contact, known, errors } = model
  const texts = TEXTS[teacher ? "teacher" : "site"]
  const { page, action } = PATHS[teacher ? "teacher" : "site"]
  const freshUrl = `${page}?fresh=1`
  const phone = usePhoneDigits(contact)
  const alerts = (
    <>
      {model.wrongApp && <WrongApp {...model.wrongApp} />}
      <BaseErrors id="session-alert" errors={errors["base"]} />
    </>
  )
  const number = <EntryNumber id="session-number" label={t(".number_label")} contact={contact} />
  const fixNumber = (
    <p className="text-center text-sm">
      <A href={freshUrl} id="session-fix-number" className={ENTRY_LINK} preload={false}>
        {t(".not_my_number")}
      </A>
    </p>
  )
  const form = { action, scope: "session", className: "space-y-5", onFailure }

  return (
    <EntryFrame title={texts(".page_title")} welcome={texts(".welcome")}>
      {stage === "known" && known ? (
        <KnownAccount
          key={`${known.account.publicId}-${version}`}
          known={known}
          errors={errors}
          actionUrl={action}
          pageUrl={page}
          freshUrl={freshUrl}
          onFailure={onFailure}
        />
      ) : stage === "pin" ? (
        <Card title={texts(".title")} heading="h1" padding="lg">
          <ActionForm key={version} {...form} id="session-pin-form">
            {alerts}
            {number}
            <HiddenUsername contact={contact} />
            <PinStep error={errors["pin"]?.[0]} />
          </ActionForm>
          <div className="mt-2">{fixNumber}</div>
        </Card>
      ) : stage === "new_account" ? (
        <Card title={t(".no_account_title")} heading="h1" padding="lg">
          <div className="space-y-5">
            {number}
            <p className="text-sm text-mute">{t(".no_account_lead")}</p>
            <div id="session-new-account" className="flex flex-col gap-3">
              <Button href="/student" size="lg" full id="session-new-student">
                {t(".new_student")}
              </Button>
              <Button href="/teacher-signup?confirmed=1" variant="secondary" size="lg" full id="session-new-teacher">
                {t(".new_teacher")}
              </Button>
            </div>
            {fixNumber}
          </div>
        </Card>
      ) : (
        <Card title={texts(".title")} heading="h1" padding="lg">
          <ActionForm key={`${contact}-${version}`} {...form} id="session-form">
            {alerts}
            <Field
              name="contact"
              label={LABELS.contact}
              as="tel"
              required
              maxLength={10}
              placeholder={t(".contact_placeholder")}
              inputMode="numeric"
              autoComplete="username"
              autofocus={stage !== "both"}
              hint={t(".contact_hint")}
              error={errors["contact"]?.[0] ?? null}
              {...phone}
            />
            {stage === "both" ? (
              <PinStep error={errors["pin"]?.[0]} />
            ) : (
              <Button type="submit" full id="session-continue">
                <SubmitText idle={t(".continue")} busy={t(".continuing")} />
              </Button>
            )}
          </ActionForm>
        </Card>
      )}
    </EntryFrame>
  )
}

/** Le code en 4 cases et au pavé, envoyé au 4e chiffre ; sans JavaScript, le champ et son œil. */
const PinStep = ({ error = null }: { error?: string | null | undefined }) => (
  <>
    <PinPad
      prefix="session"
      hint={t(".pin_info_tip")}
      error={error}
      field={
        <>
          <Field
            name="pin"
            label={LABELS.pin}
            as="password"
            reveal
            required
            maxLength={4}
            inputMode="numeric"
            autoComplete="current-password"
            placeholder="****"
            hint={t(".pin_info_message")}
            error={error}
          />
          <InfoTip label={LABELS.pin}>{t(".pin_info_tip")}</InfoTip>
        </>
      }
    >
      {(button) => (
        <Button type="submit" full id="session-submit" {...button}>
          <SubmitText idle={t(".submit")} busy={t(".submitting")} />
        </Button>
      )}
    </PinPad>
    <p className="text-center text-sm">
      <A href="/identity/pin-reset/new" id="session-forgot-pin" className={ENTRY_LINK}>
        {t(".forgot_pin")}
      </A>
    </p>
  </>
)

/** Le message selon la coque et l'app proposée ; la coque ouvre dans le navigateur un lien en target="_blank". */
function WrongApp({ shell, app, url }: WrongAppModel) {
  const refusal = `.wrong_app_for.${shell}.${app}`
  return (
    <div id="wrong-app" role="alert" className="flex items-start gap-2 rounded-ln bg-warning-soft px-4 py-3 text-sm text-ink">
      <Icon name="exclamation-triangle" variant="mini" size="sm" className="mt-0.5 shrink-0 text-warning" />
      <div className="min-w-0">
        <p className="font-medium">{t.dynamic(`${refusal}.title`)}</p>
        <p className="mt-0.5">
          {t.dynamic(`${refusal}.body`)}{" "}
          <A href={url} target="_blank" rel="noopener" className="font-medium text-brand-strong underline underline-offset-4">
            {t.dynamic(`${refusal}.link`)}
          </A>
        </p>
      </div>
    </div>
  )
}
