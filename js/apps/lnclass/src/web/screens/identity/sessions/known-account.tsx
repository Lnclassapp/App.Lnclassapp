import type { FormEvent } from "react"
import { knownDeviceAccountPath } from "#contracts/identity/known-device-accounts.ts"
import type { EntryErrors, KnownAccountModel, KnownAccountsModel } from "#contracts/identity/sessions.ts"
import knownAccount from "#i18n/generated/identity/known_account.ts"
import sessions from "#i18n/generated/identity/sessions.ts"
import common from "#i18n/generated/shared/common.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm, ButtonTo } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { PinPad } from "#web/components/pin-pad.tsx"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import type { ActionOptions } from "#web/lib/use-action.ts"
import { ENTRY_LINK, SubmitText } from "../entry-frame.tsx"
import { BaseErrors } from "../student-entries/base-errors.tsx"

const t = scope(knownAccount, "identity.sessions.known_account")
const form = scope(sessions, "identity.sessions.new")
const PIN_LABEL = common.activemodel.attributes["dtos/identity/credentials_input"].pin

export type KnownAccountProps = {
  known: KnownAccountsModel
  errors: EntryErrors
  /** Où part le code ; l'adresse de l'écran ; la même pour un autre numéro (« ?fresh=1 »). */
  actionUrl: string
  pageUrl: string
  freshUrl: string
  /** Au « tu ». */
  student?: boolean
  onFailure?: ActionOptions<unknown>["onFailure"]
}

/** « Bonjour <prénom> » : l'écran d'un appareil reconnu, le code seul ; jamais le numéro entier dans la page. */
export function KnownAccount({ known, errors, actionUrl, pageUrl, freshUrl, student = false, onFailure }: KnownAccountProps) {
  const { account, others } = known
  return (
    <Card padding="lg">
      <div className="flex flex-col items-center gap-4 text-center">
        <span
          className="grid size-16 place-items-center rounded-full bg-brand-soft text-2xl font-medium text-brand-strong"
          aria-hidden="true"
        >
          {account.initial}
        </span>
        <h1 id="known-greeting" className="text-2xl font-medium text-ink">
          {t(".greeting", { first_name: account.firstName })}
        </h1>
        <p className="text-mute">{student ? t(".lead_student") : t(".lead")}</p>
        {account.maskedContact && (
          // biome-ignore lint/a11y/useAriaPropsSupportedByRole: même libellé que la vue Rails
          <p
            id="known-masked-number"
            className="font-mono tracking-wide text-ink"
            aria-label={t(".masked_number_label", { last_two: account.maskedContact.slice(-2) })}
          >
            {account.maskedContact}
          </p>
        )}
      </div>

      <ActionForm action={actionUrl} scope="session" id="session-known-form" className="mt-4 space-y-4" onFailure={onFailure}>
        <BaseErrors id="session-alert" errors={errors["base"]} />
        <input type="hidden" name="session[device_account]" value={account.publicId} autoComplete="off" />
        <PinPad
          prefix="session-known"
          error={errors["pin"]?.[0] ?? null}
          field={
            <Field
              name="pin"
              label={PIN_LABEL}
              as="password"
              reveal
              required
              maxLength={4}
              inputMode="numeric"
              autoComplete="current-password"
              placeholder="****"
              autofocus
              error={errors["pin"]?.[0] ?? null}
            />
          }
        >
          {(button) => (
            <Button type="submit" full id="session-known-submit" {...button}>
              <SubmitText idle={form(".submit")} busy={form(".submitting")} />
            </Button>
          )}
        </PinPad>
      </ActionForm>

      <div className="mt-4 flex flex-col items-center gap-4">
        <A href="/identity/pin-reset/new" id="known-forgot-pin" className={ENTRY_LINK}>
          {t(".forgot_pin")}
        </A>
        <details id="known-switch" className="w-full">
          <summary className="flex min-h-tap cursor-pointer items-center justify-center font-medium text-brand-strong focus-visible:outline-2 focus-visible:outline-brand">
            {t(".switch")}
          </summary>
          <ul className="mt-2 flex flex-col gap-2">
            {others.map((other) => (
              <li key={other.publicId}>
                <SwitchTo account={other} pageUrl={pageUrl} />
              </li>
            ))}
            <li>
              <A href={freshUrl} id="known-other-number" className={`${ENTRY_LINK} w-full justify-center`} preload={false}>
                {t(".other_number")}
              </A>
            </li>
          </ul>
        </details>
        <ButtonTo
          action={knownDeviceAccountPath(account.publicId)}
          method="delete"
          id="known-forget"
          confirm={t(".forget_confirm")}
          className="inline-flex min-h-tap items-center text-sm text-mute underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t(".forget")}
        </ButtonTo>
      </div>
    </Card>
  )
}

/** Un formulaire GET, comme en Rails : rien n'est lu au survol, et le choix marche sans JavaScript. */
function SwitchTo({ account, pageUrl }: { account: KnownAccountModel; pageUrl: string }) {
  const visit = useVisit()
  const open = (event: FormEvent) => {
    event.preventDefault()
    void visit(`${pageUrl}?${new URLSearchParams({ account: account.publicId })}`)
  }
  return (
    <form className="w-full" method="get" action={pageUrl} onSubmit={open}>
      <button
        type="submit"
        className="flex min-h-tap w-full items-center gap-3 rounded-ln bg-paper px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-brand"
        aria-label={t(".switch_to", { first_name: account.firstName })}
      >
        <span
          className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft font-medium text-brand-strong"
          aria-hidden="true"
        >
          {account.initial}
        </span>
        <span className="min-w-0">
          <span className="block font-medium text-ink">{account.firstName}</span>
          <span className="block font-mono text-sm tracking-wide text-mute">{account.maskedContact}</span>
        </span>
      </button>
      <input type="hidden" name="account" value={account.publicId} autoComplete="off" />
    </form>
  )
}
