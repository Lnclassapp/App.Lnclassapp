import design from "#i18n/generated/design/index.ts"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Avatar } from "#web/components/avatar.tsx"
import { Button } from "#web/components/button.tsx"
import { CheckboxGroup, RadioGroup } from "#web/components/choice-group.tsx"
import { Example, Section } from "#web/components/design.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { type Choice, Field } from "#web/components/field.tsx"
import { Lazy } from "#web/components/lazy.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Pagination } from "#web/components/pagination.tsx"
import { EmptyState, ErrorState, LoadingState } from "#web/components/states.tsx"
import { Tabs } from "#web/components/tabs.tsx"
import { Toast } from "#web/components/toasts.tsx"
import { Application } from "#web/layouts/application.tsx"
import type { ToastType } from "#web/lib/flash.ts"
import { FormContext } from "#web/lib/forms.ts"

const t = scope(design, "design.index")
const texts = design.design.index
const LEVELS: Choice[] = texts.fields.levels.map((level) => [level, level])
const CYCLES: Choice[] = texts.fields.cycles.map(({ label, value }) => [label, value])
const CLASSROOMS: Choice[] = texts.fields.classroom_choices.map(({ label, value }) => [label, value])
const TOASTS: readonly ToastType[] = ["success", "info", "warning", "error"]

const INVALID = {
  scope: "invalid_sample",
  values: { email: "awa@exemple" },
  errors: Object.fromEntries(Object.entries(texts.sample.errors).map(([field, message]) => [field, [message]])),
  pending: false,
  accepted: false,
  offline: false,
}

const Fields = () => (
  <Section
    id="fields"
    title={t(".sections.fields")}
    api="<ActionForm action method scope values> <Field name label as hint required choices prompt reveal autofocus /> · <RadioGroup name label choices columns /> · <CheckboxGroup … />"
  >
    <div className="grid gap-8 md:grid-cols-2">
      <Example name="field-valid" label={t(".fields.valid")}>
        <ActionForm action="/design/modal" scope="sample" values={{ cycle: "first" }} className="space-y-5">
          <Field name="name" label={t(".fields.name")} required placeholder={t(".fields.name_placeholder")} />
          <Field name="email" as="email" label={t(".fields.email")} hint={t(".fields.email_hint")} />
          <Field name="password" as="password" reveal label={t(".fields.password")} />
          <Field name="bio" as="textarea" label={t(".fields.bio")} />
          <Field name="level" as="select" label={t(".fields.level")} choices={LEVELS} prompt={t(".fields.level_prompt")} />
          <RadioGroup name="cycle" label={t(".fields.cycle")} required hint={t(".fields.cycle_hint")} choices={CYCLES} columns={2} />
          <Field name="terms" as="checkbox" label={t(".fields.terms")} />
        </ActionForm>
      </Example>
      <div data-autofocus-skip="">
        <Example name="field-invalid" label={t(".fields.invalid")}>
          <FormContext value={INVALID}>
            <form className="space-y-5">
              <Field name="name" label={t(".fields.name")} required />
              <Field name="email" as="email" label={t(".fields.email")} hint={t(".fields.email_hint")} />
              <Field name="level" as="select" label={t(".fields.level")} choices={LEVELS} prompt={t(".fields.level_prompt")} />
              <RadioGroup name="cycle" label={t(".fields.cycle")} required columns={1} choices={CYCLES} />
              <Field name="terms" as="checkbox" label={t(".fields.terms")} required />
              <Field name="bio" label={t(".fields.disabled")} disabled />
            </form>
          </FormContext>
        </Example>
      </div>
      <Example name="field-checkbox-group" label={t(".fields.checkbox_group")}>
        <ActionForm action="/design/frame" scope="design_announcement">
          <CheckboxGroup
            name="classrooms"
            label={t(".fields.classrooms")}
            required
            columns={3}
            hint={t(".fields.classrooms_hint")}
            choices={CLASSROOMS}
          />
        </ActionForm>
      </Example>
    </div>
  </Section>
)

const Modals = () => (
  <Section
    id="modal"
    title={t(".sections.modal")}
    api="<Modal title id size placement trigger triggerVariant triggerIcon triggerSize triggerFull open documentTitle footer /> · <ModalClose />"
  >
    <div className="flex flex-wrap gap-3" data-example="modal">
      <Modal
        title={t(".modal.title")}
        id="demo-modal"
        trigger={t(".modal.open")}
        triggerIcon="sparkles"
        footer={
          <>
            <ModalClose variant="secondary">{t(".modal.cancel")}</ModalClose>
            <ModalClose variant="primary">{t(".modal.confirm")}</ModalClose>
          </>
        }
      >
        <p className="text-mute">{t(".modal.body")}</p>
      </Modal>
      <Modal title={t(".modal.small_title")} id="demo-modal-small" size="sm" trigger={t(".modal.open_small")} triggerVariant="ghost">
        <p className="text-mute">{t(".modal.body")}</p>
      </Modal>
      <div className="w-full sm:w-72">
        <Modal
          title={t(".modal.entry_title")}
          id="demo-modal-entry"
          size="sm"
          trigger={t(".modal.open_entry")}
          triggerVariant="primary"
          triggerSize="lg"
          triggerFull
        >
          <p className="text-mute">{t(".modal.body")}</p>
        </Modal>
      </div>
    </div>
  </Section>
)

const Dropdowns = () => (
  <Section
    id="dropdown"
    title={t(".sections.dropdown")}
    api="<Dropdown label icon trigger align id fixed> <DropdownItem href icon method tone modal dialog onSelect /> </Dropdown>"
  >
    <div className="flex flex-wrap items-start gap-6" data-example="dropdown">
      <Dropdown label={t(".dropdown.label")} id="demo-menu" align="start">
        <DropdownItem href="/design#dropdown" icon="pencil-square">
          {t(".dropdown.edit")}
        </DropdownItem>
        <DropdownItem href="/design#dropdown" icon="document-duplicate">
          {t(".dropdown.duplicate")}
        </DropdownItem>
        <DropdownItem icon="sparkles">{t(".dropdown.unavailable")}</DropdownItem>
        <DropdownItem href="/design#dropdown" icon="trash" tone="danger">
          {t(".dropdown.delete")}
        </DropdownItem>
      </Dropdown>
      <Dropdown
        label={t(".dropdown.account")}
        id="demo-account-menu"
        align="start"
        trigger={
          <>
            <Avatar name={t(".avatars.name")} size="sm" />
            <span className="text-sm font-medium">{t(".avatars.name")}</span>
          </>
        }
      >
        <DropdownItem href="/design#dropdown" icon="user-circle">
          {navigation.shared.navigation.profile}
        </DropdownItem>
      </Dropdown>
    </div>
  </Section>
)

const TabsSection = () => (
  <Section id="tabs" title={t(".sections.tabs")} api="<Tabs id label selected tabs={[{ key, label, icon, content }]} />">
    <div data-example="tabs">
      <Tabs
        id="demo-tabs"
        label={t(".tabs.label")}
        tabs={[
          { key: "steering", label: t(".tabs.steering"), icon: "chart-bar", content: <p>{t(".tabs.steering_body")}</p> },
          { key: "community", label: t(".tabs.community"), icon: "user-group", content: <p>{t(".tabs.community_body")}</p> },
          { key: "academy", label: t(".tabs.academy"), icon: "academic-cap", content: <p>{t(".tabs.academy_body")}</p> },
        ]}
      />
    </div>
  </Section>
)

const Notifications = () => (
  <Section
    id="notifications"
    title={t(".sections.notifications")}
    api="<Toast message type title persistent action /> · toast(message, { type, action })"
  >
    <Example name="toast-types" label={t(".toasts.types")}>
      <div className="grid gap-3 md:grid-cols-2">
        {TOASTS.map((type) => (
          <Toast key={type} type={type} message={t(`.toasts.messages.${type}`)} persistent />
        ))}
      </div>
    </Example>
    <Example name="toast-action" label={t(".toasts.action.label")}>
      <div className="grid gap-3 md:grid-cols-2">
        <Toast
          type="info"
          title={t(".toasts.action.title")}
          message={t(".toasts.action.message")}
          persistent
          action={{ label: t(".toasts.action.undo"), href: "/design#notifications", method: "get" }}
        />
      </div>
    </Example>
    <Example name="toast-live" label={t(".toasts.live")}>
      <div className="flex flex-wrap gap-3">
        {TOASTS.map((type) => (
          <ActionForm key={type} action={`/design/toasts/${type}`}>
            <Button type="submit" variant="secondary" size="sm" data-stream={type}>
              {t(`.toasts.stream.${type}`)}
            </Button>
          </ActionForm>
        ))}
        <ActionForm action="/design/toasts/redirect">
          <Button type="submit" variant="ghost" size="sm" data-redirect="true">
            {t(".toasts.redirect")}
          </Button>
        </ActionForm>
      </div>
    </Example>
  </Section>
)

const Hotwire = () => (
  <Section
    id="hotwire"
    title={t(".sections.hotwire")}
    api="<Button href modal>, <ModalLink href> ouvrent l'écran d'une adresse en fenêtre · 422 { errors } → sous les champs · 200 { redirect?, flash? } · <Lazy path>"
  >
    <p className="max-w-2xl text-mute">{t(".hotwire.intro")}</p>
    <div className="grid gap-8 md:grid-cols-2">
      <Example name="crud-modal" label={t(".hotwire.modal")}>
        <Button href="/design/modal" modal variant="secondary" icon="plus">
          {t(".hotwire.open")}
        </Button>
      </Example>
      <Example name="crud-frame" label={t(".hotwire.frame")}>
        <Lazy path="/design/frame" className="block transition-opacity aria-busy:pointer-events-none aria-busy:opacity-50">
          {(_, reload) => (
            <EmptyState title={design.design.frame.title} description={design.design.frame.description} icon="inbox">
              <Button variant="secondary" icon="arrow-path" onClick={reload}>
                {design.design.frame.reload}
              </Button>
            </EmptyState>
          )}
        </Lazy>
      </Example>
    </div>
  </Section>
)

const States = () => (
  <Section
    id="states"
    title={t(".sections.states")}
    api="<EmptyState title description icon action /> · <ErrorState title message retryHref onRetry /> · <LoadingState label variant lines />"
  >
    <div className="grid gap-5 md:grid-cols-2">
      <Example name="empty-action" label={t(".states.empty_action")}>
        <EmptyState
          title={t(".states.empty_title")}
          description={t(".states.empty_description")}
          icon="building-library"
          action={{ label: t(".states.empty_cta"), href: "/design#states", icon: "plus" }}
        />
      </Example>
      <Example name="empty-block" label={t(".states.empty_block")}>
        <EmptyState title={t(".states.empty_title")}>
          <Button variant="secondary">{t(".states.empty_secondary")}</Button>
        </EmptyState>
      </Example>
      <Example name="error-retry" label={t(".states.error_retry")}>
        <ErrorState retryHref="/design#states" />
      </Example>
      <Example name="error-plain" label={t(".states.error_plain")}>
        <ErrorState title={t(".states.error_title")} message={t(".states.error_message")} />
      </Example>
      <Example name="loading-spinner" label={t(".states.loading_spinner")}>
        <LoadingState />
      </Example>
      <Example name="loading-skeleton" label={t(".states.loading_skeleton")}>
        <LoadingState variant="skeleton" lines={4} />
      </Example>
    </div>
  </Section>
)

const Paginations = () => (
  <Section id="pagination" title={t(".sections.pagination")} api="<Pagination page pages param />">
    {[1, 3, 5].map((page) => (
      <Example key={page} name={`pagination-${page}`} label={t(".pagination.page", { page })}>
        <Pagination page={page} pages={5} />
      </Example>
    ))}
  </Section>
)

export const Interactions = () => (
  <>
    <Fields />
    <Modals />
    <Dropdowns />
    <TabsSection />
    <Notifications />
    <Hotwire />
    <States />
    <Paginations />
  </>
)

/** `design/modal` : l'écran d'une adresse, en fenêtre ou en page. */
export function DesignModal() {
  const m = scope(design, "design.modal")
  return (
    <Application title={m(".title")}>
      <Modal
        open
        id="design-crud-modal"
        title={m(".title")}
        documentTitle={m(".title")}
        footer={
          <>
            <ModalClose variant="secondary">{m(".cancel")}</ModalClose>
            <Button type="submit" form="design-crud-form">
              {m(".submit")}
            </Button>
          </>
        }
      >
        <ActionForm id="design-crud-form" action="/design/modal" scope="sample" className="space-y-5">
          <Field name="name" label={m(".name")} required />
          <Field name="email" as="email" label={m(".email")} hint={m(".email_hint")} />
        </ActionForm>
      </Modal>
    </Application>
  )
}
