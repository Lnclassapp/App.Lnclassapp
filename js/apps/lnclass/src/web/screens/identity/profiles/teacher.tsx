import type { TeacherProfileModel } from "#contracts/identity/profiles.ts"
import profiles from "#i18n/generated/identity/profiles.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Card } from "#web/components/card.tsx"
import { Group, InnerHeader, Row } from "#web/components/screens.tsx"
import { ThemeSwitch } from "#web/components/theme-switch.tsx"
import { MAX_TEACHER_SCHOOLS } from "#web/lib/navigation.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { TeacherInformation, useModalRow } from "./teacher-information.tsx"
import { TeacherPush } from "./teacher-push.tsx"

const t = scope(profiles, "identity.profiles.teacher")

/** « Mon profil » de l'enseignant : informations, établissements, rappels, sécurité et apparence. */
export function TeacherProfile({ profile }: { profile: TeacherProfileModel }) {
  const { teacherSchools: schools } = useShell()
  const opens = useModalRow()
  return (
    <>
      <div className="fixed inset-0 -z-10 bg-mist" aria-hidden="true" />
      <div className="mx-auto max-w-3xl space-y-6 pb-10">
        <InnerHeader title={t(".title")} subtitle={t(".subtitle")} backHref="/teachers/menu" />
        <TeacherInformation profile={profile} />
        {profile.ambassadorOf !== null && (
          <Card id="profile_ambassador">
            <Badge tone="gold" icon="trophy">
              {t(".ambassador")}
            </Badge>
            <p className="mt-2 text-sm text-mute">{t(".ambassador_thanks", { count: profile.ambassadorOf })}</p>
          </Card>
        )}
        <Group
          id="teacher_profile_schools"
          title={t(".schools", { count: schools.length })}
          total={schools.length + 1}
          revealLimit={MAX_TEACHER_SCHOOLS + 1}
        >
          {schools.map(({ publicId, name, sigle, current }) => (
            <Row
              key={publicId}
              title={sigle?.trim() ? sigle : name}
              detail={sigle?.trim() ? name : null}
              value={current ? t(".current_school") : null}
            />
          ))}
          <Row
            title={t(".add_school")}
            href="/teachers/schools"
            value={t(".usage", { count: schools.length, limit: MAX_TEACHER_SCHOOLS })}
          />
        </Group>
        {profile.push && <TeacherPush {...profile.push} />}
        <Group id="profile_security" title={t(".security")} total={1}>
          <Row title={t(".pin")} value={t(".change_pin")} {...opens("/profile/pin/edit")} />
        </Group>
        <ThemeSwitch variant="card" />
      </div>
    </>
  )
}
