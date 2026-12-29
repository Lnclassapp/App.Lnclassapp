// @vitest-environment happy-dom
import { act } from "react"
import { hydrateRoot, type Root } from "react-dom/client"
import { renderToString } from "react-dom/server"
import { afterEach, expect, it, vi } from "vitest"
import { ActionForm } from "#web/components/action-form.tsx"
import { PinPad } from "#web/components/pin-pad.tsx"

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
let root: Root | undefined
afterEach(async () => {
  await act(async () => root?.unmount())
  vi.restoreAllMocks()
})

it("à l'hydratation le pavé s'affiche et sa première touche prend le focus, comme en Rails", async () => {
  // happy-dom ne calcule pas de boîte : visible veut dire « sous aucun parent caché ».
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(function (this: HTMLElement) {
    return (this.closest("[hidden]") ? [] : [new DOMRect()]) as unknown as DOMRectList
  })
  const form = (
    <ActionForm action="/session">
      <PinPad prefix="known" field={<input name="pin" data-autofocus="" />}>
        {(button) => (
          <button type="submit" {...button}>
            ok
          </button>
        )}
      </PinPad>
    </ActionForm>
  )
  document.body.innerHTML = `<div>${renderToString(form)}</div>`
  const pad = document.querySelector<HTMLElement>("#known-pin-pad")
  expect(pad?.hidden).toBe(true)
  await act(async () => {
    root = hydrateRoot(document.querySelector("div") as HTMLElement, form)
  })
  expect(pad?.hidden).toBe(false)
  expect((document.activeElement as HTMLElement).dataset.digit).toBe("1")
})
