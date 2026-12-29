import type { TeacherProfileModel } from "#contracts/identity/profiles.ts"
import profiles from "#i18n/generated/identity/profiles.ts"
import { l, scope, toSentence } from "#i18n/index.ts"
import { Avatar } from "#web/components/avatar.tsx"
import { RoleBadge } from "#web/components/badge.tsx"
import { useOpenModal } from "#web/components/frame.tsx"
import { Group, Row } from "#web/components/screens.tsx"

const t = scope(profiles, "identity.profiles.teacher_information")

/** L'attribut `link` d'une ligne qui ouvre sa fenêtre ; avec Ctrl ou un autre bouton, le lien garde son effet. */
export function useModalRow(): (href: string) => Pick<Parameters<typeof Row>[0], "href" | "link"> {
  const openModal = useOpenModal()
  return (href) => ({
    href,
    link: {
      onClick: (event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        openModal(href)
      },
    },
  })
}

/** L'identité de l'enseignant et ses cinq lignes ; ses matières se changent dans « Mon compte ». */
export function TeacherInformation({ profile }: { profile: TeacherProfileModel }) {
  const { role, displayName, photoUrl, groupedContact, registeredOn, materialNames } = profile
  const opens = useModalRow()
  const photo = photoUrl ? { detail: t(".photo_present"), value: t(".change") } : { detail: t(".photo_absent"), value: t(".add") }
  return (
    <div id="profile_information" className="space-y-6">
      <div className="flex items-center gap-4 rounded-card bg-white px-4 py-3">
        <Avatar name={displayName} src={photoUrl} size="lg" tone="teacher" />
        <div>
          <p className="truncate font-medium text-ink">{displayName}</p>
          <RoleBadge role={role} />
        </div>
      </div>
      <Group id="teacher_profile_information" title={t(".title")} total={5} revealLimit={5}>
        <Row title={t(".photo")} {...photo} {...opens("/profile/photo/edit")} />
        <Row title={t(".name")} detail={displayName} value={t(".edit")} ariaLabel={t(".edit_name")} {...opens("/profile/name/edit")} />
        <Row
          title={t(".contact")}
          detail={groupedContact}
          value={t(".change")}
          ariaLabel={t(".edit_contact")}
          {...opens("/profile/contact/edit")}
        />
        <Row
          id="profile_materials"
          title={t(".materials", { count: materialNames.length })}
          detail={toSentence(materialNames) || t(".missing")}
        />
        <Row title={t(".registered_on")} detail={l(registeredOn, "long")} />
      </Group>
    </div>
  )
}
