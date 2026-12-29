import { UserInterview } from "@lnclass/domain/analytics/entities/user-interview"
import type { InterviewConflict } from "#contracts/teams/cockpit/user-interviews.ts"
import type { UserSheetModel } from "#contracts/teams/cockpit/users.ts"
import users from "#i18n/generated/teams/cockpit/users.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { cx } from "#web/lib/cx.ts"
import { userClock, userInterviewState, userMomentDay, userPath } from "../users-helper.ts"

const t = scope(users, "teams.cockpit.users.interview")
const SUBMIT =
  "inline-flex min-h-tap items-center justify-center rounded-ln px-5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand"
const QUIET = cx(SUBMIT, "bg-mist text-ink hover:bg-line")

type InterviewProps = Pick<UserSheetModel, "usage" | "interview" | "editorName"> & {
  /** Un autre équipier a écrit entre-temps : la page prend sa fiche. */
  onConflict: (sheet: UserSheetModel) => void
}

export function Interview({ usage, interview, editorName, onConflict }: InterviewProps) {
  const { state = "none", updatedAt = null, notes = null } = interview ?? {}
  return (
    <section id="interview" aria-labelledby="interview-title" className="mb-5 rounded-card border border-line bg-white p-5">
      <h2 id="interview-title" className="text-base font-medium text-ink">
        {t(".title")}
      </h2>
      <p className="mt-2 text-sm text-ink">{userInterviewState(interview)}</p>
      {updatedAt && (
        <p className="text-xs text-mute">
          {t(".modified", { name: editorName ?? t(".someone"), date: userMomentDay(updatedAt), time: userClock(updatedAt) })}
        </p>
      )}
      <ActionForm
        action={`${userPath(usage.publicId)}/interview`}
        method="patch"
        className="mt-4"
        onFailure={({ status, data }) => {
          if (status === 409) onConflict((data as InterviewConflict).sheet)
        }}
      >
        {({ errors }) => (
          <>
            <input type="hidden" name="version" value={updatedAt ?? ""} />
            {errors.base && (
              <p id="interview-conflict" role="alert" className="mb-3 rounded-ln bg-mist p-3 text-sm text-danger">
                {errors.base[0]}
              </p>
            )}
            <label htmlFor="interview-notes" className="block text-xs font-medium text-mute">
              {t(".notes")}
            </label>
            {/* Une version nouvelle remplace la saisie ; un refus de saisie la garde. */}
            <textarea
              key={updatedAt}
              id="interview-notes"
              name="notes"
              rows={5}
              maxLength={UserInterview.MAX_NOTES}
              defaultValue={notes ?? ""}
              aria-invalid={errors.notes ? "true" : undefined}
              aria-describedby={errors.notes ? "interview-notes-error" : undefined}
              className="mt-1 w-full rounded-ln border border-line bg-white p-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-brand"
            />
            {errors.notes && (
              <p id="interview-notes-error" className="mt-1 text-sm text-danger">
                {errors.notes[0]}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-3">
              {state === "none" && (
                <button type="submit" name="step" value="contacted" className={QUIET}>
                  {t(".contacted")}
                </button>
              )}
              {state !== "interviewed" && (
                <button type="submit" name="step" value="interviewed" className={QUIET}>
                  {t(".interviewed")}
                </button>
              )}
              <button type="submit" name="step" value="notes" className={cx(SUBMIT, "bg-brand text-on-brand")}>
                {t(".save_notes")}
              </button>
            </div>
          </>
        )}
      </ActionForm>
    </section>
  )
}
