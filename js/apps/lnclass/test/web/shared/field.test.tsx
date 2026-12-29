import { describe, expect, it } from "vitest"
import { Field, type FieldProps } from "#web/components/field.tsx"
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
