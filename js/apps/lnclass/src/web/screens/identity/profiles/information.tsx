import type { ReactNode } from "react"
import type { SchoolAdminProfileModel, TeamProfileModel } from "#contracts/identity/profiles.ts"
import photos from "#i18n/generated/identity/profile_photos.ts"
import profiles from "#i18n/generated/identity/profiles.ts"
import { l, scope } from "#i18n/index.ts"
import { Avatar } from "#web/components/avatar.tsx"
import { Badge, RoleBadge } from "#web/components/badge.tsx"
import { Card } from "#web/components/card.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon, type IconName } from "#web/components/icon.tsx"

const t = scope(profiles, "identity.profiles.information")
const tPhoto = scope(photos, "identity.profiles.information")

/** « Mes informations » de la direction et de l'équipe. */
export function Information({ profile }: { profile: SchoolAdminProfileModel | TeamProfileModel }) {
  const { role, displayName, photoUrl, groupedContact, registeredOn } = profile
  return (
    <Card id="profile_information" aria-labelledby="profile_information_title">
      <h2 id="profile_information_title" className="font-display text-lg leading-tight font-medium">
        {t(".title")}
      </h2>
      <div className="mt-4 flex items-center gap-4">
        <Avatar name={displayName} src={photoUrl} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg leading-tight font-medium text-ink">{displayName}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <RoleBadge role={role} />
            {role === "team" && (
              <Badge tone="success" dot>
                {t(".second_factor_active")}
              </Badge>
            )}
          </div>
        </div>
      </div>

      <dl className="mt-5 divide-y divide-line border-t border-line text-sm">
        <EditableFact term={tPhoto(".photo")} value={tPhoto(photoUrl ? ".photo_present" : ".photo_absent")}>
          <EditLink href="/profile/photo/edit" icon="camera">
            {tPhoto(photoUrl ? ".change_photo" : ".add_photo")}
          </EditLink>
        </EditableFact>
        <EditableFact term={t(".name")} value={displayName}>
          <EditLink href="/profile/name/edit" icon="pencil-square" label={t(".edit_name_label")}>
            {t(".edit_name")}
          </EditLink>
        </EditableFact>
        <EditableFact term={t(".contact")} value={groupedContact} tabular>
          <EditLink href="/profile/contact/edit" icon="phone">
            {t(".change_contact")}
          </EditLink>
        </EditableFact>
        {profile.role === "school_admin" ? (
          <Fact term={t(".school")} value={profile.schoolName ?? t(".missing")} />
        ) : (
          <Fact term={t(".team_role")} value={profile.teamRole && t.dynamic(`.team_roles.${profile.teamRole}`)} />
        )}
        <Fact term={t(".registered_on")} value={l(registeredOn, "long")} />
      </dl>
    </Card>
  )
}

type FactProps = { term: string; value: string | null }
const Fact = ({ term, value }: FactProps) => (
  <div className="py-3">
    <dt className="text-mute">{term}</dt>
    <dd className="mt-0.5 font-medium text-ink">{value}</dd>
  </div>
)

const EditableFact = ({ term, value, tabular = false, children }: FactProps & { tabular?: boolean; children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 py-3">
    <div className="min-w-0">
      <dt className="text-mute">{term}</dt>
      <dd className={`mt-0.5 font-medium text-ink${tabular ? " tabular-nums" : ""}`}>{value}</dd>
    </div>
    {children}
  </div>
)

const EditLink = ({ href, icon, label, children }: { href: string; icon: IconName; label?: string; children: ReactNode }) => (
  <ModalLink href={href} aria-label={label} className="ui-button ui-button-secondary ui-button-sm">
    <Icon name={icon} size="sm" />
    {children}
  </ModalLink>
)
