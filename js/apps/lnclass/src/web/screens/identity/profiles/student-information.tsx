import type { StudentProfileModel } from "#contracts/identity/profiles.ts"
import profiles from "#i18n/generated/identity/profiles.ts"
import { l, scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { PushRow } from "./push-row.tsx"
import { StudentRow } from "./student-row.tsx"

const t = scope(profiles, "identity.profiles.student_information")

/** « Mes informations » de l'élève : trois lignes à toucher, les autres se lisent ; Classe et Établissement sous lg seulement. */
export function StudentInformation({ profile }: { profile: StudentProfileModel }) {
  const { displayName, photoUrl, groupedContact, registeredOn, classroomName, schoolName, push } = profile
  const photo = photoUrl
    ? { value: t(".photo_value.present"), action: t(".change") }
    : { value: t(".photo_value.absent"), action: t(".add") }
  return (
    <Card id="profile_information" aria-labelledby="profile_information_title">
      <h2 id="profile_information_title" className="font-display text-lg leading-tight font-medium">
        {t(".title")}
      </h2>
      <ul className="mt-2 divide-y divide-line">
        <StudentRow icon="camera" label={t(".photo")} value={photo.value} edit={{ href: "/profile/photo/edit", action: photo.action }} />
        <StudentRow icon="user" label={t(".name")} value={displayName} edit={{ href: "/profile/name/edit", action: t(".edit") }} />
        <StudentRow
          icon="device-phone-mobile"
          label={t(".contact")}
          value={groupedContact}
          edit={{ href: "/profile/contact/edit", action: t(".change") }}
        />
        {classroomName && (
          <>
            <StudentRow icon="academic-cap" label={t(".classroom")} value={classroomName} className="lg:hidden" />
            <StudentRow icon="building-office-2" label={t(".school")} value={schoolName} className="lg:hidden" />
          </>
        )}
        <StudentRow icon="calendar" label={t(".registered_on")} value={l(registeredOn, "long")} />
        {push && <PushRow {...push} />}
      </ul>
    </Card>
  )
}
