/** Le programme d'arrière-plan : page hors ligne, fichiers gardés, notifications. Jamais en développement, où tout change. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return
  navigator.serviceWorker
    .register("/service-worker.js", { scope: "/" })
    .catch((error: unknown) => console.warn("programme d'arrière-plan refusé", error))
}
