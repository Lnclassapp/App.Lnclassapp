import type { StudyRoomAnswer, StudyRoomCopyModel } from "#contracts/classroom/study-room-copies.ts"
import texts from "#i18n/generated/study_room_composition.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { useShell } from "#web/lib/shell-context.tsx"
import { studyRoomDraftKey, studyRoomDuration, studyRoomSessionPath } from "../study-room-helper.ts"
import { useInShell } from "../study-room-invitations/unavailable.tsx"
import { StudyRoomScreen } from "../study-rooms/screen.tsx"
import { useStudyRoomCopy } from "../use-study-room-copy.ts"
import { CopyQuestion } from "./question.tsx"

const t = scope(texts, "classroom.study_room_copies.show")
const isPresent = (value: StudyRoomAnswer): boolean => (typeof value === "string" ? value.trim() !== "" : Object.keys(value).length > 0)

/** La composition : temps restant, progression, état d'enregistrement, puis une carte par question. */
export function StudyRoomCopy({ copy }: { copy: StudyRoomCopyModel }) {
  const { room, title, questions, answers, remaining, revision, publicId } = copy
  const { offlineKey } = useShell()
  const shell = useInShell() && room.kind !== "invite"
  const sessionPath = studyRoomSessionPath(room, publicId)
  const path = `${sessionPath}/copie`
  const { form, status, reminder, left, done, ...sync } = useStudyRoomCopy({
    path,
    sessionPath,
    storageKey: studyRoomDraftKey(publicId, offlineKey),
    remaining,
    revision,
    done: Object.values(answers).filter(isPresent).length,
  })
  return (
    <StudyRoomScreen title={title} subtitle={room.name} backHref={sessionPath} shell={shell}>
      <div className="space-y-4">
        <div id="study_room_composition_bar" className="sticky top-0 z-20 space-y-1 bg-mist py-2">
          <div className="flex items-center justify-between gap-3 rounded-card bg-brand p-4 text-on-brand">
            <p className="text-base font-medium">
              {t.rich(".remaining_html", {
                time: (
                  <span id="study_room_timer" className="tabular-nums">
                    {studyRoomDuration(left)}
                  </span>
                ),
              })}
            </p>
            <p id="study_room_progress" className="text-sm">
              {t(".progress", { done, total: questions.length })}
            </p>
          </div>
          <p id="study_room_save_status" role="status" aria-live="polite" className="min-h-6 px-1 text-sm text-mute">
            {status}
          </p>
          <div
            id="study_room_reminder"
            role="status"
            hidden={reminder === null}
            className="flex items-center justify-between gap-3 rounded-card bg-tint-yellow p-4 text-ink"
          >
            <p className="text-base">{reminder}</p>
            <button type="button" onClick={sync.dismissReminder} aria-label={t(".reminder_dismiss")} className="ui-icon-button">
              <Icon name="x-mark" />
            </button>
          </div>
        </div>
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: Entrée sur un lien est un clic */}
        <form
          ref={form}
          id="study_room_copy_form"
          aria-label={t(".form_label")}
          action={path}
          method="post"
          onInput={sync.changed}
          onChange={sync.changed}
          onSubmit={(event) => {
            event.preventDefault()
            sync.saveNow()
          }}
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest("a[href]")) sync.allowLeave()
          }}
          className="space-y-4"
        >
          {questions.map((question) => (
            <CopyQuestion key={question.key} question={question} value={answers[question.key]} />
          ))}
          <Button type="submit" full>
            {t(".save")}
          </Button>
        </form>
      </div>
    </StudyRoomScreen>
  )
}
