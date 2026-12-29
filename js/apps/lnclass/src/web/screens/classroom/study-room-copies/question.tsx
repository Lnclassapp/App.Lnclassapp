import type { ComponentProps, ReactNode } from "react"
import type { StudyRoomAnswer, StudyRoomChoice, StudyRoomQuestion } from "#contracts/classroom/study-room-copies.ts"
import texts from "#i18n/generated/study_room_composition.ts"
import { scope } from "#i18n/index.ts"
import { MathText } from "#web/components/rich-html.tsx"

const t = scope(texts, "classroom.study_room_copies.show")
export const STUDY_ROOM_FIELD = "block min-h-tap w-full rounded-ln border-0 bg-line px-4 py-3 text-base text-ink placeholder:text-mute"
const TICK = "size-5 shrink-0 accent-brand"

export const studyRoomQuestionNumber = (key: string): string => t(".question", { number: key.replaceAll("q", "") })

type Props = { question: StudyRoomQuestion; value: StudyRoomAnswer | undefined }
type Answer = {
  question: StudyRoomQuestion
  /** Le nom du champ : `answers[q1]`. */
  name: string
  id(part: string): string
  text: string
  list: readonly string[]
  byId: Readonly<Record<string, string>>
}

/** Une question du sujet figé, dans le champ de réponse de son format. */
export function CopyQuestion({ question, value }: Props) {
  const { key, statement, exercise, points, prompt } = question
  const isList = Array.isArray(value)
  const answer: Answer = {
    question,
    name: `answers[${key}]`,
    id: (part) => `study_room_${key}_${part}`,
    text: typeof value === "string" ? value : "",
    list: isList ? (value as readonly string[]) : typeof value === "string" ? [value] : [],
    byId: typeof value === "object" && !isList ? (value as Readonly<Record<string, string>>) : {},
  }
  return (
    <section
      id={`study_room_${key}`}
      data-question=""
      aria-labelledby={answer.id("prompt")}
      className="space-y-3 rounded-card bg-white p-4"
    >
      <QuestionStatement exercise={exercise} statement={statement} />
      <p className="text-sm text-mute">
        {studyRoomQuestionNumber(key)}
        {points !== null && ` · ${t(".points", { count: points === 1 ? 1 : 2, points })}`}
      </p>
      <MathText as="p" id={answer.id("prompt")} className="text-base font-medium break-words whitespace-pre-wrap text-ink" text={prompt} />
      {FIELDS[question.input](answer)}
    </section>
  )
}

/** Le titre et l'énoncé de l'exercice, sur sa première question. */
export const QuestionStatement = ({ exercise, statement }: Pick<StudyRoomQuestion, "exercise" | "statement">) =>
  statement?.trim() ? (
    <>
      <MathText as="p" className="text-sm font-medium text-mute" text={exercise ?? ""} />
      <MathText as="div" className="text-sm break-words whitespace-pre-wrap text-ink" text={statement} />
    </>
  ) : null

const FIELDS: Record<StudyRoomQuestion["input"], (answer: Answer) => ReactNode> = {
  choice_one: (answer) => (
    <fieldset className="space-y-1">
      <legend className="sr-only">{t(".pick_one")}</legend>
      {answer.question.options.map((option) => (
        <Tick key={option.id} answer={answer} option={option} type="radio" name={answer.name} defaultChecked={answer.text === option.id} />
      ))}
    </fieldset>
  ),
  choice_many: (answer) => (
    <fieldset className="space-y-1">
      <legend className="text-sm text-mute">{t(".pick", { count: answer.question.pick })}</legend>
      {answer.question.options.map((option) => (
        <Tick
          key={option.id}
          answer={answer}
          option={option}
          type="checkbox"
          name={`${answer.name}[]`}
          defaultChecked={answer.list.includes(option.id)}
        />
      ))}
    </fieldset>
  ),
  blanks_text: (answer) =>
    Array.from({ length: answer.question.blanks }, (_, blank) => (
      <Blank key={answer.id(`blank${blank}`)} answer={answer} blank={blank} total={answer.question.blanks}>
        <input
          type="text"
          name={`${answer.name}[]`}
          id={answer.id(`blank${blank}`)}
          defaultValue={answer.list[blank] ?? ""}
          maxLength={200}
          autoComplete="off"
          inputMode={answer.question.type === "numeric" ? "decimal" : undefined}
          className={STUDY_ROOM_FIELD}
        />
        {answer.question.unit?.trim() && <p className="text-sm text-mute">{t(".unit", { unit: answer.question.unit })}</p>}
      </Blank>
    )),
  blanks_select: (answer) =>
    answer.question.blankOptions.map((options, blank) => (
      <Blank key={answer.id(`blank${blank}`)} answer={answer} blank={blank} total={answer.question.blanks}>
        <Pick
          name={`${answer.name}[]`}
          id={answer.id(`blank${blank}`)}
          value={answer.list[blank]}
          empty={t(".choose")}
          options={options}
          className={STUDY_ROOM_FIELD}
        />
      </Blank>
    )),
  order: (answer) =>
    answer.question.options.map((option, _, { length }) => (
      <div key={option.id} className="flex items-center gap-3">
        <Label htmlFor={answer.id(option.id)} text={option.text} className="min-w-0 flex-1 text-base break-words text-ink" />
        <Pick
          name={`${answer.name}[${option.id}]`}
          id={answer.id(option.id)}
          value={answer.byId[option.id]}
          empty="…"
          options={Array.from({ length }, (_, index) => ({ id: String(index + 1), text: String(index + 1) }))}
          className="block min-h-tap w-24 shrink-0 rounded-ln border-0 bg-line px-3 py-3 text-base text-ink"
        />
      </div>
    )),
  match: (answer) =>
    answer.question.options.map((left) => (
      <div key={left.id} className="space-y-1">
        <Label htmlFor={answer.id(left.id)} text={left.text} className="text-base break-words text-ink" />
        <Pick
          name={`${answer.name}[${left.id}]`}
          id={answer.id(left.id)}
          value={answer.byId[left.id]}
          empty={t(".choose")}
          options={answer.question.choices}
          className={STUDY_ROOM_FIELD}
        />
      </div>
    )),
  long_text: ({ question, name, id, text }) => (
    <>
      {question.details?.trim() && (
        <p className="text-sm text-mute">
          {t(".details")} : <MathText className="whitespace-pre-wrap text-ink" text={question.details} />
        </p>
      )}
      {question.type === "notebook" && <p className="text-sm text-mute">{t(".notebook_hint")}</p>}
      <label htmlFor={id("text")} className="sr-only">
        {t(".your_answer")}
      </label>
      <textarea
        name={name}
        id={id("text")}
        defaultValue={text}
        rows={4}
        placeholder={question.starter?.trim() ? question.starter : undefined}
        maxLength={2000}
        className={STUDY_ROOM_FIELD}
      />
    </>
  ),
}

type TickProps = ComponentProps<"input"> & { answer: Answer; option: StudyRoomChoice }
const Tick = ({ answer, option, ...input }: TickProps) => (
  <label className="flex min-h-tap cursor-pointer items-center gap-3 rounded-ln px-2 text-base text-ink has-checked:bg-brand-soft">
    <input {...input} value={option.id} id={answer.id(option.id)} className={TICK} />
    <MathText className="min-w-0 break-words" text={option.text} />
  </label>
)

/** Un trou à remplir ou à choisir ; numéroté dès qu'il y en a deux. */
const Blank = ({ answer, blank, total, children }: { answer: Answer; blank: number; total: number; children: ReactNode }) => (
  <div className="space-y-1">
    <label htmlFor={answer.id(`blank${blank}`)} className="text-sm text-mute">
      {total > 1 ? t(".blank", { number: blank + 1 }) : t(".your_answer")}
    </label>
    {children}
  </div>
)

const Label = ({ htmlFor, text, className }: { htmlFor: string; text: string; className: string }) => (
  <label htmlFor={htmlFor} className={className}>
    <MathText text={text} />
  </label>
)

type PickProps = {
  name: string
  id: string
  value: string | undefined
  empty: string
  options: readonly StudyRoomChoice[]
  className: string
}
const Pick = ({ value, empty, options, ...select }: PickProps) => (
  <select {...select} defaultValue={value ?? ""}>
    <option value="">{empty}</option>
    {options.map((option) => (
      <option key={option.id} value={option.id}>
        {option.text}
      </option>
    ))}
  </select>
)
