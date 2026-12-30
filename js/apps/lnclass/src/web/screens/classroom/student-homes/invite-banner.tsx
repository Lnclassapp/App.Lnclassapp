import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { useDismissible } from "#web/lib/behaviours.ts"

const t = scope(studentHomes, "classroom.student_homes.invite_teacher")

/** « Ton enseignant n'est pas encore sur Lnclass ? » : fermée une fois, elle ne revient plus sur cet appareil. */
export function InviteBanner({ inviteHref }: { inviteHref: string }) {
  const { hidden, hide } = useDismissible("student-invite-teacher")
  return (
    <section
      id="student_invite_banner"
      aria-labelledby="student_invite_banner_title"
      hidden={hidden}
      className="relative flex items-center gap-3 rounded-card bg-brand-soft py-4 pr-12 pl-4"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-brand-strong" aria-hidden="true">
        <Icon name="user-plus" />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <h2 id="student_invite_banner_title" className="text-base leading-snug font-semibold text-ink">
          {t(".prompt")}
        </h2>
        <p className="text-sm text-mute">{t(".banner_hint")}</p>
        <Button
          href={inviteHref}
          size="sm"
          variant="secondary"
          target="_blank"
          rel="noopener"
          className="mt-1"
          aria-label={t(".action_label")}
        >
          {t(".banner_action")}
        </Button>
      </div>
      <button
        type="button"
        onClick={hide}
        aria-label={t(".banner_dismiss")}
        className="absolute top-0 right-0 grid size-tap cursor-pointer place-items-center rounded-full text-ink hover:bg-white/40 focus-visible:outline-2 focus-visible:outline-brand"
      >
        <Icon name="x-mark" size="sm" />
      </button>
    </section>
  )
}
