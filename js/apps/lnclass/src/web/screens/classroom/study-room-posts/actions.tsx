import type { StudyRoomPostModel, StudyRoomPostsModel } from "#contracts/classroom/study-room-posts.ts"
import texts from "#i18n/generated/study_room_activity.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ButtonTo } from "#web/components/action-form.tsx"
import { cx } from "#web/lib/cx.ts"
import { studyRoomPath } from "../study-room-helper.ts"

const t = scope(texts, "study_rooms")

export type PostProps = { page: StudyRoomPostsModel; post: StudyRoomPostModel }
type Props = PostProps & { canReport: boolean; className?: string }

/** Répondre, signaler, retirer, suspendre : seulement ce que la personne peut faire. */
export function PostActions({ page, post, canReport, className }: Props) {
  const { room, closed, muted, canModerate } = page
  const recre = `${studyRoomPath(room.kind, room.publicId)}/recre`
  const path = `${recre}/${post.publicId}`
  const button = cx("min-h-tap", className, "hover:underline")
  return (
    <>
      {!closed && !muted && (
        <A
          href={`${recre}?reply_to=${post.publicId}`}
          className={cx("inline-flex min-h-tap items-center", className && "px-3", "hover:underline")}
        >
          {t(".reply")}
        </A>
      )}
      {canReport && (
        <ButtonTo action={`${path}/signalement`} className={button}>
          {t(".report")}
        </ButtonTo>
      )}
      {canModerate && (
        <ButtonTo action={path} method="delete" confirm={t(".confirm_hide")} className={button}>
          {t(".hide")}
        </ButtonTo>
      )}
      {post.canMute && (
        <ButtonTo action={`${path}/suspension`} method="patch" className={button}>
          {t(".mute")}
        </ButtonTo>
      )}
    </>
  )
}
