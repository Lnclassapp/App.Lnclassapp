import referrals from "#i18n/generated/identity/referrals.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { InviteLink } from "./invite.tsx"
import { ShareActions } from "./share-actions.tsx"

const t = scope(referrals, "identity.referrals.sponsor")

/** « Inviter un autre collègue » : le lien de parrainage ; le collègue choisit son établissement. */
export const Sponsor = ({ link }: { link: string }) => (
  <Card title={t(".title")} subtitle={t(".subtitle")} icon="share" id="invite_others">
    <p className="text-xs font-medium tracking-wider text-mute uppercase">{t(".link_label")}</p>
    <InviteLink id="sponsor_link" link={link} />
    <ShareActions id="sponsor_share_actions" link={link} message={t(".message", { link })} copyLabel={t(".copy_label")} />
  </Card>
)
