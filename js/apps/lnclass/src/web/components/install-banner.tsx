import { useEffect, useRef, useState } from "react"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { closeDialog, openDialog } from "#web/lib/dialog.ts"
import { reportBrowserEvent } from "#web/lib/share.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { readStored, store } from "#web/lib/storage.ts"
import { Button } from "./button.tsx"
import { untilAlone } from "./first-exercise-prompt.tsx"
import { Icon } from "./icon.tsx"
import { Modal } from "./modal.tsx"

const t = scope(navigation, "shared.navigation.install_banner")
const ID = "install_banner"
const LATER_KEY = "lnclass.install.later_until"
const LATER_MS = 3 * 24 * 60 * 60 * 1000
const COMPUTER = "(min-width: 64rem)"
const STEPS = [
  { key: "ios_share", icon: "arrow-up-on-square" },
  { key: "ios_add", icon: "plus-circle" },
] as const

type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
const isInstall = (event: Event): event is InstallEvent => "prompt" in event && "userChoice" in event

// Chrome l'envoie une seule fois, souvent avant l'accueil : gardé pour toute la visite.
let deferred: InstallEvent | null = null
const keep = (event: Event) => {
  event.preventDefault()
  if (isInstall(event)) deferred = event
}
if (typeof window !== "undefined") window.addEventListener("beforeinstallprompt", keep)

const isInstalled = () =>
  window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true)
const isSafariOnIos = () => /iPhone|iPad/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent)

/** `shared/navigation/install_banner` : proposé au téléphone, 3 jours de silence après « Plus tard ». */
export function InstallBanner({ role }: { role: "student" | "teacher" | "school_admin" }) {
  const { app } = useShell()
  const [platform, setPlatform] = useState<"android" | "ios" | null>(null)
  const done = useRef(false)

  useEffect(() => {
    if (app || isInstalled()) return
    let gone = false
    const show = async (target: "android" | "ios") => {
      setPlatform(target)
      await untilAlone(ID, () => gone)
      if (!gone) openDialog(ID)
    }
    const offer = () => void show("android")
    const installed = () => {
      reportBrowserEvent("pwa_installed")
      done.current = true
      closeDialog(ID)
    }
    window.addEventListener("appinstalled", installed)
    if (!window.matchMedia(COMPUTER).matches && Number(readStored("local", LATER_KEY) ?? 0) <= Date.now()) {
      if (isSafariOnIos()) void show("ios")
      else {
        if (deferred) offer()
        window.addEventListener("beforeinstallprompt", offer)
      }
    }
    return () => {
      gone = true
      window.removeEventListener("beforeinstallprompt", offer)
      window.removeEventListener("appinstalled", installed)
    }
  }, [app])

  const install = async () => {
    const event = deferred
    deferred = null
    const outcome =
      event &&
      (await event
        .prompt()
        .then(() => event.userChoice)
        .catch((error: unknown) => console.warn("installation non proposée", error)))
    done.current = outcome?.outcome === "accepted"
    closeDialog(ID)
  }
  if (app) return null
  return (
    <Modal
      id={ID}
      title={t(`.title.${role}`)}
      size="sm"
      placement="sheet"
      onClose={() => {
        if (!done.current) store("local", LATER_KEY, String(Date.now() + LATER_MS))
      }}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeDialog(ID)}>
            {t(".later")}
          </Button>
          <Button icon="arrow-down-tray" hidden={platform !== "android"} onClick={install}>
            {t(".install")}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <img src="/icon-192.png" alt="" width={48} height={48} className="size-12 shrink-0 rounded-ln" />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-mute">{t(`.body.${role}`)}</p>
          <ol className="mt-3 grid gap-2 text-sm text-ink" hidden={platform !== "ios"}>
            {STEPS.map(({ key, icon }, index) => (
              <li key={key} className="flex items-center gap-2">
                <span
                  className="grid size-6 place-items-center rounded-full bg-brand-soft text-xs font-medium text-brand-strong"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <span>{t.rich(`.${key}.${role}_html`, {})}</span>
                <Icon name={icon} size="sm" />
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Modal>
  )
}
