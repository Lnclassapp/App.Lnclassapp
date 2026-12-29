import type { StudyRoomPostsModel } from "#contracts/classroom/study-room-posts.ts"
import texts from "#i18n/generated/study_room_activity.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Icon } from "#web/components/icon.tsx"
import { studyRoomPath } from "../study-room-helper.ts"
import { type ComposerMode, useComposerMode } from "../use-composer-mode.ts"

const t = scope(texts, "study_rooms")
const feedback = scope(texts, "classroom.study_room_posts.feedback")
const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"

/** Le champ d'envoi, fixé en bas ; pendant une composition ou une suspension, un statut le remplace. */
export function Composer({ page }: { page: StudyRoomPostsModel }) {
  const { room, closed, muted, canAnnounce, replyTo, subject } = page
  const mode = useComposerMode(page, page.announcing)
  const { announcing } = mode
  const path = `${studyRoomPath(room.kind, room.publicId)}/recre`
  const placeholder = announcing ? t(".compose_announcement") : t(".compose_message")
  return (
    <div id="study_room_composer" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-mist pb-safe">
      <div className="mx-auto w-full max-w-180 space-y-2 px-5 py-3 lg:px-8">
        {muted || (closed && !canAnnounce) ? (
          <p role="status" className="py-2 text-center text-sm text-mute">
            {closed ? feedback(".closed") : feedback(".suspended")}
          </p>
        ) : (
          <>
            {closed ? (
              <p role="status" className="text-center text-sm text-mute">
                {feedback(".closed")}
              </p>
            ) : (
              (replyTo || subject) &&
              !announcing && (
                <p className="text-sm text-ink">
                  {replyTo ? t(".reply_to_author", { name: replyTo.author }) : t(".reply_to_subject", { title: subject?.title })}
                  <A href={path} className="ml-2 inline-flex min-h-tap items-center text-brand-strong underline">
                    {t(".cancel_reply")}
                  </A>
                </p>
              )
            )}
            {canAnnounce && (
              <p
                id="study_room_announce_banner"
                hidden={!announcing}
                className="flex items-center justify-between gap-2 text-sm font-medium text-brand-strong"
              >
                <span className="inline-flex items-center gap-2">
                  <Icon name="megaphone" size="sm" />
                  {t(".announcing")}
                </span>
                {!closed && (
                  <A
                    href={path}
                    onClick={mode.cancel}
                    className={`inline-flex min-h-tap items-center px-2 text-brand-strong underline ${FOCUS_RING}`}
                  >
                    {t(".cancel_announcement")}
                  </A>
                )}
              </p>
            )}
            <ActionForm action={path} className="flex items-end gap-2">
              {canAnnounce && !closed && !replyTo && !subject && <Menu path={path} mode={mode} />}
              <input type="hidden" name="post_kind" value={announcing ? "announcement" : "message"} />
              {replyTo && !announcing && <input type="hidden" name="reply_to" value={replyTo.publicId} />}
              {subject && !announcing && <input type="hidden" name="subject" value={subject.publicId} />}
              <label htmlFor="recreation-message" className="sr-only">
                {placeholder}
              </label>
              <textarea
                ref={mode.field}
                id="recreation-message"
                name="body"
                rows={1}
                maxLength={2000}
                required
                placeholder={placeholder}
                className="block min-h-tap min-w-0 flex-1 rounded-ln border-0 bg-line px-4 py-3 text-ink placeholder:text-mute"
              />
              <button
                type="submit"
                aria-label={announcing ? t(".send_announcement") : t(".send_message")}
                className={`grid size-tap shrink-0 cursor-pointer place-items-center rounded-full bg-brand text-on-brand ${FOCUS_RING}`}
              >
                <Icon name="paper-airplane" />
              </button>
            </ActionForm>
          </>
        )}
      </div>
    </div>
  )
}

/** Le menu « + » d'un professeur : passer le champ en mode annonce. */
const Menu = ({ path, mode }: { path: string; mode: ComposerMode }) => (
  <details
    ref={mode.menu}
    id="study_room_composer_menu"
    hidden={mode.announcing}
    onToggle={mode.sync}
    onKeyDown={(event) => {
      if (event.key === "Escape") mode.close()
    }}
    className="relative shrink-0"
  >
    {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: mêmes attributs que la vue Rails */}
    <summary
      ref={mode.button}
      aria-label={t(".composer_menu")}
      aria-expanded={mode.open}
      className={`grid size-tap cursor-pointer list-none place-items-center rounded-full bg-line text-ink marker:content-none ${FOCUS_RING} [&::-webkit-details-marker]:hidden`}
    >
      <Icon name="plus" />
    </summary>
    {/* biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: même liste que la vue Rails */}
    <ul role="menu" className="absolute bottom-full left-0 mb-2 w-56 rounded-card bg-white p-1 shadow-pop">
      <li role="none">
        <A
          href={`${path}?mode=announcement`}
          role="menuitem"
          onClick={mode.announce}
          className={`flex min-h-tap items-center gap-3 rounded-ln px-3 text-base text-ink hover:bg-line ${FOCUS_RING}`}
        >
          <Icon name="megaphone" />
          {t(".announcement_choice")}
        </A>
      </li>
    </ul>
  </details>
)
