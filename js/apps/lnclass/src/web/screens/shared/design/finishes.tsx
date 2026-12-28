import { useRouterState } from "@tanstack/react-router"
import { useState } from "react"
import communication from "#i18n/generated/communication/messages.ts"
import design from "#i18n/generated/design/index.ts"
import layouts from "#i18n/generated/shared/layouts.ts"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { AnnouncementIllustration, ILLUSTRATION_KEYS } from "#web/components/announcement-illustration.tsx"
import { Autosubmit } from "#web/components/autosubmit.tsx"
import { RoleBadge } from "#web/components/badge.tsx"
import { CopyButton, DownloadButton, PrintButton } from "#web/components/browser-buttons.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Example, Section } from "#web/components/design.tsx"
import { type Choice, Field } from "#web/components/field.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { BackLink, PageHeader } from "#web/components/page-header.tsx"
import { RevealMore, useReveal } from "#web/components/reveal.tsx"
import { SearchButton, SearchForm, SearchResults } from "#web/components/search-form.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { composeTitle } from "#web/lib/page-title.ts"
import { ROLES } from "#web/lib/shell.ts"

const t = scope(design, "design.index")
const f = scope(design, "design.frame")
const s = scope(layouts, "shared")
const roles = scope(navigation, "shared.roles")
const ROWS = design.design.index.finishes.reveal.rows
const SUBJECTS = design.design.frame.search.items
const CYCLES: Choice[] = Object.entries(design.design.frame.search.cycles).map(([value, label]) => [label, value])
const BACK = { label: t(".finishes.back.link"), href: "/design#finishes" }
const plain = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

function CodeForm() {
  const [code, setCode] = useState<string | null>(null)
  const received = ({ code }: { code: string }) => {
    setCode(code)
    return false
  }
  return (
    <>
      <ActionForm<{ code: string }> action="/design/frame" className="max-w-form space-y-3" onSuccess={received}>
        <Autosubmit pattern={/^\d{6}$/}>
          <Field
            name="code"
            label={t(".finishes.autosubmit.code")}
            hint={s(".autosubmit.hint_second_factor")}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            pattern="\d{6}"
          />
        </Autosubmit>
        <Button type="submit" variant="secondary" size="sm">
          {t(".finishes.autosubmit.submit")}
        </Button>
      </ActionForm>
      <div className="mt-3 block">{code && <p className="text-sm font-medium text-success">{f(".autosubmit.received", { code })}</p>}</div>
    </>
  )
}

function SubjectSearch() {
  const search = new URLSearchParams(useRouterState({ select: ({ location }) => location.searchStr }))
  const [query, cycle] = [plain(search.get("q") ?? ""), search.get("cycle") ?? ""]
  const items = SUBJECTS.filter((item) => plain(item.name).includes(query) && ["", item.cycle].includes(cycle))
  return (
    <>
      <SearchForm action="/design" role="search" aria-label={t(".finishes.search.label")} className="mb-4 grid gap-3 sm:grid-cols-2">
        <Field name="q" as="search" label={t(".finishes.search.label")} autoComplete="off" defaultValue={search.get("q") ?? ""} />
        <Field
          name="cycle"
          as="select"
          label={t(".finishes.search.cycle")}
          choices={CYCLES}
          prompt={t(".finishes.search.all")}
          defaultValue={cycle}
        />
        <SearchButton variant="secondary" size="sm">
          {t(".finishes.search.submit")}
        </SearchButton>
      </SearchForm>
      <SearchResults className="block">
        <p aria-live="polite" className="mb-3 text-sm text-mute">
          {f(".search.count", { count: items.length })}
        </p>
        {items.length === 0 ? (
          <EmptyState title={f(".search.empty")} icon="magnifying-glass" />
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.name} className="rounded-ln border border-line bg-white px-4 py-3 text-sm">
                {item.name}
              </li>
            ))}
          </ul>
        )}
      </SearchResults>
    </>
  )
}

function Revealed() {
  const reveal = useReveal(ROWS.length)
  return (
    <div id="design-reveal" className="max-w-form">
      <ul ref={reveal.ref} className="divide-y divide-line">
        {ROWS.map((row, index) => (
          <li key={row} className="py-2 text-sm" {...reveal.item(index)}>
            {row}
          </li>
        ))}
      </ul>
      <RevealMore reveal={reveal} />
    </div>
  )
}

const FinishesSection = () => (
  <Section
    id="finishes"
    title={t(".sections.finishes")}
    api="<Shell title> · <BackLink label href /> · <PageHeader title subtitle back /> · <InfoTip label> · <CopyButton text copied /> · <DownloadButton /> · <PrintButton /> · <Autosubmit pattern> · <SearchForm action> · useReveal(total), <RevealMore />"
  >
    <p className="max-w-2xl text-mute">{t(".finishes.intro")}</p>
    <div className="grid gap-8 md:grid-cols-2">
      <Example name="finish-title" label={t(".finishes.title.label")}>
        <p className="text-sm">
          <code className="rounded-sm bg-mist px-1.5 py-0.5 font-mono">{composeTitle(t(".page_title"), null)}</code>
        </p>
      </Example>
      <Example name="finish-back" label={t(".finishes.back.label")}>
        <BackLink {...BACK} />
        <Card>
          <PageHeader title={t(".finishes.back.title")} subtitle={t(".finishes.back.subtitle")} back={BACK} />
        </Card>
      </Example>
      <Example name="finish-info-tip" label={t(".finishes.info_tip.example")}>
        <div className="text-sm font-medium">
          {t(".finishes.info_tip.label")} <InfoTip label={t(".finishes.info_tip.label")}>{t(".finishes.info_tip.text")}</InfoTip>
        </div>
      </Example>
      <Example name="finish-copy" label={t(".finishes.copy.example")}>
        <div className="flex flex-wrap items-center gap-3">
          <code className="rounded-sm bg-mist px-1.5 py-0.5 font-mono text-sm">{t(".finishes.copy.value")}</code>
          <CopyButton
            text={t(".finishes.copy.value")}
            copied={s(".clipboard.copied_link")}
            icon="link"
            aria-label={t(".finishes.copy.aria_label")}
          >
            {t(".finishes.copy.label")}
          </CopyButton>
        </div>
      </Example>
      <Example name="finish-download" label={t(".finishes.download.example")}>
        <div className="flex flex-wrap gap-3">
          <DownloadButton
            content={t(".finishes.download.content")}
            filename="lnclass-codes-de-demonstration.txt"
            saved={t(".finishes.download.saved")}
          >
            {t(".finishes.download.save")}
          </DownloadButton>
          <PrintButton variant="secondary" size="sm">
            {t(".finishes.download.print")}
          </PrintButton>
        </div>
      </Example>
      <Example name="finish-autosubmit" label={t(".finishes.autosubmit.example")}>
        <CodeForm />
      </Example>
      <Example name="finish-search" label={t(".finishes.search.example")}>
        <SubjectSearch />
      </Example>
      <Example name="finish-reveal" label={t(".finishes.reveal.example")}>
        <Revealed />
      </Example>
      <Example name="finish-focus" label={t(".finishes.focus.example")}>
        <p className="mb-3 text-sm text-mute">{t(".finishes.focus.intro")}</p>
        <Modal
          title={t(".finishes.focus.title")}
          id="design-confirm"
          size="sm"
          trigger={t(".finishes.focus.open")}
          triggerVariant="danger"
          footer={
            <>
              <ModalClose variant="secondary">{t(".finishes.focus.cancel")}</ModalClose>
              <ModalClose variant="danger">{t(".finishes.focus.confirm")}</ModalClose>
            </>
          }
        >
          <p className="text-mute">{t(".finishes.focus.body")}</p>
        </Modal>
      </Example>
    </div>
  </Section>
)

const Illustrations = () => (
  <Section
    id="announcement_illustrations"
    title={t(".sections.announcement_illustrations")}
    api='<AnnouncementIllustration of="info" className="size-16" /> · ILLUSTRATION_KEYS'
  >
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {ILLUSTRATION_KEYS.map((key) => (
        <li key={key} data-illustration={key} className="flex flex-col items-center gap-2 rounded-ln bg-brand-soft p-4 text-school">
          <AnnouncementIllustration of={key} className="size-16" />
          <p className="text-sm font-medium">{communication.communication.illustrations[key]}</p>
          <p className="font-mono text-2xs text-school/80">{key}</p>
        </li>
      ))}
    </ul>
  </Section>
)

const Shells = () => (
  <Section id="shell" title={t(".sections.shell")}>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {ROLES.map((role) => (
        <Card
          key={role}
          title={roles(`.${role}`)}
          subtitle={t(".shell.preview")}
          icon="squares-2x2"
          href={`/design/shell/${role}`}
          heading="h3"
        >
          <RoleBadge role={role} size="sm" />
        </Card>
      ))}
    </div>
  </Section>
)

export const Finishes = () => (
  <>
    <FinishesSection />
    <Illustrations />
    <Shells />
  </>
)
