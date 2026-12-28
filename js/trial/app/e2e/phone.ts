// Un « téléphone » : un Chromium à nous, avec son dossier de données. On peut le tuer d'un coup (SIGKILL) et le rouvrir, comme Android.
import { type ChildProcess, spawn } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type Browser, type CDPSession, chromium, type Page } from "playwright"

const EXECUTABLE = process.env["CHROMIUM"] ?? "/opt/pw-browsers/chromium"
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36"

export type Screen = { width: number; height: number; mobile: boolean }
export const PHONE: Screen = { width: 390, height: 844, mobile: true }
export const COMPUTER: Screen = { width: 1280, height: 860, mobile: false }

export function createPhone(screen: Screen = PHONE) {
  const profile = mkdtempSync(join(tmpdir(), "lnclass-pwa-"))
  let child: ChildProcess | null = null
  let browser: Browser | null = null
  const problems: string[] = []

  async function start(): Promise<Browser> {
    const flags = [
      "--headless=new",
      "--no-sandbox",
      "--no-first-run",
      "--no-proxy-server",
      "--hide-scrollbars",
      "--disable-component-update",
      "--disable-background-networking",
      // Rien ne sort de la machine : Chromium n'appelle pas ses propres services.
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "about:blank",
    ]
    const process = spawn(EXECUTABLE, flags, { detached: true, stdio: ["ignore", "ignore", "pipe"] })
    child = process
    const endpoint = await new Promise<string>((resolve, reject) => {
      let text = ""
      process.stderr?.on("data", (chunk: Buffer) => {
        text += chunk.toString()
        const found = /DevTools listening on (ws:\S+)/.exec(text)?.[1]
        if (found) resolve(found)
      })
      process.once("exit", () => reject(new Error(`Chromium ne démarre pas : ${text.slice(-400)}`)))
    })
    return chromium.connectOverCDP(endpoint)
  }

  async function prepare(page: Page): Promise<CDPSession> {
    const session = await page.context().newCDPSession(page)
    const { width, height, mobile } = screen
    await session.send("Emulation.setDeviceMetricsOverride", { width, height, mobile, deviceScaleFactor: 2 })
    if (mobile) {
      await session.send("Emulation.setTouchEmulationEnabled", { enabled: true })
      await session.send("Emulation.setUserAgentOverride", { userAgent: ANDROID })
    }
    page.on("pageerror", (error) => problems.push(`erreur : ${error.message}`))
    page.on("console", (message) => {
      if (/Content Security Policy|Hydration|hydrat/i.test(message.text())) problems.push(message.text())
    })
    return session
  }

  const context = () => {
    const found = browser?.contexts()[0]
    if (!found) throw new Error("téléphone éteint")
    return found
  }

  return {
    problems,
    context,
    async open(url: string): Promise<Page> {
      browser ??= await start()
      const page = await context().newPage()
      await prepare(page)
      await page.goto(url)
      return page
    },
    prepare,
    async blank(): Promise<Page> {
      browser ??= await start()
      return context().newPage()
    },
    /** Fermé proprement : le navigateur finit d'écrire, cookies compris (Android le demande aussi quand l'app passe derrière). */
    async close(): Promise<void> {
      const closing = child
      if (!closing || !browser) return
      const gone = new Promise((resolve) => closing.once("exit", resolve))
      await (await browser.newBrowserCDPSession()).send("Browser.close")
      await gone
      browser = null
      child = null
    },
    /** Tué net : ni « unload », ni transaction finie. Le disque de la machine, lui, reste allumé. */
    async kill(): Promise<void> {
      const dying = child
      if (!dying?.pid) return
      const gone = new Promise((resolve) => dying.once("exit", resolve))
      process.kill(-dying.pid, "SIGKILL")
      await gone
      await browser?.close().catch(() => undefined)
      browser = null
      child = null
    },
    async throwAway(): Promise<void> {
      await this.kill()
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    },
  }
}

export type Phone = ReturnType<typeof createPhone>
