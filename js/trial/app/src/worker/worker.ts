// Le service worker : ouvre l'app sans réseau et envoie les copies app fermée. Écrit à la main, sans bibliothèque.
import { announce, COPIES_SYNC } from "../lib/channel.ts"
import type { WorkerMessage, WorkerVersion } from "../pwa/messages.ts"
import { createShell, type Precache } from "./shell.ts"
import { flushInBackground } from "./sync.ts"

// Remplacé par la liste des fichiers du build (scripts/pwa.ts).
declare const __PRECACHE__: Precache

type SyncEvent = ExtendableEvent & { tag: string }
const worker = self as unknown as ServiceWorkerGlobalScope
const isSync = (event: Event): event is SyncEvent => "tag" in event && "waitUntil" in event

const shell = createShell({
  precache: __PRECACHE__,
  origin: worker.location.origin,
  caches: worker.caches,
  fetch: (request) => fetch(request),
  openPages: async () => (await worker.clients.matchAll({ type: "window", includeUncontrolled: true })).length,
})

worker.addEventListener("install", (event) => event.waitUntil(shell.install()))

// claim : à la toute première visite, la page ouverte trouve déjà ses fichiers ici, même si le serveur change de version.
worker.addEventListener("activate", (event) => event.waitUntil(shell.activate().then(() => worker.clients.claim())))

worker.addEventListener("fetch", (event) => {
  const response = shell.respond(event.request)
  if (!response) return
  event.respondWith(response)
  if (event.request.mode === "navigate") event.waitUntil(response.then(shell.sweep, () => undefined))
})

worker.addEventListener("sync", (event: Event) => {
  if (!isSync(event) || event.tag !== COPIES_SYNC) return
  event.waitUntil(flushInBackground().finally(() => announce("copies")))
})

worker.addEventListener("message", (event) => {
  const message: WorkerMessage = event.data
  if (message === "skip-waiting") event.waitUntil(worker.skipWaiting())
  if (message === "version") event.ports[0]?.postMessage(__PRECACHE__.version satisfies WorkerVersion)
})
