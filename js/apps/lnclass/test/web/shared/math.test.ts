import katex from "katex"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { simpleFormat } from "#i18n/index.ts"
import { renderMath } from "#web/lib/math.ts"
import { bindServerRequest, type ServerRequest } from "#web/lib/server-request.ts"

const nested = (open: string, close: string, depth: number) => `$${open.repeat(depth)}x${close.repeat(depth)}$`
const filled = (unit: string, length = 1990) => unit.repeat(Math.floor(length / unit.length))

/** Chacune est refusée : le texte de l'élève revient tel quel, échappé. */
const REFUSED: Record<string, string> = {
  "la macro de 990 caractères": `$\\def\\a{${"x".repeat(800)}}${"\\a".repeat(89)}$`,
  "la macro en 208 caractères": `$\\def\\a{${"x".repeat(60)}}\\def\\b{${"\\a".repeat(20)}}${"\\b".repeat(40)}$`,
  "le doublement en chaîne": `$\\def\\a{xx}\\def\\b{\\a\\a}\\def\\c{\\b\\b}\\def\\d{\\c\\c}\\def\\e{\\d\\d}${"\\e".repeat(200)}$`,
  "\\gdef": `$\\gdef\\a{${"x".repeat(800)}}${"\\a".repeat(80)}$`,
  "\\edef": `$\\edef\\a{${"x".repeat(800)}}${"\\a".repeat(80)}$`,
  "\\xdef": `$\\xdef\\a{${"x".repeat(800)}}${"\\a".repeat(80)}$`,
  "\\global\\long\\def": `$\\global\\long\\def\\a{${"x".repeat(700)}}${"\\a".repeat(80)}$`,
  "\\let": `$\\let\\a=\\TeX ${"\\a".repeat(400)}$`,
  "\\futurelet": `$\\futurelet\\a\\TeX ${"\\a".repeat(400)}$`,
  "\\newcommand": `$\\newcommand{\\a}[1]{#1#1#1#1}${"\\a{".repeat(60)}x${"}".repeat(60)}$`,
  "\\renewcommand": `$\\renewcommand{\\vec}[1]{#1#1#1#1}${"\\vec{".repeat(60)}x${"}".repeat(60)}$`,
  "\\providecommand": `$\\providecommand\\a{${"x".repeat(700)}}${"\\a".repeat(80)}$`,
  "\\tag et sa relecture": `$$\\tag{${"x".repeat(700)}}${"\\df@tag".repeat(30)}$$`,
  "une définition cachée derrière \\verb": `$\\verb|\\|\\def\\a{${"x".repeat(700)}}${"\\a".repeat(80)}$`,
  "une définition après un commentaire": `$%\\\n\\def\\a{${"x".repeat(700)}}${"\\a".repeat(80)}$`,
  "une définition en grand": `$$\\def\\a{${"x".repeat(800)}}${"\\a".repeat(80)}$$`,
  "une formule trop longue": nested("\\hat{", "}", 300),
  "un espace négatif démesuré": "$x\\hspace{-99999em}y$",
}

/** Chacune est dessinée, ou refusée par KaTeX, mais vite. */
const COSTLY: Record<string, string> = {
  "490 groupes imbriqués": nested("{", "}", 490),
  "accents imbriqués": nested("\\hat{", "}^2", 120),
  "racines imbriquées": nested("\\sqrt{", "}", 140),
  "fractions imbriquées": nested("\\frac{1}{", "}", 95),
  "exposants imbriqués": nested("x^{", "}", 240),
  "délimiteurs imbriqués": nested("\\left(", "\\right)", 70),
  "tableaux imbriqués": nested("\\begin{matrix}", "\\end{matrix}", 36),
  "accolades horizontales imbriquées": nested("\\overbrace{", "}^{a}", 60),
  "un tableau de 960 colonnes": `$$\\begin{matrix}${"&".repeat(960)}\\end{matrix}$$`,
  "un tableau de 480 lignes": `$$\\begin{matrix}${"\\\\".repeat(480)}\\end{matrix}$$`,
  "des macros fournies, répétées": `$${filled("\\TeX", 990)}$`,
  "des caractères sans mesure": `$${"é".repeat(990)}$`,
  "des dimensions démesurées": `$${filled("\\rule{99999em}{99999em}", 990)}$`,
  "\\Set et ses barres": `$\\Set{${"|".repeat(980)}}$`,
  "250 petites formules": filled("$\\TeX$ "),
  "des $$ jamais refermés": filled("\\$$a"),
}

/** Le meilleur de trois essais : la durée du calcul, pas celle d'une machine occupée ailleurs. */
const milliseconds = (text: string): number => {
  const html = simpleFormat(text)
  const durations = [1, 2, 3].map(() => {
    const startedAt = performance.now()
    renderMath(html)
    return performance.now() - startedAt
  })
  return Math.min(...durations)
}

beforeAll(() => {
  renderMath("$$\\frac{\\sqrt{x}}{\\TeX}$$")
})
afterEach(() => {
  bindServerRequest(() => undefined)
  vi.restoreAllMocks()
})

describe("les formules d'une réponse d'élève", () => {
  it.each(Object.entries(REFUSED))("refuse %s, sans délai", (_name, attack) => {
    const html = simpleFormat(`<b>Réponse</b> ${attack} fin`)
    expect(renderMath(html)).toBe(html)
    expect(milliseconds(attack)).toBeLessThan(100)
  })

  it.each(Object.entries(COSTLY))("rend %s en moins de 100 ms, sans rien écrire au journal", (_name, attack) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    expect(milliseconds(attack)).toBeLessThan(100)
    expect(warn).not.toHaveBeenCalled()
  })

  it("dessine les autres formules de la même réponse", () => {
    expect(renderMath("<p>$\\def\\a{x}\\a$ puis $x^2$</p>")).toContain('<p>$\\def\\a{x}\\a$ puis <span class="katex">')
  })

  it("n'écrit ni lien ni image", () => {
    const html = renderMath("$\\href{javascript:alert(1)}{x} \\includegraphics{https://exemple.test/a.png}$")
    expect(html).toContain("katex")
    expect(html).not.toMatch(/href=|<img|src=/)
  })

  it("borne les dimensions à 20 em", () => {
    expect(renderMath("$\\rule{99999em}{99999em}$")).toContain("border-right-width:20em")
  })
})

describe("les formules des leçons", () => {
  it.each([
    "\\dfrac{-b + \\sqrt{b^2 - 4ac}}{2a}",
    "\\overrightarrow{AB} \\cdot \\vec{u} = 0",
    "\\lim_{x \\to +\\infty} f(x) = \\text{la limite}",
    "f(x) = \\begin{cases} x & \\text{si } x > 0 \\\\ 0 & \\text{sinon} \\end{cases}",
    "\\left(\\sum_{k=0}^{n} \\binom{n}{k}\\right) \\in \\mathbb{N}",
    "\\frac{",
  ])("garde le rendu habituel de KaTeX : %s", (source) => {
    const expected = (displayMode: boolean) => katex.renderToString(source, { displayMode, throwOnError: false })
    const html = simpleFormat(source).slice("<p>".length, -"</p>".length)
    expect(renderMath(`$${html}$`)).toBe(expected(false))
    expect(renderMath(`$$${html}$$`)).toBe(expected(true))
  })

  it("laisse les balises, le code et les dollars seuls", () => {
    expect(renderMath("<code>$x$</code> 5 $ ou plus")).toBe("<code>$x$</code> 5 $ ou plus")
    expect(renderMath('<a title="$x$">$</a>')).toBe('<a title="$x$">$</a>')
  })

  it("cherche une seule fois une fin qui manque", () => {
    const text = "\\$a".repeat(40_000)
    expect(renderMath(text)).toBe(text)
    expect(milliseconds(text)).toBeLessThan(100)
  })
})

describe("une page rendue par le serveur", () => {
  const page = (): ServerRequest => ({
    apiFetch: async () => new Response(),
    nonce: "",
    url: "/",
    theme: null,
    flash: [],
    status: 200,
    setCookies: [],
    renderMath,
  })
  const heavy = `$$\\begin{matrix}${"&".repeat(960)}\\end{matrix}$$`

  it("cesse de dessiner quand son compte est épuisé, sans gêner la page suivante", () => {
    const first = page()
    bindServerRequest(() => first)
    const startedAt = performance.now()
    const answers = Array.from({ length: 200 }, () => renderMath(heavy))
    expect(performance.now() - startedAt).toBeLessThan(1500)
    expect(answers[0]).toContain("katex")
    expect(answers.at(-1)).toBe(heavy)

    const second = page()
    bindServerRequest(() => second)
    expect(renderMath(heavy)).toContain("katex")
  })

  it("dessine en entier 1 400 formules courantes", () => {
    const lesson = page()
    bindServerRequest(() => lesson)
    expect(renderMath("$\\frac{a}{b}$ ".repeat(1400))).not.toContain("$")
  })

  it("n'a pas de compte dans le navigateur", () => {
    expect(Array.from({ length: 20 }, () => renderMath(heavy)).every((html) => html.includes("katex"))).toBe(true)
  })
})
