import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Field } from "#web/components/field.tsx"
import { cx } from "#web/lib/cx.ts"
import type { ActionOptions } from "#web/lib/use-action.ts"

const t = scope(studentHomes, "classroom.student_homes.no_classroom")
const LINK =
  "inline-flex min-h-tap items-center rounded-sm text-sm font-medium text-brand-strong hover:underline focus-visible:outline-2 focus-visible:outline-brand"

type Props = { archived: boolean; overlap: boolean } & Pick<ActionOptions<unknown>, "onFailure">

/** L'élève sans classe active (archivée, ou retiré) : le code, ou la liste des classes. */
export const ChooseClass = ({ archived, overlap, onFailure }: Props) => (
  <section
    id="student_choose_class"
    aria-labelledby="student_choose_class_title"
    className={cx("relative z-10 mx-5 space-y-3 rounded-card bg-white p-5 shadow-lift lg:mx-0", {
      "max-lg:-top-wave-card max-lg:-mb-wave-card": overlap,
    })}
  >
    <h2 id="student_choose_class_title" className="text-xl leading-snug font-medium text-ink">
      {t(".title")}
    </h2>
    <ActionForm
      action="/students/classroom"
      scope="student_classroom_choice"
      id="student-home-code-form"
      className="space-y-3"
      onFailure={onFailure}
    >
      <Field
        name="join_code"
        label={t(".code")}
        hint={t(".hint")}
        required
        maxLength={6}
        autoComplete="off"
        inputMode="text"
        autoCapitalize="characters"
        spellCheck={false}
        className="font-mono uppercase tracking-widest"
      />
      <Button type="submit" full iconEnd="arrow-right">
        {t(".submit")}
      </Button>
    </ActionForm>
    <div className="flex flex-col items-start">
      <A href="/students/classroom/new" id="student_choose_class_no_code" className={LINK}>
        {t(".no_code")}
      </A>
      {archived && (
        <A href="/students/archive" className={LINK}>
          {t(".archive")}
        </A>
      )}
    </div>
  </section>
)
