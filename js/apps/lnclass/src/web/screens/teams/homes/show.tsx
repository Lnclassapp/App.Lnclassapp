import type { ReactNode } from "react"
import type { HomeFollowUpsModel } from "#contracts/teams/crm/home-follow-ups.ts"
import type { TeamHomeModel, TeamInboxItem } from "#contracts/teams/homes.ts"
import studyRooms from "#i18n/generated/study_room_activity.ts"
import home from "#i18n/generated/teams/cockpit/home.ts"
import homes from "#i18n/generated/teams/homes.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Lazy } from "#web/components/lazy.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { LoadingState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { firstName } from "#web/lib/shell.ts"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { cockpitNumber } from "../cockpit-helper.ts"
import { HomeFollowUps } from "../crm/home-follow-ups/show.tsx"
import { teamHomeDate, teamPulseChange, teamPulseDays } from "../team-home-helper.ts"
import { ArchivedStaff } from "./archived-staff.tsx"
import { InboxItem } from "./inbox-item.tsx"

const tPage = scope(homes, "teams.homes.show")
const t = scope(home, "teams.homes.show")
const tRooms = scope(studyRooms, "study_rooms")

const FIGURE = "block rounded-card border border-line bg-white p-3 sm:p-4"

/** Accueil de l'équipe : recherche, « À traiter », pouls de la semaine et trois chiffres, relances, directions retirées, « Créer », « Plus d'outils ». */
export function TeamHome(model: TeamHomeModel) {
  const { today, inbox, pulse, figures, archivedStaff } = model
  return (
    <Shell title={tPage(".page_title")}>
      <PageHeader title={tPage(".greeting", { name: firstName(useShellUser()) })} subtitle={teamHomeDate(today)} />
      {/* Pas d'index global : trois liens vers les recherches qui existent. */}
      <nav id="team_home_search" aria-labelledby="team_home_search_title" className="mb-5">
        <h2 id="team_home_search_title" className="mb-2 text-sm font-medium text-mute">
          {t(".search.title")}
        </h2>
        <div className="flex flex-wrap gap-3">
          <Button href="/teams/accounts" variant="secondary" icon="magnifying-glass">
            {t(".search.accounts")}
          </Button>
          <Button href="/teams/schools" variant="secondary" icon="magnifying-glass">
            {t(".search.schools")}
          </Button>
          <Button href="/courses" variant="secondary" icon="magnifying-glass">
            {t(".search.courses")}
          </Button>
        </div>
      </nav>

      <Inbox {...inbox} />

      <section id="team_home_pulse" aria-labelledby="team_home_pulse_title" className="mb-5">
        <h2 id="team_home_pulse_title" className="mb-3 font-display text-lg font-medium">
          {t(".pulse.title")}
        </h2>
        <Card href="/teams/dashboard" id="team_home_pulse_card">
          <p className="text-sm text-mute">{t(".pulse.label", { days: teamPulseDays(today) })}</p>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span data-value="" className="font-display text-4xl tabular-nums text-ink">
              {cockpitNumber(pulse.learners)}
            </span>
            <span data-change="" className="text-sm font-medium tabular-nums text-ink">
              {`${teamPulseChange(pulse.change)} `}
              <span className="font-normal text-mute">{t(pulse.change === null ? ".pulse.no_comparison" : ".pulse.same_day")}</span>
            </span>
          </div>
          <p className="mt-3 text-sm font-medium text-brand-strong">{t(".pulse.open")}</p>
        </Card>
        <div id="team_home_figures" className="mt-3 grid grid-cols-3 gap-3">
          <div data-figure="signups" className={FIGURE}>
            <Figure label={t(".figures.signups")} value={figures.signups} />
          </div>
          <div data-figure="teachers" className={FIGURE}>
            <Figure label={t(".figures.teachers")} value={figures.activeTeachers} />
          </div>
          <A href="/teams/dashboard/school_health" data-figure="at_risk" className={`${FIGURE} ui-card-link`}>
            <Figure label={t(".figures.at_risk")} value={figures.atRisk} />
          </A>
        </div>
      </section>

      {/* La carte « À relancer » se lit après la page : l'accueil ne paie pas le calcul. */}
      {model.canManageCrm && (
        <div className="mb-5">
          <Lazy<HomeFollowUpsModel>
            path="/teams/home-follow-ups"
            id="team_home_follow_ups"
            loading={<LoadingState variant="skeleton" lines={2} />}
          >
            {(followUps) => <HomeFollowUps {...followUps} />}
          </Lazy>
        </div>
      )}
      {archivedStaff.shown.length > 0 && <ArchivedStaff {...archivedStaff} />}

      <nav id="team_home_create" aria-labelledby="team_home_create_title" className="mb-5">
        <h2 id="team_home_create_title" className="mb-3 font-display text-lg font-medium">
          {t(".create.title")}
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <ModalLink href="/teams/courses/new" className="ui-button ui-button-secondary ui-button-md">
            <Icon name="plus" size="md" />
            {t(".create.new_course")}
          </ModalLink>
          <Button href="/teams/imports" variant="secondary" icon="arrow-up-tray">
            {t(".create.import")}
          </Button>
          <Button href="/announcements/new" variant="secondary" icon="megaphone">
            {t(".create.announcement")}
          </Button>
        </div>
      </nav>

      {/* Les accès qui n'ont pas de place dans la navigation. */}
      <nav id="team_home_more" aria-labelledby="team_home_more_title" className="mb-5">
        <h2 id="team_home_more_title" className="mb-2 text-sm font-medium text-mute">
          {t(".more.title")}
        </h2>
        <div className="flex flex-wrap gap-3">
          <Button href="/teams/revision-campaigns" variant="ghost" size="sm" icon="link">
            {t(".more.revision_campaigns")}
          </Button>
          <Button href="/teams/study-room-reports" variant="ghost" size="sm" icon="flag">
            {tRooms(".reports")}
          </Button>
          {model.canManageBlog && (
            <Button href="/teams/blog" variant="ghost" size="sm" icon="newspaper" id="team_home_blog_shortcut">
              {t(".more.blog")}
            </Button>
          )}
          {model.canInvite && (
            <ModalLink href="/teams/invitations/new" className="ui-button ui-button-ghost ui-button-sm">
              <Icon name="user-plus" size="sm" />
              {t(".more.invite")}
            </ModalLink>
          )}
        </div>
      </nav>
    </Shell>
  )
}

const Figure = ({ label, value }: { label: ReactNode; value: number | null }) => (
  <>
    <p className="text-xs text-mute sm:text-sm">{label}</p>
    <p data-value="" className="mt-1 font-display text-2xl tabular-nums text-ink sm:text-3xl">
      {cockpitNumber(value)}
    </p>
  </>
)

const InboxList = ({ items }: { items: readonly TeamInboxItem[] }) => (
  <ul className="divide-y divide-line">
    {items.map((item, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: un établissement peut porter plusieurs demandes, la référence n'est pas unique
      <InboxItem key={index} item={item} />
    ))}
  </ul>
)

/** Du plus ancien au plus récent, trois lignes puis « Voir plus (n) » ; vide : « Rien à traiter » et un seul lien, vers le Cockpit. */
function Inbox({ shown, folded, capped }: TeamHomeModel["inbox"]) {
  const count = shown.length + folded.length
  const title = count === 0 ? t(".inbox.title") : t(capped ? ".inbox.title_count_capped" : ".inbox.title_count", { count })
  return (
    <Card title={title} id="team_home_inbox" className="mb-5">
      {count === 0 ? (
        <div id="team_home_inbox_empty" className="flex flex-col items-start gap-3">
          <p className="font-display text-lg font-medium text-ink">{t(".inbox.empty")}</p>
          <p className="text-sm text-mute">{t(".inbox.empty_hint")}</p>
          <Button href="/teams/dashboard" variant="secondary" icon="chart-bar">
            {t(".inbox.cockpit")}
          </Button>
        </div>
      ) : (
        <>
          <InboxList items={shown} />
          {folded.length > 0 && (
            <details id="team_home_inbox_more" className="border-t border-line">
              <summary className="flex min-h-tap cursor-pointer items-center text-sm font-medium text-brand-strong">
                {t(capped ? ".inbox.more_capped" : ".inbox.more", { count: folded.length })}
              </summary>
              <InboxList items={folded} />
            </details>
          )}
        </>
      )}
    </Card>
  )
}
