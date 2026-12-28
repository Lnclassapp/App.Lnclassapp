// Programme d'arrière-plan : page « hors ligne », fichiers à empreinte gardés, notifications.
// Les pages gardées sur le téléphone de l'élève (hors-connexion complet) viennent avec leur propre lot.
const SHELL = "lnclass-shell-v1"
const ASSETS = "lnclass-assets-v2"
const OFFLINE_FILES = ["/offline.html", "/offline.css", "/icon-192.png"]
const MAX_ASSETS = 200

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(OFFLINE_FILES))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener("activate", (event) => {
  const kept = [SHELL, ASSETS]
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !kept.includes(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== "GET" || url.origin !== self.location.origin) return
  // Le contenu d'un fichier à empreinte ne change jamais ; les images et les icônes portent la leur en paramètre.
  if (url.pathname.startsWith("/assets/") || (/^\/(images|icons)\//.test(url.pathname) && url.searchParams.has("v")))
    event.respondWith(assetFirst(event))
  else if (OFFLINE_FILES.includes(url.pathname)) event.respondWith(fetch(request).catch(() => fromShell(url.pathname)))
  else if (request.mode === "navigate") event.respondWith(fetch(request).catch(() => fromShell("/offline.html")))
})

const fromShell = async (path) => (await (await caches.open(SHELL)).match(path)) || Response.error()

async function assetFirst(event) {
  const { request } = event
  const cache = await caches.open(ASSETS)
  const hit = await cache.match(request.url)
  if (hit) return hit
  const response = await fetch(request)
  if (response.status === 200 && !response.redirected)
    event.waitUntil(
      cache
        .put(request.url, response.clone())
        .then(() => trim(cache))
        .catch((error) => console.error("lnclass : fichier non gardé", error)),
    )
  return response
}

async function trim(cache) {
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((entry) => cache.delete(entry.url)))
}

self.addEventListener("push", (event) => {
  const data = pushPayload(event)
  if (!data) return
  const options = {
    body: data.body,
    icon: "/icon-192.png",
    tag: data.tag,
    data: { url: sameOriginUrl(data.url) || `${self.location.origin}/` },
  }
  event.waitUntil(self.registration.showNotification(data.title, options))
})

function pushPayload(event) {
  try {
    const data = event.data?.json()
    return typeof data?.title === "string" && typeof data.body === "string" ? data : null
  } catch (error) {
    console.warn("lnclass : notification illisible", error)
    return null
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const target = sameOriginUrl(event.notification.data?.url)
  if (!target) return
  const delivery = new URL(target).searchParams.get("push")
  if (delivery) event.waitUntil(reportOpened(delivery))
  event.waitUntil(focusOrOpen(target))
})

const reportOpened = (delivery) =>
  fetch("/api/analytics/browser-events", {
    method: "POST",
    credentials: "same-origin",
    keepalive: true,
    headers: { "Content-Type": "application/json", "X-Lnclass-Request": "1" },
    body: JSON.stringify({ name: "push_opened", delivery }),
  }).catch((error) => console.warn("lnclass : ouverture non comptée", error))

async function focusOrOpen(target) {
  const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find((client) => client.url === target)
  return open ? open.focus() : self.clients.openWindow(target)
}

function sameOriginUrl(value) {
  if (typeof value !== "string" || !URL.canParse(value, self.location.origin)) return null
  const url = new URL(value, self.location.origin)
  return url.origin === self.location.origin ? url.href : null
}
