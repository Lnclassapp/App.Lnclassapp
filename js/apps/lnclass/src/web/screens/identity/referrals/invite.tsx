import { Ambassador } from "@lnclass/domain/identity/entities/ambassador"
import type { ReferralInvite } from "#contracts/identity/referrals.ts"
import referrals from "#i18n/generated/identity/referrals.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Card } from "#web/components/card.tsx"
import { ShareActions } from "./share-actions.tsx"

const t = scope(referrals, "identity.referrals")

/** « Inviter un collègue de <établissement courant> » : le lien, les partages et le compteur. */
export function Invite({ invite }: { invite: ReferralInvite }) {
  const { schoolName: school, schoolLink: link, referredCount: count } = invite
  return (
    <Card title={t(".invite.title", { school })} subtitle={t(".invite.subtitle", { school })} icon="user-plus" id="invite_colleagues">
      <div className="flex flex-wrap items-center gap-3">
        <p id="referral_count" className="text-sm text-mute">
          {count === 0 ? (
            t(".invite.count", { count })
          ) : (
            <>
              <span className="font-display text-2xl font-medium text-ink tabular-nums">{count}</span> {t(".invite.count_label", { count })}
            </>
          )}
        </p>
        {Ambassador.isAmbassador({ referredCount: count }) && (
          <Badge tone="gold" icon="trophy">
            {t(".ambassador.badge")}
          </Badge>
        )}
      </div>

      <p className="mt-4 text-xs font-medium tracking-wider text-mute uppercase">{t(".invite.link_label")}</p>
      <InviteLink id="referral_link" link={link} />

      <ShareActions
        id="referral_share_actions"
        link={link}
        message={t(".invite.message", { school, link })}
        copyLabel={t(".invite.copy_label")}
      />
    </Card>
  )
}

export const InviteLink = ({ id, link }: { id: string; link: string }) => (
  <a id={id} href={link} className="mt-1 block text-sm font-medium break-all text-brand-strong underline-offset-4 hover:underline">
    {link}
  </a>
)
