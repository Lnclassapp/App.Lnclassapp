/** Empreinte du dossier des images, posée par `vite.config.ts`. */
declare const __ASSETS_VERSION__: string

declare module "@fonts/*" {
  const url: string
  export default url
}

/** Les 11 modules de figures de Rails, repris tels quels (`app/javascript/lib/figures`). */
declare module "@figures/*" {
  type Figure = { redraw(params: Record<string, unknown>): void; destroy(): void; interactive?: boolean }
  export function create(
    canvas: HTMLElement,
    params: Record<string, unknown>,
    options: { announce(text: string): void; controls: readonly unknown[] },
  ): Figure | Promise<Figure>
}

/** Ce que l'éditeur utilise de Trix, livré sans types. */
declare module "trix" {
  export type TrixAttachment = {
    id: number
    file?: File
    getAttribute(name: string): string | undefined
    setAttributes(attributes: Record<string, unknown>): void
    setUploadProgress(percent: number): void
    getFilename(): string | undefined
    getURL(): string | undefined
    remove(): void
  }
  type Location = { index: number; offset: number }
  export type TrixRange = Location | readonly [Location | undefined, (Location | undefined)?] | null | undefined
  export type TrixEditorElement = HTMLElement & {
    toolbarElement?: HTMLElement
    editor: {
      insertFile(file: File): void
      getDocument(): { getAttachments(): unknown[]; getAttachmentById(id: number): unknown }
    }
    editorController?: {
      selectionManager: {
        lockedLocationRange?: unknown
        setLocationRange(range: TrixRange): void
        updateCurrentLocationRange(range: TrixRange): void
      }
    }
  }
  const Trix: { config: { lang: Record<string, string>; attachments: { preview: { caption: { name: boolean; size: boolean } } } } }
  export default Trix
}
