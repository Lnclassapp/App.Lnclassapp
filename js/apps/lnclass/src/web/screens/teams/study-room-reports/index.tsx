import type { StudyRoomReportsModel } from "#contracts/teams/study-room-reports.ts"
import texts from "#i18n/generated/study_room_activity.ts"
import { scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"

const t = scope(texts, "study_rooms")
const OPERATIONS = [
  { operation: "hide", label: t(".hide") },
  { operation: "dismiss", label: t(".dismiss") },
]

/** Les messages signalés des salles de révision, à retirer ou à classer. */
export const StudyRoomReports = ({ posts }: StudyRoomReportsModel) => (
  <Shell title={t(".reports")}>
    <PageHeader title={t(".reports")} back={{ label: t(".back_to_team"), href: "/teams" }} />
    {posts.length === 0 && <p className="text-mute">{t(".no_reports")}</p>}
    <ul className="space-y-3">
      {posts.map(({ publicId, author, room, body }) => (
        <li key={publicId} className="space-y-2 rounded-card border border-line p-4">
          <p className="font-medium">
            {author} · {room}
          </p>
          <p className="break-words whitespace-pre-wrap">{body}</p>
          <div className="flex flex-wrap gap-3">
            {OPERATIONS.map(({ operation, label }) => (
              <ButtonTo
                key={operation}
                action={`/teams/study-room-reports/${publicId}`}
                method="patch"
                body={{ operation }}
                className="min-h-tap text-brand-strong underline"
              >
                {label}
              </ButtonTo>
            ))}
          </div>
        </li>
      ))}
    </ul>
  </Shell>
)
