import schools from "#i18n/generated/school_admin/schools.ts"
import { scope } from "#i18n/index.ts"
import { CopyButton } from "#web/components/browser-buttons.tsx"
import { useShareEvent } from "#web/screens/classroom/use-share-event.ts"
import { OutboundButton } from "#web/screens/share-helper.ts"

const t = scope(schools, "school_admin.schools.link")

/** Le lien d'inscription des enseignants, stable : ni code ni « Changer le lien ». */
export function Link({ link }: { link: string }) {
  const share = useShareEvent("school")
  return (
    <div id="school_link_block">
      <p className="flex flex-col gap-1">
        <span id="school_link_label" className="text-sm text-mute">
          {t(".label")}
        </span>
        <a
          id="school_link_value"
          href={link}
          aria-labelledby="school_link_label"
          aria-describedby="school_link_hint"
          className="font-mono text-sm break-all text-brand-strong"
        >
          {link}
        </a>
      </p>
      <p id="school_link_hint" className="mt-2 text-sm text-mute">
        {t(".hint")}
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <CopyButton text={link} copied={t(".copied")} aria-label={t(".copy_label")} icon="link" onCopied={share.copied}>
          {t(".copy")}
        </CopyButton>
        <OutboundButton
          path="/school-admin/school/link-share"
          variant="primary"
          size="sm"
          icon="chat-bubble-left-right"
          id="school_link_whatsapp"
        >
          {t(".share_whatsapp")}
        </OutboundButton>
      </div>
    </div>
  )
}
