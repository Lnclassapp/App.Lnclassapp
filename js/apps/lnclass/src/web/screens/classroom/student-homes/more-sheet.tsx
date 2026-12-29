import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal } from "#web/components/modal.tsx"
import { cx } from "#web/lib/cx.ts"
import { studentMoreEntries } from "#web/lib/navigation.ts"
import { useShell } from "#web/lib/shell-context.tsx"

const t = scope(navigation, "shared.navigation.more")
const SHEET = "student_more_sheet"
const ROUND = "grid size-14 place-items-center rounded-full transition group-active:scale-95"

/** La case « Plus » de la grille et sa feuille basse. `tile` : la classe d'une tuile. */
export function MoreSheet({ tile }: { tile: string }) {
  const shell = useShell()
  return (
    <Modal
      title={t(".title")}
      id={SHEET}
      placement="phone_sheet"
      size="sm"
      opener={(open) => (
        <button
          type="button"
          id="student_more_button"
          className={`${tile} w-full cursor-pointer`}
          onClick={open}
          aria-haspopup="dialog"
          aria-controls={SHEET}
        >
          <span
            className="grid size-14 place-items-center rounded-full bg-line text-ink transition group-active:scale-95"
            aria-hidden="true"
          >
            <Icon name="squares-plus" />
          </span>
          <span className="break-words">{t(".title")}</span>
        </button>
      )}
    >
      <div className="min-h-sheet-quarter max-h-sheet-half overflow-y-auto pb-6">
        <ul className="grid grid-cols-4 gap-y-4">
          {studentMoreEntries(shell).map(({ key, href, icon, tint }) => (
            <li key={key}>
              <A href={href} id={`student_more_${key}`} className={`${tile} w-full`} top>
                <span className={cx(ROUND, tint)} aria-hidden="true">
                  <Icon name={icon} className="size-6 text-brand-strong" />
                </span>
                <span className="line-clamp-2 break-words text-sm text-ink">{t.dynamic(`.entries.${key}`)}</span>
              </A>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  )
}
