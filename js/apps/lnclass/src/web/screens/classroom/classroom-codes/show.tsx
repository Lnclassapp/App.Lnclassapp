import type { ClassroomCodeModel } from "#contracts/classroom/classroom-codes.ts"
import classroomCodes from "#i18n/generated/classroom/classroom_codes.ts"
import { scope } from "#i18n/index.ts"

const t = scope(classroomCodes, "classroom.classroom_codes.show")

const Refusal = ({ id, className = "", children }: { id: string; className?: string; children: string }) => (
  <p id={id} role="alert" className={`${className} rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error`.trim()}>
    {children}
  </p>
)

/** L'aperçu d'un code de classe : trouvée, inconnue (archivée comprise, identique) ou trop de tentatives ; jamais un élève ni un enseignant. */
export const ClassroomCode = ({ failed, preview }: ClassroomCodeModel) => (
  <div id="classroom_code_preview" className="block" aria-live="polite">
    {failed ? (
      <Refusal id="classroom-code-rate-limited">{t(".rate_limited")}</Refusal>
    ) : preview ? (
      <>
        <div id="classroom-code-found" role="status" className="rounded-ln border border-brand/30 bg-brand-soft px-4 py-3">
          <p className="text-xs tracking-wider text-mute uppercase">{t(".label")}</p>
          <p className="font-medium text-ink">
            {preview.classroomName} · {preview.schoolLabel}
          </p>
          <p className="text-sm text-mute">{t(".level", { level: preview.levelName })}</p>
        </div>
        {preview.full && (
          <Refusal id="classroom-code-full" className="mt-2">
            {t(".full")}
          </Refusal>
        )}
      </>
    ) : (
      <Refusal id="classroom-code-unknown">{t(".unknown")}</Refusal>
    )}
  </div>
)
