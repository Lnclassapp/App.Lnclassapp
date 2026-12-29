import texts from "#i18n/generated/study_room_activity.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { studyRoomTime } from "../study-room-helper.ts"
import { PostActions, type PostProps } from "./actions.tsx"

const t = scope(texts, "study_rooms")

/** Un message en bulle, les miens à droite ; un toucher découvre les actions. */
export function Bubble({ page, post }: PostProps) {
  const { publicId, author, body, at, own, replyTo, session } = post
  const quiet = own ? "text-on-brand/80" : "text-mute"
  const about = replyTo ? t(".reply_to_author", { name: replyTo.author }) : session && t(".reply_to_subject", { title: session.title })
  return (
    <li id={`post-${publicId}`} data-own={own || undefined} className={cx("flex", own && "justify-end")}>
      <details className="group max-w-4/5 min-w-0">
        <summary
          className={cx(
            "min-h-tap cursor-pointer list-none rounded-card px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden",
            own ? "rounded-br-sm bg-brand text-on-brand" : "rounded-bl-sm bg-white text-ink",
          )}
        >
          <span className={own ? "sr-only" : "block text-xs font-medium text-mute"}>{author}</span>
          {about && <span className={cx("block text-sm", quiet)}>{about}</span>}
          <span className="block break-words whitespace-pre-wrap">{body}</span>
          <time dateTime={at} className={cx("block text-xs", quiet)} suppressHydrationWarning>
            {studyRoomTime(at)}
          </time>
        </summary>
        <div className={cx("flex flex-wrap text-sm text-brand-strong", own && "justify-end")}>
          <PostActions page={page} post={post} canReport={page.canReport && !own} className="cursor-pointer px-3" />
        </div>
      </details>
    </li>
  )
}
