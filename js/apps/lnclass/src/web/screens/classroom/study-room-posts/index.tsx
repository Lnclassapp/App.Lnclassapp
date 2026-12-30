import type { StudyRoomPostsModel } from "#contracts/classroom/study-room-posts.ts"
import texts from "#i18n/generated/study_room_activity.ts"
import { scope } from "#i18n/index.ts"
import { Group } from "#web/components/screens.tsx"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { Room } from "../study-rooms/room.tsx"
import { useScrollEnd } from "../use-scroll-end.ts"
import { Bubble } from "./bubble.tsx"
import { Composer } from "./composer.tsx"
import { Post } from "./post.tsx"

const t = scope(texts, "study_rooms")

/** L'onglet « Messages » : les annonces, la discussion du plus ancien au plus récent, le champ d'envoi. */
export function StudyRoomPosts({ page }: { page: StudyRoomPostsModel }) {
  const { room, announcements, messages } = page
  const end = useScrollEnd(page)
  return (
    <Room tab="messages" room={room} title={t(".tab_messages")} toastsBottom>
      {announcements.length > 0 && (
        <Group id="room-announcements" title={t(".announcements")} total={announcements.length}>
          {announcements.map((post, index) => (
            <Post key={post.publicId} page={page} post={post} folded={index >= REVEAL_LIMIT} />
          ))}
        </Group>
      )}
      {messages.length > 0 ? (
        <section id="room-messages" aria-label={t(".messages")}>
          <ul className="space-y-2">
            {messages.map((post) => (
              <Bubble key={post.publicId} page={page} post={post} />
            ))}
          </ul>
        </section>
      ) : (
        <p id="room-empty" className="py-6 text-center text-sm text-mute">
          {t(".no_messages_yet")}
        </p>
      )}
      <div ref={end} className="h-20" aria-hidden="true" />
      <Composer page={page} />
    </Room>
  )
}
