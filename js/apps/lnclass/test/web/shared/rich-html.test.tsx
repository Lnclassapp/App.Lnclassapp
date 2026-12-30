// @vitest-environment happy-dom
import { act, useLayoutEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { beforeEach, expect, it, vi } from "vitest"
import { mount, one } from "../communication/support.tsx"

// Chaque test part d'une page neuve, où KaTeX n'est pas encore chargé.
let MathText: typeof import("#web/components/rich-html.tsx").MathText
beforeEach(async () => {
  vi.resetModules()
  ;({ MathText } = await import("#web/components/rich-html.tsx"))
})
const drawn = (page: HTMLElement, count: number) =>
  vi.waitFor(async () => {
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)))
    expect(page.querySelectorAll(".katex")).toHaveLength(count)
  })

/** Un texte que le test change ; `onShow` : juste après l'affichage du nouveau texte, avant les effets. */
let change: (text: string) => void = () => {}
function Changing({ initial, onShow }: { initial: string; onShow?: () => void }) {
  const [text, setText] = useState(initial)
  change = setText
  useLayoutEffect(() => {
    if (text !== initial) onShow?.()
  }, [text, initial, onShow])
  return <MathText as="p" text={text} />
}

it("une formule est écrite en `$`, puis dessinée ; un texte sans formule reste tel quel", async () => {
  const page = await mount(
    <>
      <MathText text="Calcule $2 + 2$ < 5" />
      <MathText as="p" text="Prix : 5 < 6" />
    </>,
  )
  await drawn(page, 1)
  expect(one(page, "p").innerHTML).toBe("Prix : 5 &lt; 6")
})

it("KaTeX arrive entre le rendu d'un texte et son effet : ce texte est dessiné aussi", async () => {
  // Hors de `act`, React laisse passer du temps entre le rendu et l'effet, comme dans le navigateur.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false)
  let arrive = () => {}
  const arrival = new Promise<void>((resolve) => {
    arrive = resolve
  })
  vi.doMock("#web/lib/math.ts", async (original) => {
    await arrival
    return original()
  })
  const page = document.createElement("div")
  const root = createRoot(page)
  root.render(
    <>
      <MathText text="$y$" />
      <Changing initial="" onShow={arrive} />
    </>,
  )
  await vi.waitFor(() => expect(page.textContent).toBe("$y$"))
  await new Promise((resolve) => setTimeout(resolve, 20))
  change("$x^2$")
  await vi.waitFor(() => expect(page.querySelectorAll(".katex")).toHaveLength(2))
  root.unmount()
  vi.doUnmock("#web/lib/math.ts")
  vi.unstubAllGlobals()
})

it("le texte change après une navigation : la nouvelle formule est dessinée", async () => {
  const page = await mount(<Changing initial="$a$" />)
  await drawn(page, 1)
  await act(async () => change("$b$ et $c$"))
  await drawn(page, 2)
})
