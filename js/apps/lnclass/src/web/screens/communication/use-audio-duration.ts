import { type ChangeEvent, useEffect, useRef, useState } from "react"

/** Durée en secondes, au dixième, à la française : « 11 », « 11,1 ». */
const shown = (seconds: number): string => (Math.round(seconds * 10) / 10).toString().replace(".", ",")

/**
 * `communication--audio-duration` : au choix d'un fichier, sa durée se lit avant l'envoi ; au-delà de `max`, un message sous le champ,
 * qui devient invalide. Le serveur mesure toujours : une durée illisible ne bloque rien ici.
 */
export function useAudioDuration({ max, message }: { max: number; message: (duration: string) => string }) {
  const [status, setStatus] = useState("")
  /** Le fichier du dernier contrôle ; un contrôle périmé ne dit plus rien. */
  const checked = useRef<File | null>(null)
  useEffect(
    () => () => {
      checked.current = null
    },
    [],
  )

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const say = (text: string) => {
      setStatus(text)
      input.setCustomValidity(text)
    }
    const file = input.files?.[0] ?? null
    checked.current = file
    say("")
    if (!file) return

    // Chaque contrôle a sa propre URL d'objet : un contrôle périmé ne révoque pas la suivante.
    const url = URL.createObjectURL(file)
    const player = document.createElement("audio")
    player.preload = "metadata"
    player.addEventListener("loadedmetadata", () => {
      URL.revokeObjectURL(url)
      if (checked.current === file && Number.isFinite(player.duration) && player.duration > max) say(message(shown(player.duration)))
    })
    player.addEventListener("error", () => URL.revokeObjectURL(url))
    player.src = url
    player.load()
  }
  return { status, onChange }
}
