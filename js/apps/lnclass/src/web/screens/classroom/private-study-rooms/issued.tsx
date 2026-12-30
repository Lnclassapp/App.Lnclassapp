import type { IssuedInvitationModel } from "#contracts/classroom/private-study-rooms.ts"
import texts from "#i18n/generated/study_rooms.ts"
import { l, scope } from "#i18n/index.ts"
import { CopyButton } from "#web/components/browser-buttons.tsx"
import { StudyRoomScreen } from "../study-rooms/screen.tsx"

const t = scope(texts, "classroom.private_study_rooms.issued")

/** « Invitation créée » : le lien et le code, montrés cette seule fois. */
export const IssuedInvitation = ({ link, code, expiresAt, backHref }: IssuedInvitationModel & { backHref: string }) => (
  <StudyRoomScreen title={t(".title")} subtitle={t(".expires", { date: l(expiresAt.slice(0, 10)) })} backHref={backHref}>
    <section className="space-y-3 rounded-card bg-white p-4">
      <label htmlFor="study-room-invite-link" className="block text-sm font-medium text-mute">
        {t(".link")}
      </label>
      <input
        id="study-room-invite-link"
        type="text"
        value={link}
        readOnly
        className="block min-h-tap w-full rounded-ln border-0 bg-line px-3 text-ink"
      />
      <CopyButton text={link} copied={t(".copied")}>
        {t(".copy_link")}
      </CopyButton>
      {code !== null && (
        <>
          <p className="text-sm text-mute">
            {t(".code")}{" "}
            <code id="study-room-student-code" className="text-base font-medium text-ink">
              {code}
            </code>
          </p>
          <CopyButton text={code} copied={t(".copied")}>
            {t(".copy_code")}
          </CopyButton>
        </>
      )}
    </section>
  </StudyRoomScreen>
)
