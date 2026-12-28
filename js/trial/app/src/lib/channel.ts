// Ce que se disent les onglets, l'app installée et le service worker d'un même téléphone.
/** session : l'élève connecté a changé ; copies : la file a bougé. */
export type Signal = "session" | "copies"

const NAME = "lnclass-trial"

/** Envoyer depuis un canal fermé juste après : le message part quand même. */
export function announce(signal: Signal): void {
  const channel = new BroadcastChannel(NAME)
  channel.postMessage(signal)
  channel.close()
}

/** On n'entend jamais ses propres messages si l'on garde le canal qui les envoie. */
export function openChannel(onSignal: (signal: Signal) => void): { announce: (signal: Signal) => void; close: () => void } {
  const channel = new BroadcastChannel(NAME)
  channel.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (data === "session" || data === "copies") onSignal(data)
  }
  return { announce: (signal) => channel.postMessage(signal), close: () => channel.close() }
}

export const COPIES_LOCK = "lnclass-trial-copies"
export const COPIES_SYNC = "lnclass-trial-copies"

/** Un seul envoi à la fois sur tout le téléphone : page, second onglet, service worker. */
export const oneAtATime = <T>(run: () => Promise<T>): Promise<T> => navigator.locks.request(COPIES_LOCK, run) as Promise<T>
