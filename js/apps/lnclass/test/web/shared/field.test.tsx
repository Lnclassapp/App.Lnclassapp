import { describe, expect, it } from "vitest"
import { Field, type FieldProps } from "#web/components/field.tsx"
import { FormContext } from "#web/lib/forms.ts"
import { ShortPathField } from "#web/screens/teams/revision-campaigns/short-path-field.tsx"
import { render } from "./render.tsx"

const options = (props: Partial<FieldProps>): string[] =>
  render(<Field name="status" label="Statut" as="select" choices={[["Ouvert", "open"]]} {...props} />)
    .replaceAll(' selected=""', "")
    .match(/<option[^>]*>[^<]*/g) ?? []

describe("la première option d'une liste, comme `form.select`", () => {
  it("un choix obligatoire sans invite commence par une option vide", () => {
    expect(options({ required: true })).toEqual(['<option value="" label=" ">', '<option value="open">Ouvert'])
  })

  it("pas d'option vide pour un choix facultatif, multiple ou ouvert sur plusieurs lignes", () => {
    for (const props of [{}, { required: true, multiple: true, defaultValue: [] }, { required: true, size: 4 }])
      expect(options(props)).toEqual(['<option value="open">Ouvert'])
  })

  it("une invite la remplace", () => {
    expect(options({ required: true, prompt: "Choisissez" })[0]).toContain(">Choisissez")
    expect(options({ required: true, prompt: "Choisissez" })).toHaveLength(2)
  })
})

it("comme en Rails, un libellé refusé touche son champ, même dessiné hors de `Field`", () => {
  const label = (errors: Record<string, string[]>) =>
    render(
      <FormContext value={{ scope: "campaign", values: {}, errors, pending: false, accepted: false, offline: false }}>
        <ShortPathField host="exemple.test" />
      </FormContext>,
    ).match(/<label[^>]*class="([^"]*)"/)?.[1]
  expect(label({})).not.toContain("mb-0")
  expect(label({ short_path: ["est déjà pris"] })).toContain("mb-0")
})
