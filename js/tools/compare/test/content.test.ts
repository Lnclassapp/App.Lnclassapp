import { describe, expect, it } from "vitest"
import { contentDifferences, errorsShown, openStream, readContent, toastsOf } from "../lib/content.ts"

const kinds = (left: string, right: string): string[] =>
  contentDifferences(readContent(left), readContent(right)).map(({ kind, lines }) => `${kind} ${lines.join(" ")}`)

describe("contenu d'une page", () => {
  it("lit titre, titres, texte, liens et champs", () => {
    const page = readContent(`<html><head><title>Accueil</title><style>a{}</style></head><body><h1>Bonjour <strong>Awa</strong></h1>
      <a href="https://localhost:4190/cours">Cours</a><img alt="Un cône" src="x"><svg><title>non</title></svg>
      <form><input type="hidden" name="authenticity_token" value="x"><label for="t">Téléphone</label><input id="t" name="session[contact]" type="tel" required>
      <label>Garder <input type="checkbox" name="session[keep]" checked></label><input type="submit" value="Entrer"></form></body></html>`)
    expect(page).toEqual({
      title: "Accueil",
      headings: ["h1 Bonjour Awa"],
      text: ["Bonjour Awa", "Cours", "Téléphone", "Garder", "Entrer"],
      links: ["Cours → /cours"],
      fields: ["Téléphone | tel | contact | requis", "Garder | checkbox | keep | coché"],
      names: ["Un cône"],
      current: [],
    })
  })

  it.each([
    ["balises et classes", "<p class=a>Un</p><p>Deux</p>", "<ul><li>Un<li>Deux</ul>", []],
    ["commentaires de React", "<p>3 copies</p>", "<p>3<!-- --> copies</p>", []],
    [
      "formule brute ou dessinée",
      "<p>Soit $x^2$ ici</p>",
      `<p>Soit <span class="katex"><math><annotation>x^2</annotation></math><span>x2</span></span> ici</p>`,
      [],
    ],
    ["caché : hidden, dialogue fermé, classe hidden", `<p>A</p><p hidden>B</p><dialog>C</dialog><p class="hidden">D</p>`, "<p>A</p>", []],
    ["visible sur ordinateur", `<p class="hidden md:flex">D</p>`, "", ["texte - D"]],
    ["mot changé", "<p>Bon retour</p>", "<p>Bonjour</p>", ["texte - Bon retour + Bonjour"]],
    ["blanc perdu", "<p>Classe <b>3e</b></p>", "<p>Classe<b>3e</b></p>", ["espaces ~ Classe 3e ≠ Classe3e"]],
    ["lien changé", `<a href="/a">X</a>`, `<a href="/b">X</a>`, ["liens - X → /a + X → /b"]],
    ["champ renommé", `<input name="user[pin]">`, `<input name="code">`, ["champs - text | pin + text | code"]],
    [
      "entrée de menu où l'on est",
      `<a aria-current="page">Cours</a><a>Classes</a>`,
      `<a aria-current="false">Cours</a><a aria-current="page">Classes</a>`,
      ["courant - page | Cours + page | Classes"],
    ],
    [
      "réponses : identifiant interne ou rang",
      `<input name="copy[answers][412]"><input name="answers[412][blanks][0]"><input name="answers[398]">`,
      `<input name="answers[1]"><input name="answers[1][blanks][0]"><input name="answers[2]">`,
      [],
    ],
    [
      "réponse absente",
      `<input name="answers[412]"><input name="answers[398]">`,
      `<input name="answers[1]">`,
      ["champs - text | answers[n° 2]"],
    ],
    ["niveau de titre", "<h2>X</h2>", "<h3>X</h3>", ["titres - h2 X + h3 X"]],
  ])("%s", (_, left, right, expected) => expect(kinds(left, right)).toEqual(expected))
})

describe("réponse Turbo Stream", () => {
  const toast = `<div data-controller="toast"><div><p class="font-medium">Erreur</p><p>Vous n&#39;avez pas accès.</p></div></div>`
  const stream = openStream(`<turbo-stream action="append" target="toasts"><template>${toast}</template></turbo-stream>
    <turbo-stream action="replace" target="f"><template><form><p>PIN faux.</p></form></template></turbo-stream>`)

  it("lit ce qui est rangé dans un <template>", () => expect(readContent(stream).text).toContain("PIN faux."))
  it("rend le message du toast, sans son titre", () => expect(toastsOf(stream)).toEqual(["Vous n'avez pas accès."]))
})

it("trouve les erreurs écrites dans la page, sans les toasts ni ce qui est caché", () => {
  const page = `<p id="user_pin_error">PIN faux.</p><div role="alert"><p>Deux erreurs</p></div><p id="a-error" hidden>Caché</p>
    <p id="b_error"></p><div data-controller="toast" role="alert">Toast</div><p>Texte</p>`
  expect(errorsShown(page)).toEqual(["PIN faux.", "Deux erreurs"])
})

it("n'ouvre pas les gabarits d'une page ordinaire", () => {
  const page = `<main><template data-target="row"><p>gabarit</p></template><h1>Cours</h1></main>`
  expect(openStream(page)).toBe(page)
})
