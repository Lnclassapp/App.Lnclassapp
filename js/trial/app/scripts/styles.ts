// Reprend la charte de Rails sans la recopier à la main : chaque build relit les feuilles de Rails et en tire les seules règles utiles.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import postcss, { type ChildNode, type Root } from "postcss"

const APP = join(dirname(fileURLToPath(import.meta.url)), "..")
const RAILS = join(APP, "../../..")
const OUT = join(APP, ".generated")

const UTILITIES = /^(ui-button.*|ui-badge.*|ui-icon-button|ui-dialog|figure-canvas|pb-safe.*|max-w-bubble)$/
const FONTS_USED = /DM Sans/

/** Un simple booléen : une garde de type « AtRule » ferait croire à TypeScript, au « else », que ce n'est aucune règle @. */
const atRule = (node: ChildNode, name: string): boolean => node.type === "atrule" && node.name === name
const paramsOf = (node: ChildNode): string => (node.type === "atrule" ? node.params : "")
function keepTheme(node: ChildNode): boolean {
  if (atRule(node, "theme")) return true
  if (atRule(node, "font-face")) return FONTS_USED.test(node.toString())
  if (atRule(node, "utility")) return UTILITIES.test(paramsOf(node))
  if (node.type === "rule") return node.selector.includes(".katex")
  return atRule(node, "media") && paramsOf(node).includes("prefers-color-scheme: dark")
}

/** Les polices vivent chez Rails : Vite les prend là-bas et leur donne un nom à empreinte. */
export function rewriteFonts(css: string, fonts: string): string {
  return css.replace(/url\("\/([\w-]+\.woff2)"\)/g, (_, file: string) => `url("${fonts}/${file}")`)
}

export function extractTheme(css: string): string {
  const root: Root = postcss.parse(css)
  root.each((node) => {
    if (!keepTheme(node)) return void node.remove()
    // Le bloc sombre porte aussi les thèmes d'annonce, que l'essai n'affiche pas.
    if (node.type === "atrule" && node.name === "media")
      node.each((rule) => void (rule.type === "rule" && rule.selector.includes("data-announcement-theme") && rule.remove()))
  })
  root.walkComments((comment) => void comment.remove())
  if (!root.nodes.some((node) => atRule(node, "theme"))) throw new Error("Bloc @theme introuvable dans la feuille de Rails")
  return root.toString()
}

/** Chrome 111 lit le woff2 : les copies woff et ttf de KaTeX pèseraient 800 Ko de plus à télécharger. */
export function onlyWoff2(css: string, fonts: string): string {
  return css.replace(
    /src:url\(fonts\/([\w-]+)\.woff2\) format\("woff2"\)[^;}]*/g,
    (_, name: string) => `src:url("${fonts}/${name}.woff2") format("woff2")`,
  )
}

export function writeStyles(): void {
  mkdirSync(OUT, { recursive: true })
  const fonts = relative(OUT, join(RAILS, "app/assets/fonts"))
  const read = (path: string) => readFileSync(join(RAILS, "app/assets/stylesheets", path), "utf8")
  const katexCss = createRequire(import.meta.url).resolve("katex/dist/katex.min.css")
  const files = {
    "theme.css": rewriteFonts(extractTheme(read("application.tailwind.css")), fonts),
    "exam-sheet.css": rewriteFonts(read("exam_sheet.css"), fonts),
    "katex.css": onlyWoff2(readFileSync(katexCss, "utf8"), relative(OUT, join(dirname(katexCss), "fonts"))),
  }
  for (const [name, css] of Object.entries(files)) writeFileSync(join(OUT, name), css)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeStyles()
