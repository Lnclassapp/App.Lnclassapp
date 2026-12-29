// @vitest-environment happy-dom
import { act, useState } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"
import { RichTextEditor } from "#web/components/rich-text-editor.tsx"
import { FormContext } from "#web/lib/forms.ts"

vi.mock("trix", () => ({ default: { config: { lang: {}, attachments: { preview: {} } } } }))
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)

let refuse = () => {}
function Form() {
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  refuse = () => setErrors({ content: ["trop court"] })
  return (
    <FormContext value={{ scope: "course", values: { content: "<p>Avant</p>" }, errors, pending: false, accepted: false, offline: false }}>
      <RichTextEditor name="content" label="Contenu" />
    </FormContext>
  )
}

it("un envoi refusé garde le texte écrit dans l'éditeur", async () => {
  const host = document.body.appendChild(document.createElement("div"))
  await act(async () => createRoot(host).render(<Form />))
  const input = host.querySelector<HTMLInputElement>("input[name='course[content]']")
  expect(input?.value).toBe("<p>Avant</p>")
  if (input) input.value = "<p>Après</p>"
  await act(async () => refuse())
  expect(host.textContent).toContain("trop court")
  expect(input?.value).toBe("<p>Après</p>")
})
