import type { StudentProfileModel } from "#contracts/identity/profiles.ts"
import profiles from "#i18n/generated/identity/profiles.ts"
import { scope } from "#i18n/index.ts"
import { PageHeader } from "#web/components/page-header.tsx"
import { homePathFor } from "#web/lib/navigation.ts"
import { StudentIdentity } from "./student-identity.tsx"
import { StudentInformation } from "./student-information.tsx"

const t = scope(profiles, "identity.profiles.student")

/** « Mon profil » de l'élève ; le code secret, le mode sombre et la déconnexion sont dans « Mon compte ». */
export const StudentProfile = ({ profile }: { profile: StudentProfileModel }) => (
  <div id="student_profile" className="mx-auto grid w-full max-w-180 grid-cols-1 gap-4">
    <PageHeader title={t(".title")} back={{ label: t(".back"), href: homePathFor("student") }} />
    <div className="hidden lg:block">
      <StudentIdentity {...profile} />
    </div>
    <StudentInformation profile={profile} />
  </div>
)
