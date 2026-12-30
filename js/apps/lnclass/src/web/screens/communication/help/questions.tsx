import help from "#i18n/generated/communication/help.ts"
import links from "#i18n/generated/communication/public_pages.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { publicPageLinks } from "#web/lib/public-pages.ts"
import { useShell } from "#web/lib/shell-context.tsx"

const t = scope(help, "communication.help.show")
const tp = scope(links, "communication.help.show")
const QUESTIONS = ["pin", "join", "change_classroom", "late", "grade", "badges", "mastery", "gaps", "retry", "profile"] as const

/** Les questions, repliées ; puis « Vos données », si une de ses pages est en ligne. */
export function Questions() {
  const dataLinks = publicPageLinks(useShell(), ["privacy", "terms"])
  return (
    <>
      <ul id="help_questions" className="-my-2 divide-y divide-line">
        {QUESTIONS.map((key) => (
          <li key={key}>
            <details id={`help_question_${key}`} className="group">
              <summary className="summary-plain flex min-h-tap cursor-pointer items-center justify-between gap-3 py-3 font-medium focus-visible:outline-2 focus-visible:outline-brand">
                {t(`.questions.${key}.question`)}
                <Icon name="chevron-down" size="sm" className="text-mute transition group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <p className="pb-4 text-sm text-mute">{t(`.questions.${key}.answer`)}</p>
            </details>
          </li>
        ))}
      </ul>
      {dataLinks.length > 0 && (
        <div id="help_your_data" className="mt-4 border-t border-line pt-4 text-sm text-mute">
          <p>{tp(".your_data")}</p>
          <p className="flex flex-wrap gap-x-5">
            {dataLinks.map(({ label, href }) => (
              <A
                key={href}
                href={href}
                className="inline-flex min-h-tap items-center underline underline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
              >
                {label}
              </A>
            ))}
          </p>
        </div>
      )}
    </>
  )
}
