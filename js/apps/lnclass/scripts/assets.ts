// Reprend la charte de Rails sans la recopier à la main : feuilles de style, icônes et fichiers publics, relus à chaque build.
import { createHash } from "node:crypto"
import { copyFileSync, existsSync, globSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"

const APP = join(dirname(fileURLToPath(import.meta.url)), "..")
const RAILS = join(APP, "../../..")
const STYLES = join(APP, "src/web/styles/generated")
const PUBLIC = join(APP, "public")
const NOTICE = "Généré par `pnpm assets` depuis Rails : ne pas modifier."

const ICON_ROOTS = ["vendor/heroicons", "vendor/lnclass-icons"]
const ICON_SETS = { outline: "24/outline", solid: "24/solid", mini: "20/solid" } as const
const PUBLIC_FILES = ["apple-touch-icon.png", "favicon.ico", "icon-192.png", "icon-maskable.png", "icon.png", "offline.css"]

/** N'écrit que ce qui change : sinon Vite, qui surveille ces fichiers, tournerait en rond. */
function write(path: string, content: string): void {
  if (existsSync(path) && readFileSync(path, "utf8") === content) return
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

/** Les polices vivent chez Rails : Vite les prend là-bas et leur donne un nom à empreinte. */
export function rewriteFonts(css: string, fonts: string): string {
  return css.replace(/url\("\/([\w-]+\.woff2)"\)/g, (_, file: string) => `url("${fonts}/${file}")`)
}

/** Chrome 111 lit le woff2 : les copies woff et ttf de KaTeX ne servent à personne. */
export function onlyWoff2(css: string, fonts: string): string {
  return css.replace(
    /src:url\(fonts\/([\w-]+)\.woff2\) format\("woff2"\)[^;}]*/g,
    (_, name: string) => `src:url("${fonts}/${name}.woff2") format("woff2")`,
  )
}

function writeStyles(): void {
  const source = join(RAILS, "app/assets/stylesheets")
  const fonts = relative(STYLES, join(RAILS, "app/assets/fonts"))
  const katex = createRequire(import.meta.url).resolve("katex/dist/katex.min.css")
  const read = (path: string) => rewriteFonts(readFileSync(join(source, path), "utf8"), fonts)
  // Les classes viennent des écrans d'ici, et des figures, que Rails partage encore.
  const sources = ["../..", relative(STYLES, join(RAILS, "app/javascript/lib"))].map((path) => `@source "${path}";`).join("\n")
  const app = read("application.tailwind.css")
    .replace(/(@source "[^"]+";\n)+/, `${sources}\n`)
    .replace("katex/dist/katex.min.css", "./katex.css")
  if (!app.includes(sources) || !app.includes("./katex.css"))
    throw new Error("La feuille de Rails a changé de forme : relire scripts/assets.ts")

  const files: Record<string, string> = {
    "app.css": app,
    "katex.css": onlyWoff2(readFileSync(katex, "utf8"), relative(STYLES, join(dirname(katex), "fonts"))),
  }
  for (const name of ["course_sheet.css", "exam_sheet.css", "prepare_sheet.css"]) files[name] = read(name)
  for (const name of readdirSync(join(source, "course_sheet")))
    files[`course_sheet/${name}`] = rewriteFonts(readFileSync(join(source, "course_sheet", name), "utf8"), `../${fonts}`)
  for (const [name, css] of Object.entries(files)) write(join(STYLES, name), `/* ${NOTICE} */\n${css}`)
}

/** Les noms d'icônes cités dans les vues de Rails ou dans nos écrans : les autres ne sont pas envoyés au téléphone. */
function usedIcons(names: ReadonlySet<string>): string[] {
  const files = [
    ...globSync("app/{views,helpers,controllers}/**/*.{erb,rb}", { cwd: RAILS }).map((path) => join(RAILS, path)),
    ...globSync("src/{web,contracts,server}/**/*.{ts,tsx}", { cwd: APP })
      .filter((path) => !path.endsWith(".gen.ts"))
      .map((path) => join(APP, path)),
  ]
  const used = new Set<string>()
  for (const file of files)
    for (const [, name = ""] of readFileSync(file, "utf8").matchAll(/["']([a-z0-9-]+)["']/g)) if (names.has(name)) used.add(name)
  return [...used].sort()
}

function writeIcons(): void {
  const paths = new Map<string, string>()
  for (const root of ICON_ROOTS)
    for (const [variant, set] of Object.entries(ICON_SETS)) {
      const folder = join(RAILS, root, set)
      if (existsSync(folder))
        for (const file of readdirSync(folder)) paths.set(`${variant}/${file.replace(/\.svg$/, "")}`, join(folder, file))
    }
  const names = new Set([...paths.keys()].map((key) => key.slice(key.indexOf("/") + 1)))
  const used = usedIcons(names)
  const hash = createHash("sha256")
  for (const variant of Object.keys(ICON_SETS)) {
    const symbols = used.flatMap((name) => {
      const path = paths.get(`${variant}/${name}`)
      const [, root = "", body = ""] = (path && /^\s*<svg ([^>]*)>\s*([\s\S]*?)\s*<\/svg>\s*$/.exec(readFileSync(path, "utf8"))) || []
      return body
        ? `<symbol id="${name}" ${root.replace(/\s*(?:xmlns|aria-hidden|data-slot)="[^"]*"/g, "").trim()}>${body.replace(/\s*\n\s*/g, "")}</symbol>`
        : []
    })
    const sprite = `<svg xmlns="http://www.w3.org/2000/svg">${symbols.join("")}</svg>`
    hash.update(sprite)
    write(join(PUBLIC, "icons", `${variant}.svg`), sprite)
  }
  write(
    join(APP, "src/web/components/icon-names.gen.ts"),
    `// ${NOTICE}\nexport const ICONS_VERSION = "${hash.digest("hex").slice(0, 8)}"\nexport type IconName =\n${[...names]
      .sort()
      .map((name) => `  | "${name}"`)
      .join("\n")}\n`,
  )
}

/** Ici, « Retour » reste dans le même document : la page « Pas de connexion » charge de quoi se relire (public/offline.js). */
export function withRetry(html: string): string {
  const page = html.replace("\n</head>", '\n  <script src="/offline.js" defer></script>\n</head>')
  if (page === html) throw new Error("La page hors ligne de Rails a changé de forme : relire scripts/assets.ts")
  return page
}

function writePublic(): void {
  mkdirSync(PUBLIC, { recursive: true })
  for (const name of PUBLIC_FILES) copyFileSync(join(RAILS, "public", name), join(PUBLIC, name))
  write(join(PUBLIC, "offline.html"), withRetry(readFileSync(join(RAILS, "public/offline.html"), "utf8")))
  // Un lien et non une copie : 730 Ko d'images qui restent au même endroit. Vite les recopie dans la sortie du build.
  const images = join(PUBLIC, "images")
  if (!existsSync(images)) symlinkSync(relative(PUBLIC, join(RAILS, "app/assets/images")), images)
}

export function writeAssets(): void {
  writeStyles()
  writeIcons()
  writePublic()
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeAssets()
