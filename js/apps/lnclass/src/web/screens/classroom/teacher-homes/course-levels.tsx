import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import referrals from "#i18n/generated/identity/referrals.ts"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { SubjectBubble } from "#web/components/subject-bubble.tsx"
import { whatsappUrl } from "#web/lib/share.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { levelTint, subjectIllustration } from "#web/lib/subjects.ts"
import { recordReferralShare } from "#web/screens/identity/referrals/share-actions.tsx"
import { courseLevelPastilles, levelCataloguePath, levelIcon, onlyMaterial } from "../teacher-home-helper.ts"

const t = scope(teacherHomes, "classroom.teacher_homes.course_levels")
const nav = scope(navigation, "shared.navigation")
const invitation = scope(referrals, "identity.referrals.invite")

/** Les bulles de « Cours » : un rond par niveau et série enseignés, puis « Révisions » (pilote), « Inviter » et « Plus » : 8 au plus. */
export function CourseLevels({ courseLevels, materials, invite }: Pick<TeacherHomeModel, "courseLevels" | "materials" | "invite">) {
  const { studyRoom } = useShell()
  const material = onlyMaterial(materials)
  const [shown, more] = courseLevelPastilles(courseLevels, { fixed: Number(studyRoom) + Number(invite !== null) })
  return (
    <>
      {courseLevels.length === 0 && (
        <p id="teacher_home_courses_empty" className="mb-4 text-sm text-mute">
          {t(".empty")}
        </p>
      )}
      {(courseLevels.length > 0 || invite || studyRoom) && (
        <nav id="teacher_home_course_levels" aria-label={t(".label")} className="rounded-card bg-white px-2 py-4">
          <ul className="grid grid-cols-4 gap-y-4 sm:grid-cols-6 lg:grid-cols-8">
            {shown.map(({ levelSlug, seriesSlug, label, shortLabel }, index) => {
              const id = ["course_level", levelSlug, seriesSlug].filter(Boolean).join("_")
              return (
                <li key={id}>
                  <SubjectBubble
                    label={label}
                    shortLabel={shortLabel}
                    icon={levelIcon(levelSlug)}
                    tint={levelTint(index)}
                    href={levelCataloguePath(levelSlug, seriesSlug, material?.slug ?? null)}
                    srSuffix={material ? t(".sr_level", { material: material.name }) : t(".sr_level_many")}
                    id={id}
                  />
                </li>
              )
            })}
            {studyRoom && (
              <li>
                <SubjectBubble
                  label={nav(".study_room_bubble")}
                  icon="light-bulb"
                  tint="bg-tint-yellow"
                  href="/salle-de-revision"
                  id="study_room_home_link"
                />
              </li>
            )}
            {invite && (
              <li>
                <SubjectBubble
                  label={t(".invite")}
                  href={whatsappUrl(invitation(".message", { school: invite.schoolName, link: invite.link }))}
                  illustration={subjectIllustration("invite")}
                  srSuffix={t(".invite_sr")}
                  id="course_level_invite"
                  link={{ target: "_blank", rel: "noopener", onClick: () => recordReferralShare("whatsapp") }}
                />
              </li>
            )}
            {more && (
              <li>
                <SubjectBubble
                  label={t(".more")}
                  shortLabel={t(".more")}
                  icon="ellipsis-horizontal"
                  tint="bg-tint-lavender"
                  href={levelCataloguePath(null, null, material?.slug ?? null)}
                  srSuffix={t(".more_sr")}
                  id="course_level_more"
                />
              </li>
            )}
          </ul>
        </nav>
      )}
    </>
  )
}
