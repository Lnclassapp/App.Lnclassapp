import type { RefusedActivation } from "#contracts/billing/activations.ts"
import subscriptions from "#i18n/generated/billing/subscriptions.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"

const t = scope(subscriptions, "billing.subscriptions.activation_form")

const isRefused = (data: unknown): data is RefusedActivation => typeof data === "object" && data !== null && "access" in data

/** La saisie du code d'une carte ; `onRefused` reçoit la page à jour, car l'accès a pu changer entre-temps. */
export const ActivationForm = ({ onRefused }: { onRefused: (page: RefusedActivation) => void }) => (
  <Card title={t(".title")}>
    <ActionForm
      action="/abonnement/activation"
      id="activation-form"
      className="space-y-4"
      onFailure={({ data }) => isRefused(data) && onRefused(data)}
    >
      {({ errors, pending }) => {
        const error = errors["code"]?.[0]
        return (
          <>
            <div className="space-y-1.5">
              <label htmlFor="code" className="block text-sm font-medium text-ink">
                {t(".label")}
              </label>
              <input
                type="text"
                id="code"
                name="code"
                placeholder="XXXX-XXXX-XXXX"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                inputMode="text"
                maxLength={20}
                required
                aria-invalid={error ? "true" : undefined}
                aria-describedby={error ? "activation-code-hint activation-code-error" : "activation-code-hint"}
                className={cx(
                  "min-h-tap w-full rounded-ln border bg-white px-4 font-mono text-lg tracking-widest text-ink uppercase placeholder:normal-case",
                  error ? "border-error" : "border-line-strong",
                )}
              />
              <p id="activation-code-hint" className="text-sm text-mute">
                {t(".hint")}
              </p>
              {error && (
                <p id="activation-code-error" role="alert" className="flex items-center gap-1.5 text-sm font-medium text-error">
                  <Icon name="exclamation-circle" variant="mini" size="sm" />
                  {error}
                </p>
              )}
            </div>
            <Button type="submit" full className="sm:w-auto">
              {t(pending ? ".submitting" : ".submit")}
            </Button>
          </>
        )
      }}
    </ActionForm>
  </Card>
)
