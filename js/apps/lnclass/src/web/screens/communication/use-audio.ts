import { type RefObject, useCallback, useEffect, useRef, useState } from "react"
import { readStored, store } from "#web/lib/storage.ts"

const STORAGE_KEY = "lnclass.announcements.played"
const PLAY_EVENT = "communication--audio:play"
const STATUS_DELAY = 4000

export type AudioState = "new" | "playing" | "played"
export type AnnouncementAudio = {
  player: RefObject<HTMLAudioElement | null>
  state: AudioState
  toggle: () => void
  /** La lecture a échoué il y a moins de quatre secondes : l'écran le dit. */
  failed: boolean
}

/** Les annonces déjà écoutées sur ce téléphone ; null si le texte gardé est illisible. */
function playedKeys(): Record<string, unknown> | null {
  try {
    const kept: unknown = JSON.parse(readStored("local", STORAGE_KEY) || "{}")
    return typeof kept === "object" ? (kept as Record<string, unknown> | null) : null
  } catch {
    return null // texte illisible : comme si rien n'était écouté
  }
}
function remember(key: string): void {
  const played = playedKeys()
  if (played) store("local", STORAGE_KEY, JSON.stringify({ ...played, [key]: true }))
}

/** `communication--audio` : écouter, arrêter, réécouter ; un seul audio à la fois. Sans lecteur posé, ne fait rien. */
export function useAudio(key: string): AnnouncementAudio {
  const player = useRef<HTMLAudioElement>(null)
  const played = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [state, setState] = useState<AudioState>("new")
  const [failed, setFailed] = useState(false)

  const rest = useCallback(() => setState(played.current ? "played" : "new"), [])
  const fail = useCallback(() => {
    player.current?.pause()
    rest()
    setFailed(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setFailed(false), STATUS_DELAY)
  }, [rest])

  useEffect(() => {
    const audio = player.current
    if (!audio) return
    played.current = playedKeys()?.[key] === true
    rest()
    const started = () => {
      played.current = true
      remember(key)
      setState("playing")
    }
    const pauseOthers = (event: Event) => {
      if (!(event instanceof CustomEvent) || event.detail?.key !== key) audio.pause()
    }
    window.addEventListener(PLAY_EVENT, pauseOthers)
    audio.addEventListener("playing", started)
    audio.addEventListener("pause", rest)
    audio.addEventListener("ended", rest)
    audio.addEventListener("error", fail)
    return () => {
      window.removeEventListener(PLAY_EVENT, pauseOthers)
      audio.removeEventListener("playing", started)
      audio.removeEventListener("pause", rest)
      audio.removeEventListener("ended", rest)
      audio.removeEventListener("error", fail)
      audio.pause()
      clearTimeout(timer.current)
    }
  }, [key, rest, fail])

  /** Le fichier ne se télécharge qu'ici. */
  const toggle = () => {
    const audio = player.current
    if (!audio) return
    if (state === "playing") return audio.pause()
    window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: { key } }))
    setState("playing")
    audio.play().catch((error: unknown) => {
      // Une lecture interrompue par pause() (un autre audio lancé) n'est pas un échec.
      if (!(error instanceof Error && error.name === "AbortError")) fail()
    })
  }
  return { player, state, toggle, failed }
}
