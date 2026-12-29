// @vitest-environment happy-dom
import { act } from "react"
import { expect, it } from "vitest"
import { Toasts } from "#web/components/toasts.tsx"
import { flashToast, toast } from "#web/lib/toasts.ts"
import { mount, texts } from "../communication/support.tsx"

const messages = (root: HTMLElement) => texts(root, "#toasts p.text-mute")

it("la notification la plus récente est en tête, avant celle rendue avec la page", async () => {
  const root = await mount(<Toasts flash={[{ kind: "notice", message: "Rendue avec la page" }]} />)
  await act(async () => void toast("Première"))
  await act(async () => void toast("Seconde"))
  expect(messages(root)).toEqual(["Seconde", "Première", "Rendue avec la page"])
})

it("les messages d'une même réponse gardent leur ordre", async () => {
  const root = await mount(<Toasts flash={[]} />)
  await act(async () => void toast("Ancienne"))
  await act(async () =>
    flashToast({
      kind: "notice",
      message: "Principal",
      also: [
        { kind: "alert", message: "Annexe 1" },
        { kind: "alert", message: "Annexe 2" },
      ],
    }),
  )
  expect(messages(root)).toEqual(["Principal", "Annexe 1", "Annexe 2", "Ancienne"])
})
