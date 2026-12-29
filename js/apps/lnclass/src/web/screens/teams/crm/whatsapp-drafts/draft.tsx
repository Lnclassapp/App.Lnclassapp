import { WhatsappDraftPrompt } from "@lnclass/domain/crm/entities/whatsapp-draft-prompt"
import { useState } from "react"
import type { WhatsappDraftReady } from "#contracts/teams/crm/generations.ts"
import whatsappDrafts from "#i18n/generated/teams/crm/whatsapp_drafts.ts"
import { scope } from "#i18n/index.ts"
import { CopyButton } from "#web/components/browser-buttons.tsx"
import { Button } from "#web/components/button.tsx"
import { FIELD_INPUT, FIELD_VALID, Field } from "#web/components/field.tsx"
import { cx } from "#web/lib/cx.ts"

const t = scope(whatsappDrafts, "teams.crm.whatsapp_drafts.draft")
const { MAX } = WhatsappDraftPrompt

/** Les numéros sont ivoiriens, gardés sans indicatif. */
export const whatsappHref = (phone: string, text: string): string => `https://wa.me/225${phone}?text=${encodeURIComponent(text)}`

/** Le brouillon à relire ; le lien et la copie suivent le texte corrigé et le contact choisi. */
export function Draft({ publicId, text: written, recipients }: WhatsappDraftReady & { publicId: string }) {
  const [text, setText] = useState(written)
  const [phone, setPhone] = useState(recipients[0]?.phone ?? null)
  const field = `whatsapp-draft-text-${publicId}`
  const counter = `whatsapp-draft-counter-${publicId}`
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <label htmlFor={field} className="block text-sm font-medium text-ink">
          {t(".label")}
        </label>
        <textarea
          id={field}
          rows={8}
          maxLength={MAX}
          aria-describedby={counter}
          className={cx(FIELD_INPUT, "min-h-32 py-3", FIELD_VALID)}
          value={text}
          onChange={(event) => setText(event.currentTarget.value)}
        />
        <p id={counter} className="text-xs text-mute">
          {t(".counter", { count: text.length, max: MAX })}
        </p>
      </div>
      {phone === null ? (
        <p className="text-sm text-mute">{t(".no_phone")}</p>
      ) : (
        <Field
          name="whatsapp[recipient]"
          as="select"
          label={t(".recipient")}
          choices={recipients.map((recipient) => [recipient.name, recipient.phone])}
          value={phone}
          onChange={(event) => setPhone(event.currentTarget.value)}
        />
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <CopyButton text={text} copied={t(".copied")} size="md">
          {t(".copy")}
        </CopyButton>
        {phone !== null && (
          <Button href={whatsappHref(phone, text)} icon="chat-bubble-left-right" target="_blank" rel="noopener">
            {t(".open")}
          </Button>
        )}
      </div>
    </div>
  )
}
