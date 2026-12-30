import type { ProfileModel, SchoolAdminProfileModel, TeamProfileModel } from "#contracts/identity/profiles.ts"
import profiles from "#i18n/generated/identity/profiles.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { ThemeSwitch } from "#web/components/theme-switch.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { homePathFor } from "#web/lib/navigation.ts"
import { Information } from "./information.tsx"
import { StudentProfile } from "./student.tsx"
import { TeacherProfile } from "./teacher.tsx"

const t = scope(profiles, "identity.profiles.show")

/** « Mon profil » : l'élève et l'enseignant ont leur page ; la direction et l'équipe partagent la même. */
export const Profile = (profile: ProfileModel) => (
  <Shell title={t(".page_title")}>
    {profile.role === "student" ? (
      <StudentProfile profile={profile} />
    ) : profile.role === "teacher" ? (
      <TeacherProfile profile={profile} />
    ) : (
      <StaffProfile profile={profile} />
    )}
  </Shell>
)

const StaffProfile = ({ profile }: { profile: SchoolAdminProfileModel | TeamProfileModel }) => (
  <>
    <PageHeader title={t(".title")} subtitle={t(".subtitle")} back={{ label: t(".back"), href: homePathFor(profile.role) }} />
    <div className="grid max-w-2xl gap-6">
      <Information profile={profile} />
      <Card id="profile_security" aria-labelledby="profile_security_title">
        <h2 id="profile_security_title" className="font-display text-lg leading-tight font-medium">
          {t(".security_title")}
        </h2>
        <p className="mt-2 text-sm text-mute">{t(".security_body")}</p>
        <div className="mt-4">
          <ModalLink href="/profile/pin/edit" className="ui-button ui-button-primary ui-button-md">
            <Icon name="key" size="md" />
            {t(".change_pin")}
          </ModalLink>
        </div>
      </Card>
      {/* Sur grand écran, l'interrupteur est dans l'en-tête, à côté de l'avatar. */}
      <ThemeSwitch variant="card" wrapper="lg:hidden" />
    </div>
  </>
)
