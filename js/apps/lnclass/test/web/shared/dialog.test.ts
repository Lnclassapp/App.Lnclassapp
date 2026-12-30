// @vitest-environment happy-dom
import { expect, it } from "vitest"
import { focusFirst } from "#web/lib/dialog.ts"

it("un groupe en erreur ne prend pas le focus : il reste dans la fenêtre, pas sur la page", () => {
  document.body.innerHTML = `<dialog open><button type="button" id="fermer">x</button>
    <div role="group" aria-invalid="true"></div></dialog>`
  const dialog = document.querySelector("dialog") as HTMLDialogElement
  const group = dialog.querySelector("[role=group]") as HTMLElement
  // Comme un fieldset dans un navigateur : l'appel ne fait rien.
  group.focus = () => {}
  focusFirst(dialog)
  expect(document.activeElement?.id).toBe("fermer")
})
