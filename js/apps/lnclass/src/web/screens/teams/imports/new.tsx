import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import { useState } from "react"
import type { ImportReportModel, ImportStartedReply, NewImportModel } from "#contracts/teams/imports.ts"
import imports from "#i18n/generated/teams/imports.ts"
import { numberWithDelimiter, scope, toSentence } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import type { Errors } from "#web/lib/api.ts"
import { cx } from "#web/lib/cx.ts"
import { useFrame } from "#web/lib/frame.ts"
import { useMaybeRouter } from "#web/lib/navigation-hooks.ts"
import { announceImport, importKindName } from "../imports-helper.ts"
import { fileSize, useImportFiles } from "../use-import-files.ts"
import { CourseTreeHelp } from "./kinds/course-tree.tsx"
import { DrenasHelp } from "./kinds/drenas.tsx"
import { SchoolsHelp } from "./kinds/schools.tsx"
import { ImportStatus } from "./status.tsx"

const t = scope(imports, "teams.imports.new")
const tracking = scope(imports, "teams.imports.create")
const pageTitles = scope(imports, "teams.imports.show.page_titles")
const FORM = "import-upload-form"
const MEGABYTE = 1024 * 1024

/** La fenêtre d'envoi d'un import ; une fois l'import lancé, elle laisse sa place au suivi du rapport. */
export function NewImport(props: NewImportModel) {
  const [started, setStarted] = useState<ImportReportModel | null>(null)
  const router = useMaybeRouter()
  const frame = useFrame()
  const follow = (reply: ImportStartedReply) => {
    setStarted(reply.import)
    ;(frame?.outer ?? router)?.clearCache()
    announceImport(reply.import)
    return false
  }
  return (
    <Shell title={t.dynamic(`.page_titles.${props.kind}`)}>
      {started ? <Tracking report={started} /> : <Upload {...props} onStarted={follow} />}
    </Shell>
  )
}

const Tracking = ({ report }: { report: ImportReportModel }) => (
  <Modal
    title={tracking(".tracking_title", { kind: importKindName(report.kind) })}
    id="import-tracking-modal"
    open
    documentTitle={pageTitles.dynamic(`.${report.kind}`)}
    footer={<ModalClose variant="secondary">{tracking(".close")}</ModalClose>}
  >
    <ImportStatus report={report} />
  </Modal>
)

function Upload({ kind, referential, drenas, onStarted }: NewImportModel & { onStarted: (reply: ImportStartedReply) => boolean }) {
  const { maxFiles, maxTotalBytes } = ImportKind.fetch(kind)
  const selection = useImportFiles({ maxFiles, maxTotalBytes, maxFileBytes: ImportKind.MAX_BYTES })
  // Refusé par le serveur, le champ revient vide, comme la page que Rails rend à nouveau.
  const refused = ({ errors }: { errors: Errors }) => {
    if (Object.keys(errors).length > 0) selection.forget()
  }
  return (
    <Modal
      title={t(".title", { kind: importKindName(kind) })}
      id="import-upload-modal"
      open
      documentTitle={t.dynamic(`.page_titles.${kind}`)}
      footer={
        <>
          <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
          <Button type="submit" form={FORM} icon="arrow-up-tray" disabled={selection.refusal !== null}>
            {t(".submit")}
          </Button>
        </>
      }
    >
      <ActionForm<ImportStartedReply>
        id={FORM}
        action="/teams/imports"
        scope="import"
        className="space-y-5"
        onSuccess={onStarted}
        onFailure={refused}
      >
        {({ errors }) => (
          <>
            <input type="hidden" name="import[kind]" value={kind} autoComplete="off" />
            <Refusal messages={[...(errors.kind ?? []), ...(errors.base ?? [])]} />
            <FilesField kind={kind} selection={selection} error={errors.files?.[0]} />
            {referential && <CourseTreeHelp referential={referential} />}
            {drenas && <SchoolsHelp drenas={drenas} />}
            {kind === "drenas" && <DrenasHelp />}
          </>
        )}
      </ActionForm>
    </Modal>
  )
}

const Refusal = ({ messages }: { messages: readonly string[] }) =>
  messages.length > 0 && (
    <div role="alert" className="flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
      <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
      <p>{toSentence(messages)}</p>
    </div>
  )

type FilesFieldProps = { kind: string; selection: ReturnType<typeof useImportFiles>; error: string | undefined }
/** Un fichier, ou plusieurs avec le résumé de la sélection : nombre, taille, noms, et la limite dépassée. */
function FilesField({ kind, selection, error }: FilesFieldProps) {
  const { hasMultipleFiles: multiple, maxFiles, maxTotalBytes, maxRoots } = ImportKind.fetch(kind)
  const limits = { megabytes: ImportKind.MAX_BYTES / MEGABYTE, roots: numberWithDelimiter(maxRoots) }
  const { files, refusal } = selection
  const described = ["import_io_hint", multiple && "import_files_summary", error && "import_io_error"].filter(Boolean).join(" ")
  // Un nouveau choix valable efface l'état refusé du champ ; le message du serveur, lui, reste jusqu'au prochain envoi.
  const invalid = refusal !== null || (error !== undefined && files.length === 0)
  return (
    <div className="space-y-1.5">
      <label htmlFor="import_files" className="block text-sm font-medium text-ink">
        {t(multiple ? ".files" : ".file")}
        <span className="text-error" aria-hidden="true">
          {" "}
          *
        </span>
      </label>
      <input
        key={selection.attempt}
        type="file"
        multiple={multiple}
        id="import_files"
        name="import[files][]"
        accept=".json,application/json"
        required
        onChange={multiple ? selection.choose : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={described}
        className={cx(
          "block w-full cursor-pointer rounded-ln border bg-white text-sm text-ink file:mr-4 file:min-h-tap file:cursor-pointer file:border-0 file:bg-mist file:px-4 file:font-medium",
          error ? "border-error" : "border-line",
        )}
      />
      <p id="import_io_hint" className="text-sm text-mute">
        {multiple ? t(".limits_multiple", { files: maxFiles, total: maxTotalBytes / MEGABYTE, ...limits }) : t(".limits", limits)}
      </p>
      {multiple && <Summary {...selection} />}
      {error && (
        <p id="import_io_error" className="flex items-center gap-1.5 text-sm font-medium text-error">
          <Icon name="exclamation-circle" variant="mini" size="sm" />
          {error}
        </p>
      )}
    </div>
  )
}

const Summary = ({ files, count, refusal }: ReturnType<typeof useImportFiles>) => (
  <div id="import_files_summary" aria-live="polite" className="space-y-2 text-sm">
    <p id="import_files_count" className="font-medium text-ink">
      {count}
    </p>
    <ul
      id="import_files_list"
      hidden={files.length === 0}
      className="max-h-40 divide-y divide-line overflow-y-auto rounded-ln border border-line bg-white"
    >
      {files.map((file, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: deux fichiers choisis peuvent porter le même nom
        <li key={index} className="flex items-baseline justify-between gap-3 px-3 py-1.5">
          <span className="truncate text-ink" title={file.name}>
            {file.name}
          </span>
          <span className="shrink-0 tabular-nums text-mute">{fileSize(file.size)}</span>
        </li>
      ))}
    </ul>
    <p id="import_files_error" role="alert" hidden={refusal === null} className="flex items-center gap-1.5 font-medium text-error">
      <Icon name="exclamation-circle" variant="mini" size="sm" />
      <span>{refusal}</span>
    </p>
  </div>
)
