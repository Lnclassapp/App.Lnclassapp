// @vitest-environment happy-dom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"
import { Autosubmit } from "#web/components/autosubmit.tsx"
import { FormContext } from "#web/lib/forms.ts"

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
let root: Root | undefined
afterEach(async () => {
  await act(async () => root?.unmount())
})

const idle = { scope: null, values: {}, errors: {}, pending: false, accepted: false, offline: false }

it("un code refusé efface l'annonce de l'envoi, et le même code retapé repart, comme en Rails", async () => {
  const submitted = vi.fn((event: Event) => event.preventDefault())
  document.body.innerHTML = "<form><div></div></form>"
  const form = document.querySelector("form") as HTMLFormElement
  form.addEventListener("submit", submitted)
  root = createRoot(form.firstElementChild as HTMLElement)
  const draw = (pending: boolean) =>
    act(async () =>
      root?.render(
        <FormContext value={{ ...idle, pending }}>
          <Autosubmit pattern={/^\d{6}$/} message="Envoi">
            <p>
              <input name="code" />
            </p>
          </Autosubmit>
        </FormContext>,
      ),
    )
  const type = (value: string) =>
    act(async () => {
      const input = form.querySelector("input") as HTMLInputElement
      input.value = value
      input.dispatchEvent(new Event("input", { bubbles: true }))
    })
  const status = () => form.querySelector("[role=status]")?.textContent

  await draw(false)
  await type("12345")
  expect(submitted).not.toHaveBeenCalled()
  await type("123 456")
  expect(submitted).toHaveBeenCalledTimes(1)
  expect(status()).toBe("Envoi")
  await draw(true)
  await type("654321")
  expect(submitted).toHaveBeenCalledTimes(1)
  await draw(false)
  expect(status()).toBe("")
  await type("123456")
  expect(submitted).toHaveBeenCalledTimes(2)
})
