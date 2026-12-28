import { createElement, type FormEvent, useState } from "react"
import revisionCampaigns from "#i18n/generated/catalog/revision_campaigns.ts"
import { scope } from "#i18n/index.ts"
import { formBody } from "#web/lib/form-data.ts"
import { useAction } from "#web/lib/use-action.ts"
import { PrintLink } from "./print-link.tsx"

const t = scope(revisionCampaigns, "catalog.revision_campaigns.contact")

/**
 * La demande de fiche imprimable, après le corrigé d'une campagne. `POST /r/<campaignPath>/contact` reçoit `phone` et
 * `revision_contact` ; un refus (422, 429) porte sa phrase dans `errors.phone`, un succès montre le lien d'impression.
 */
export function Contact({ campaignPath, revisionContact }: { campaignPath: string; revisionContact: string | null }) {
  const [sent, setSent] = useState(false)
  const { run, pending, errors } = useAction({
    onSuccess() {
      setSent(true)
      return false
    },
  })
  const error = errors.phone?.[0]
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void run(`/r/${campaignPath}/contact`, { body: formBody(new FormData(event.currentTarget)) })
  }
  if (sent) return <PrintLink campaignPath={campaignPath} />
  return createElement(
    "turbo-frame",
    { id: `revision_contact_${campaignPath}`, "aria-busy": pending || undefined },
    <form action={`/r/${campaignPath}/contact`} method="post" data-action-form="" className="mt-4 space-y-2" onSubmit={submit}>
      {revisionContact && <input type="hidden" name="revision_contact" value={revisionContact} autoComplete="off" />}
      <label htmlFor="revision_phone" className="block font-medium">
        {t(".phone")}
      </label>
      <input
        type="tel"
        name="phone"
        id="revision_phone"
        required
        autoComplete="tel"
        maxLength={24}
        className="sheet-input"
        aria-invalid={error !== undefined}
        aria-describedby={error && "revision_phone_error"}
      />
      {error && (
        <p id="revision_phone_error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="sheet-button" disabled={pending}>
        {t(".submit")}
      </button>
    </form>,
  )
}
