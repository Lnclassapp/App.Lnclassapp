import type { SelectableClassroom } from "#contracts/classroom/teaching-selections.ts"
import type { TeachingReply } from "#contracts/classroom/teachings.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"

type Props = { classroom: SelectableClassroom; onToggled: (reply: TeachingReply) => void }

/** La bascule d'une classe, déclarée ou non ; aucun message, et le focus reste sur le bouton (`keepOpen`). */
export function Toggle({ classroom: { publicId, name, declared }, onToggled }: Props) {
  const toggled = (reply: TeachingReply): false => {
    onToggled(reply)
    return false
  }
  return (
    <ButtonTo<TeachingReply>
      action={`/teachers/classrooms/${publicId}/teaching`}
      method={declared ? "delete" : "post"}
      form={{ id: `teaching_${publicId}`, className: "h-full" }}
      onSuccess={toggled}
      keepOpen
      aria-pressed={declared}
      className="flex h-full min-h-13 w-full cursor-pointer items-center justify-between gap-3 px-4 text-left font-medium text-ink transition hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
    >
      <span>{name}</span>
      <span
        className={cx(
          "flex size-6 shrink-0 items-center justify-center rounded-sm border text-on-brand transition",
          declared ? "border-brand bg-brand" : "border-2 border-mute bg-white",
        )}
      >
        {declared && <Icon name="check" variant="mini" size="sm" />}
      </span>
    </ButtonTo>
  )
}
