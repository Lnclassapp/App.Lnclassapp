import type { AlertModel } from "#contracts/school-admin/classrooms.ts"
import classrooms from "#i18n/generated/school_admin/classrooms.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"

const t = scope(classrooms, "school_admin.classrooms.watch")
const SCHOOL = "/school-admin/school"

/** Le geste d'une alerte : une classe seule mène à sa page ; plusieurs classes inactives, au niveau de la première. */
function linkOf({ kind, count, lead }: AlertModel): { label: string; href: string } | null {
  if (kind === "inactive") return { label: t(".links.school"), href: SCHOOL }
  if (kind === "without_teacher") return { label: t(".links.invite"), href: `${SCHOOL}#school_link` }
  if (lead === null) return null
  return kind === "idle_classrooms" && count !== 1
    ? { label: t(".links.level"), href: `/school-admin/levels/${lead.levelSlug}` }
    : { label: t(".links.classroom"), href: `/school-admin/classrooms/${lead.publicId}` }
}

/** « À surveiller » : l'ambre pour la seule inactivité ; absente sans alerte, jamais « Rien à signaler ». */
export function Watch({ alerts }: { alerts: AlertModel[] }) {
  if (alerts.length === 0) return null
  return (
    <section id="direction_home_watch" aria-labelledby="direction_home_watch_title">
      <h2 id="direction_home_watch_title" className="px-4 pb-2 text-sm font-medium text-mute">
        {t(".title")}
      </h2>
      <ul className="overflow-hidden rounded-card bg-white py-1">
        {alerts.map((alert) => {
          const { kind, others, count } = alert
          const names = others === 0 ? toSentence(alert.names) : t(".alerts.names_more", { names: alert.names.join(", "), count: others })
          const idle = kind === "idle_classrooms"
          const link = linkOf(alert)
          return (
            <li key={kind} id={`alert_${kind}`} className="flex items-start gap-3 px-4 py-2.5 text-base text-ink">
              <Icon
                name={idle ? "exclamation-triangle" : "information-circle"}
                variant="mini"
                size="sm"
                className={cx("mt-1", idle ? "text-warning" : "text-mute")}
              />
              <span className="min-w-0 flex-1">
                {t(`.alerts.${kind}`, { count, names })}{" "}
                {link && (
                  <A
                    href={link.href}
                    className="inline-flex w-fit min-h-tap items-center gap-1 font-medium text-brand-strong focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    {link.label}
                  </A>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
