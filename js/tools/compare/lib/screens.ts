import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { type Browser, type BrowserContext, chromium, type Page } from "playwright"
import { type Call, railsHeaders, type Side } from "./compare.ts"
import { contentDifferences, type Difference, readContent } from "./content.ts"
import { cookiesOf } from "./roles.ts"
import { setting } from "./settings.ts"

export type Screen = { width: number; score: number; file: string }
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const

/** Les deux pages dans Chromium, JavaScript compris : captures côte à côte, part de pixels différents, et texte une fois la page prête. */
export class Screens {
  readonly #browser: Browser
  readonly #folder: string

  private constructor(browser: Browser, folder: string) {
    this.#browser = browser
    this.#folder = folder
  }

  static async open(folder: string): Promise<Screens> {
    mkdirSync(folder, { recursive: true })
    return new Screens(await chromium.launch({ args: ["--force-color-profile=srgb"] }), folder)
  }

  close(): Promise<void> {
    return this.#browser.close()
  }

  async compare(call: Call, sides: readonly [Side, Side]): Promise<{ screens: Screen[]; differences: Difference[] }> {
    const screens: Screen[] = []
    let differences: Difference[] = []
    for (const viewport of VIEWPORTS) {
      const [left, right] = await Promise.all(sides.map((side) => this.#shoot(side, call, viewport)))
      if (!left || !right) throw new Error("deux captures attendues")
      if (viewport.width === VIEWPORTS[0].width) differences = contentDifferences(readContent(left.html), readContent(right.html))
      const { score, image } = await this.#pixels(left.png, right.png)
      const file = join(this.#folder, `${`${call.role}${call.path.replace(/[^\w-]+/g, "_")}`.slice(0, 120)}-${viewport.width}.png`)
      writeFileSync(file, Buffer.from(image, "base64"))
      screens.push({ width: viewport.width, score, file })
    }
    return { screens, differences }
  }

  async #shoot(side: Side, call: Call, viewport: { width: number; height: number }): Promise<{ png: string; html: string }> {
    const context = await this.#browser.newContext({
      viewport,
      locale: "fr-FR",
      timezoneId: "UTC",
      reducedMotion: "reduce",
      serviceWorkers: "block",
      extraHTTPHeaders: {
        ...(side.name === "Node" ? {} : railsHeaders(side.copy)),
        "x-forwarded-proto": "https",
        "x-forwarded-for": "203.0.113.7",
      },
    })
    try {
      const page = await openPage(context, side, call)
      await page.evaluate(hidePort, side.port)
      const png = (await page.screenshot({ fullPage: true, animations: "disabled", caret: "hide" })).toString("base64")
      return { png, html: await page.content() }
    } finally {
      await context.close()
      const touched = await side.copy.touched()
      await side.copy.restore(touched)
    }
  }

  /** Rails, Node, puis les pixels différents en rouge. Une page plus haute que l'autre compte pour ce qui dépasse. */
  async #pixels(left: string, right: string): Promise<{ score: number; image: string }> {
    const page = await this.#browser.newPage()
    try {
      return await page.evaluate(
        async ([first, second]) => {
          const load = async (data: string): Promise<ImageBitmap> =>
            createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
          const [a, b] = [await load(first), await load(second)]
          const [width, height, gap] = [Math.max(a.width, b.width), Math.max(a.height, b.height), 16]
          const canvas = new OffscreenCanvas(width * 3 + gap * 2, height)
          const context = canvas.getContext("2d", { willReadFrequently: true })
          if (!context) throw new Error("canvas indisponible")
          context.fillStyle = "#888"
          context.fillRect(0, 0, canvas.width, height)
          context.drawImage(a, 0, 0)
          context.drawImage(b, width + gap, 0)
          const [one, two] = [context.getImageData(0, 0, width, height), context.getImageData(width + gap, 0, width, height)]
          const marks = context.createImageData(width, height)
          let different = 0
          for (let at = 0; at < one.data.length; at += 4) {
            const distance = [0, 1, 2].reduce(
              (sum, channel) => sum + Math.abs((one.data[at + channel] ?? 0) - (two.data[at + channel] ?? 0)),
              0,
            )
            const isDifferent = distance > 48
            if (isDifferent) different++
            marks.data.set(isDifferent ? [220, 0, 0, 255] : [245, 245, 245, 255], at)
          }
          context.putImageData(marks, (width + gap) * 2, 0)
          const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer())
          let text = ""
          for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192))
          return { score: different / (width * height), image: btoa(text) }
        },
        [left, right] as const,
      )
    } finally {
      await page.close()
    }
  }
}

/** Dans la page : une adresse affichée porte le port de l'application, différent des deux côtés. Le même port partout, pour l'image comme pour le texte. */
export function hidePort(port: number): void {
  const own = new RegExp(`(localhost(?::|%3A))${port}\\b`, "gi")
  const hide = (text: string): string => text.replace(own, (_, host: string) => `${host}3000`)
  for (const field of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input:not([type=file]), textarea"))
    if (hide(field.value) !== field.value) field.value = hide(field.value)
  for (const name of ["href", "value"])
    for (const element of document.querySelectorAll(`[${name}*="localhost"]`))
      element.setAttribute(name, hide(element.getAttribute(name) ?? ""))
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (texts.nextNode()) {
    const { currentNode } = texts
    const text = currentNode.nodeValue ?? ""
    if (hide(text) !== text) currentNode.nodeValue = hide(text)
  }
}

async function openPage(context: BrowserContext, side: Side, call: Call): Promise<Page> {
  const url = `http://localhost:${side.port}`
  await context.addCookies(
    Object.entries(cookiesOf(call.role).cookies).map(([name, value]) => ({ name, value, url, secure: true, httpOnly: true })),
  )
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date(setting("LNCLASS_FROZEN_NOW")))
  const { alter } = side
  if (alter)
    await page.route(url + call.path, async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: alter(await response.text()) })
    })
  await page.goto(url + call.path, { waitUntil: "networkidle", timeout: 30_000 })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  return page
}
