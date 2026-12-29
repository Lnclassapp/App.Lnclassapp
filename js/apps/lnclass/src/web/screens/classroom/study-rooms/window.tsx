import components from "#i18n/generated/shared/components.ts"
import texts from "#i18n/generated/study_rooms.ts"
import { scope } from "#i18n/index.ts"
import { Frame } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { staysInWindow, type useStudyRoomWindow } from "../use-study-room-window.ts"

const t = scope(texts, "classroom.study_rooms.show")
const modal = scope(components, "components.modal")

export const STUDY_ROOM_WINDOW = "study_room_window_dialog"

/** `study_rooms/_window` : la fenêtre du milieu où s'ouvre une salle, sur ordinateur. Son `transform` y garde ce qui est en position fixe. */
export function StudyRoomWindow({ dialog, opened, loaded, follow, closed, leave }: ReturnType<typeof useStudyRoomWindow>) {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: au clavier, Échap ferme déjà la fenêtre
    <dialog
      id={STUDY_ROOM_WINDOW}
      ref={dialog}
      aria-label={t(".title")}
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
      onClose={(event) => event.target === event.currentTarget && closed()}
      className="m-auto h-5/6 w-full max-w-xl transform-gpu flex-col overflow-hidden rounded-sheet bg-mist p-0 text-ink shadow-pop backdrop:bg-ink/50 open:flex"
    >
      <div className="flex shrink-0 justify-end px-2 pt-2">
        <button type="button" onClick={() => dialog.current?.close()} aria-label={modal(".close")} className="ui-icon-button">
          <Icon name="x-mark" />
        </button>
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: le clic écouté est celui des liens de l'écran */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Entrée sur un lien est un clic */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6" onClickCapture={follow}>
        {opened && <Frame key={opened.key} src={opened.href} keeps={staysInWindow} onLoad={loaded} onClose={leave} />}
      </div>
    </dialog>
  )
}
