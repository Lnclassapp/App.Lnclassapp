import { useEffect, useRef, useState } from "react"
import type { TeacherSchoolRow, TeacherSchoolsModel } from "#contracts/school/teacher-schools.ts"
import pendingAccounts from "#i18n/generated/identity/pending_accounts.ts"
import texts from "#i18n/generated/school/teacher_schools.ts"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { ErrorState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { flashOf } from "#web/lib/api.ts"
import { useFrame } from "#web/lib/frame.ts"
import { MAX_TEACHER_SCHOOLS } from "#web/lib/navigation.ts"
import { useRefusedScreen } from "../../identity/use-refused-screen.ts"
import { JoinFields } from "./join-fields.tsx"

const t = scope(texts, "school.teacher_schools.index")
const rateLimit = scope(pendingAccounts, "identity.pending_accounts.show.rate_limited")
const PATH = "/teachers/schools"

type Flash = ReturnType<typeof flashOf>

/** « Mes établissements », l'écran de retrait et d'ajout : une page au téléphone ; dès lg, dans le panneau « Mon compte ». */
export function TeacherSchools({ model: loaded }: { model: TeacherSchoolsModel }) {
  const panel = useFrame()
  const { model, version, onFailure } = useRefusedScreen(loaded)
  const [flash, setFlash] = useState<Flash>(null)
  const [cut, setCut] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const { schools, search, rateLimited, errors } = model
  const count = t(".count", { count: schools.length, max: MAX_TEACHER_SCHOOLS })
  const base = errors.base ?? []

  const left = (reply: unknown) => {
    setCut(false)
    setFlash(flashOf(reply))
    // La page sous le panneau montre aussi cet établissement.
    void panel?.outer.invalidate()
  }
  const failed = (result: Parameters<typeof onFailure>[0] & { status: number }) => {
    setFlash(null)
    setCut(result.status === 0)
    // Une confirmation restée ouverte cacherait le message.
    if (result.status === 0) for (const dialog of root.current?.querySelectorAll<HTMLDialogElement>("dialog[open]") ?? []) dialog.close()
    onFailure(result)
  }

  return (
    <Shell title={t(".page_title")}>
      <div ref={root} className="flex max-w-md flex-col gap-4">
        {/* Le panneau dit lui-même une coupure ; les notifications de la page restent derrière lui. */}
        {cut && !panel && <RequestFailed />}
        {flash && panel && <PanelFlash flash={flash} />}
        <div>
          <BackLink label={t(".back")} href="/teachers/menu" />
          <h1 className="font-display text-lg leading-tight font-medium text-ink">{t(".title")}</h1>
          {schools.length >= MAX_TEACHER_SCHOOLS ? (
            <>
              <p id="schools_limit" className="mt-1 text-sm text-mute">
                {count} {t(".full")}
              </p>
              {base.length > 0 && (
                <p id="schools_limit_error" role="alert" className="mt-2 flex items-center gap-1.5 text-sm font-medium text-error">
                  <Icon name="exclamation-circle" variant="mini" size="sm" />
                  {toSentence(base)}
                </p>
              )}
            </>
          ) : (
            <p className="mt-1 text-sm text-mute">{count}</p>
          )}
        </div>

        <section id="teacher_schools" aria-label={t(".title")}>
          <ul className="divide-y divide-line">
            {schools.map((school) => (
              <SchoolRow key={school.publicId} school={school} removable={schools.length > 1} onSuccess={left} onFailure={failed} />
            ))}
          </ul>
        </section>

        <p className="rounded-ln bg-mist p-4 text-sm text-mute">{t(".archived_note")}</p>

        {schools.length < MAX_TEACHER_SCHOOLS && (
          <Card id="add_school" padding="md">
            <h2 className="font-display text-lg font-medium text-ink">{t(".add_title")}</h2>
            <p className="mt-1 mb-4 text-sm text-mute">{t(".add_description")}</p>
            {rateLimited || search === null ? (
              <ErrorState title={rateLimit(".title")} message={rateLimit(".message")} />
            ) : (
              <JoinFields
                key={version}
                getUrl={PATH}
                postUrl={PATH}
                submitLabel={t(".join")}
                search={search}
                errors={errors}
                onFailure={failed}
                top
              />
            )}
          </Card>
        )}
      </div>
    </Shell>
  )
}

type SchoolRowProps = {
  school: TeacherSchoolRow
  /** Le dernier établissement ne se retire pas. */
  removable: boolean
  onSuccess: (reply: unknown) => void
  onFailure: (result: { status: number; data: unknown }) => void
}

function SchoolRow({ school: { publicId, name, sigle, current }, removable, onSuccess, onFailure }: SchoolRowProps) {
  const dialog = `leave-school-${publicId}`
  return (
    <li id={`teacher_school_${publicId}`} className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-ink">
          <span className="truncate" title={name}>
            {sigle || name}
          </span>
          {current && (
            <Badge size="sm" tone="brand">
              {t(".current")}
            </Badge>
          )}
        </p>
        {sigle && <p className="truncate text-sm text-mute">{name}</p>}
      </div>
      {removable && (
        <Modal
          title={t(".leave_title", { school: name })}
          id={dialog}
          size="sm"
          describedBy={`${dialog}-description`}
          trigger={
            <>
              {t(".leave")}
              <span className="sr-only"> {name}</span>
            </>
          }
          triggerSize="sm"
          footer={
            <>
              <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
              <Button type="submit" form={`${dialog}-form`} variant="danger">
                {t(".leave_confirm")}
              </Button>
            </>
          }
        >
          <p id={`${dialog}-description`} className="text-sm text-mute">
            {t(".leave_warning")}
          </p>
          <ActionForm action={`${PATH}/${publicId}`} method="delete" id={`${dialog}-form`} onSuccess={onSuccess} onFailure={onFailure} />
        </Modal>
      )}
    </li>
  )
}

const PanelFlash = ({ flash: { kind, message } }: { flash: NonNullable<Flash> }) => {
  const refused = kind === "alert"
  return (
    <p
      role={refused ? "alert" : "status"}
      className={`rounded-ln px-4 py-3 text-sm font-medium ${refused ? "bg-error-soft text-error" : "bg-success-soft text-success"}`}
    >
      {message}
    </p>
  )
}

function RequestFailed() {
  const message = useRef<HTMLParagraphElement>(null)
  useEffect(() => message.current?.scrollIntoView({ block: "nearest" }), [])
  return (
    <p ref={message} role="alert" className="rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
      {navigation.shared.navigation.account_panel.request_failed}
    </p>
  )
}
