import type { ShareChannelName } from "@lnclass/domain/identity/entities/share-channel"
import referrals from "#i18n/generated/identity/referrals.ts"
import layouts from "#i18n/generated/shared/layouts.ts"
import { scope } from "#i18n/index.ts"
import { CopyButton } from "#web/components/browser-buttons.tsx"
import { Button } from "#web/components/button.tsx"
import { smsShareUrl, whatsappUrl } from "#web/lib/share.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"

const t = scope(referrals, "identity.referrals.invite")
const clipboard = scope(layouts, "shared.clipboard")

/** Un partage compté par notre serveur, sans traceur ni attente : l'onglet qui s'ouvre ne l'interrompt pas (`keepalive`). */
export function recordReferralShare(channel: ShareChannelName): void {
  fetch("/api/teachers/invite/shares", {
    method: "POST",
    credentials: "same-origin",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ channel }),
  }).catch((error: unknown) => console.warn(`partage ${channel} non compté`, error))
}

/** Le contrôleur `identity--share` : WhatsApp, SMS, copie et partage du téléphone, chacun compté une fois fait. */
export function ShareActions({ id, link, message, copyLabel }: { id: string; link: string; message: string; copyLabel: string }) {
  // Le partage du système n'existe que sur certains navigateurs : ailleurs, le bouton reste caché.
  const canShare = useHydrated() && typeof navigator.share === "function"
  const share = () =>
    navigator.share({ text: message, url: link }).then(
      () => recordReferralShare("native"),
      // Partage annulé : rien n'est compté.
      () => undefined,
    )
  return (
    <div id={id} className="mt-5 flex flex-wrap gap-3">
      <Button
        href={whatsappUrl(message)}
        icon="chat-bubble-left-right"
        target="_blank"
        rel="noopener"
        onClick={() => recordReferralShare("whatsapp")}
      >
        {t(".whatsapp")}
      </Button>
      <Button href={smsShareUrl(message)} variant="secondary" icon="device-phone-mobile" onClick={() => recordReferralShare("sms")}>
        {t(".sms")}
      </Button>
      <CopyButton
        text={link}
        copied={clipboard(".copied_link")}
        size="md"
        icon="link"
        aria-label={copyLabel}
        onCopied={() => recordReferralShare("copy")}
      >
        {t(".copy")}
      </CopyButton>
      <Button variant="secondary" icon="share" hidden={!canShare} onClick={() => void share()}>
        {t(".native")}
      </Button>
    </div>
  )
}
