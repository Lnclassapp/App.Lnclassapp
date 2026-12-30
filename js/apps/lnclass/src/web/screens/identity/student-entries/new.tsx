import type { StudentEntryModel } from "#contracts/identity/student-entries.ts"
import studentEntries from "#i18n/generated/identity/student_entries.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { PinPad } from "#web/components/pin-pad.tsx"
import { ENTRY_LINK, EntryFrame, EntryNumber, HiddenUsername, SubmitText } from "../entry-frame.tsx"
import { KnownAccount } from "../sessions/known-account.tsx"
import { usePhoneDigits } from "../use-phone-digits.ts"
import { useRefusedScreen } from "../use-refused-screen.ts"

const t = scope(studentEntries, "identity.student_entries.new")
const LABELS = studentEntries.activemodel.attributes["dtos/identity/student_entry_input"]
/** « Code secret oublié ? » ne suit que le code faux, pas un code mal formé. */
const WRONG_PIN = studentEntries.activemodel.errors.models["dtos/identity/student_entry_input"].attributes.pin.wrong_pin
const PATH = "/student"

/**
 * « Je suis élève », numéro d'abord : le numéro, puis le code (compte) ou « Nouveau sur Lnclass » (code tapé une fois). Aussi la page
 * d'un visiteur à /c/<jeton>, la classe rappelée au-dessus : l'envoi part toujours à /student.
 */
export function StudentEntry({ model: loaded }: { model: StudentEntryModel }) {
  const { model, version, onFailure } = useRefusedScreen(loaded)
  const { stage, contact, known, linkToken, preview, errors } = model
  const phone = usePhoneDigits(contact)
  const pinError = errors.pin?.[0] ?? null
  const form = { action: PATH, scope: "student_entry", className: "space-y-5", onFailure }
  const heading = (
    <>
      {linkToken && <input type="hidden" name="student_entry[link_token]" value={linkToken} autoComplete="off" />}
      <Alert id="student-entry-alert" messages={errors.base ?? []} />
    </>
  )
  const number = (label: string) => <EntryNumber id="student-entry-number" label={label} contact={contact} />
  const fixNumber = (
    <p className="mt-4 text-center text-sm">
      <A
        href={`${PATH}?${new URLSearchParams({ fresh: "1", ...(linkToken && { link: linkToken }) })}`}
        id="student-entry-fix-number"
        className={ENTRY_LINK}
        preload={false}
      >
        {t(".not_my_number")}
      </A>
    </p>
  )
  const pin = { name: "pin", label: LABELS.pin, as: "password", reveal: true, required: true, inputMode: "numeric" } as const
  const digits = { minLength: 4, maxLength: 4, pattern: "[0-9]{4}", placeholder: "****", error: pinError }

  return (
    <EntryFrame title={t(".page_title")} welcome={t(".welcome")}>
      {preview && (
        <div id="student-entry-classroom" className="rounded-ln border border-brand/30 bg-brand-soft px-4 py-3">
          <p className="text-xs tracking-wider text-mute uppercase">{t(".classroom_label")}</p>
          <p className="text-base font-medium text-ink">
            {preview.classroomName} · {preview.schoolName}
          </p>
        </div>
      )}

      {stage === "known" && known ? (
        <KnownAccount
          key={`${known.account.publicId}-${version}`}
          known={known}
          errors={errors}
          actionUrl={PATH}
          pageUrl={PATH}
          freshUrl={`${PATH}?fresh=1`}
          student
          onFailure={onFailure}
        />
      ) : stage === "pin" ? (
        <Card title={t(".pin_title")} heading="h1" padding="lg">
          <ActionForm key={`pin-${version}`} {...form} id="student-entry-pin-form">
            {heading}
            {number(t(".number_label"))}
            <HiddenUsername contact={contact} />
            <PinPad
              prefix="student-entry"
              hint={t(".pin_hint")}
              error={pinError}
              offline={t(".pin_pad.offline")}
              field={<Field {...pin} {...digits} autoComplete="current-password" hint={t(".pin_hint")} />}
            >
              {(button) => (
                <>
                  {pinError === WRONG_PIN && (
                    <p className="text-center text-sm">
                      <A href="/identity/pin-reset/new" id="student-entry-forgot-pin" className={ENTRY_LINK}>
                        {t(".forgot_pin")}
                      </A>
                    </p>
                  )}
                  <Button type="submit" size="lg" full id="student-entry-pin-submit" {...button}>
                    <SubmitText idle={t(".submit")} busy={t(".submitting")} />
                  </Button>
                </>
              )}
            </PinPad>
          </ActionForm>
          {fixNumber}
        </Card>
      ) : stage === "new_account" ? (
        <Card title={t(".confirm_title")} heading="h1" padding="lg">
          <ActionForm key={`new-${version}`} {...form} id="student-entry-confirm-form">
            {heading}
            {number(t(".confirm_lead"))}
            <PinPad
              prefix="student-entry"
              hint={t(".confirm_hint")}
              match={t(".pin_pad.match")}
              offline={t(".pin_pad.offline")}
              field={<Field {...pin} {...digits} autoComplete="new-password" hint={t(".confirm_hint")} />}
            >
              {(button) => (
                <Button type="submit" size="lg" full id="student-entry-confirm-submit" {...button}>
                  <SubmitText idle={t(".confirm_submit")} busy={t(".submitting")} />
                </Button>
              )}
            </PinPad>
          </ActionForm>
          {fixNumber}
        </Card>
      ) : (
        <Card title={t(".title")} heading="h1" padding="lg">
          <ActionForm key={`${contact}-${version}`} {...form} id="student-entry-form">
            {heading}
            <Field
              name="contact"
              label={LABELS.contact}
              as="tel"
              required
              maxLength={20}
              placeholder={t(".contact_placeholder")}
              inputMode="numeric"
              autoComplete="username"
              autofocus={linkToken === null}
              hint={t(".contact_hint")}
              error={errors.contact?.[0] ?? null}
              {...phone}
            />
            <Button type="submit" size="lg" full id="student-entry-submit">
              <SubmitText idle={t(".submit")} busy={t(".submitting")} />
            </Button>
          </ActionForm>
        </Card>
      )}
    </EntryFrame>
  )
}
