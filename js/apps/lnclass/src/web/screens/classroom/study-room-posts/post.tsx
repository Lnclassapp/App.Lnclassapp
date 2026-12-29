import { useContext } from "react"
import texts from "#i18n/generated/study_room_activity.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Unfolded } from "#web/components/screens.tsx"
import { studyRoomSessionPath } from "../study-room-helper.ts"
import { PostActions, type PostProps } from "./actions.tsx"

const t = scope(texts, "study_rooms")

/** Une annonce, ligne plate de la carte. */
export function Post({ page, post, folded }: PostProps & { folded: boolean }) {
  const unfolded = useContext(Unfolded)
  const { publicId, author, body, at, replyTo, session } = post
  return (
    <li id={`post-${publicId}`} hidden={folded && !unfolded} className="space-y-1 px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <p className="text-sm font-medium text-ink">{author}</p>
        <time dateTime={at} className="text-xs text-mute">
          {l(at, "short")}
        </time>
      </div>
      {replyTo && (
        <a href={`#post-${replyTo.publicId}`} className="text-sm text-mute underline">
          {t(".reply_to_author", { name: replyTo.author })}
        </a>
      )}
      {session && (
        <A href={studyRoomSessionPath(page.room, session.publicId)} className="text-sm text-mute underline">
          {t(".reply_to_subject", { title: session.title })}
        </A>
      )}
      <p className="break-words whitespace-pre-wrap text-ink">{body}</p>
      <div className="flex flex-wrap gap-3 text-sm text-brand-strong">
        <PostActions page={page} post={post} canReport={page.canReport} />
      </div>
    </li>
  )
}
