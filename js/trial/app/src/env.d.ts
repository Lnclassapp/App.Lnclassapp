declare module "@figures/*" {
  type Drawing = { redraw?: (values: Record<string, unknown>) => void; destroy?: () => void; interactive?: boolean }
  type Hooks = { announce?: (text: string) => void; controls?: unknown[] }
  export function create(canvas: HTMLElement, params: Record<string, unknown>, hooks?: Hooks): Drawing | Promise<Drawing>
}

/** Écrit au build : APP_VERSION. */
declare const __APP_VERSION__: string
