import type { MiddlewareHandler } from "hono"
import { bodyLimit } from "hono/body-limit"
import { HTTPException } from "hono/http-exception"
import type { ZodType } from "zod"
import type { AppContext, AppEnv } from "./env.ts"
import { refuse } from "./error-pages.ts"

/** http_content_length_limit de Puma : 50 Mo de fichiers d'import et leurs champs. Une route peut demander moins (limitBody). */
export const MAX_BODY_BYTES = 55 * 1024 * 1024
/** Rack::Utils.multipart_file_limit. */
const MAX_FILES = 128

/** Refuse un corps trop gros avant de le lire, avec ou sans Content-Length. 413, comme Puma. */
export const limitBody =
  (maxSize: number): MiddlewareHandler<AppEnv> =>
  (c, next) =>
    bodyLimit({ maxSize, onError: () => refuse(c, 413, "too_large") })(c, next)

/**
 * Le corps JSON, contrôlé par son schéma. Un corps illisible ou d'une autre forme que prévu répond 400, comme params.expect.
 * Une saisie fausse mais bien formée (vide, trop longue…) reste au use case : elle répond 422, avec son texte.
 */
export async function readJson<T>(c: AppContext, schema: ZodType<T>): Promise<T> {
  let raw: unknown
  try {
    const body = await c.req.text()
    raw = body === "" ? {} : JSON.parse(body)
  } catch (error) {
    if (error instanceof SyntaxError) throw new HTTPException(400, { cause: error })
    throw error
  }
  return parsed(raw, schema)
}

/** Les paramètres d'adresse (« ?page=2 ») : la dernière valeur d'un nom répété, comme Rack. */
export function readQuery<T>(c: AppContext, schema: ZodType<T>): T {
  return parsed(Object.fromEntries(Object.entries(c.req.queries()).map(([name, values]) => [name, values?.at(-1) ?? ""])), schema)
}

export type Upload = { readonly filename: string; readonly contentType: string; readonly bytes: Uint8Array }
export type MultipartForm = {
  /** Les champs texte ; la dernière valeur d'un nom répété. */
  readonly fields: Readonly<Record<string, string>>
  /** Le fichier d'un champ, null s'il manque ou si le champ est du texte (requête forgée). */
  readonly file: (name: string) => Upload | null
  readonly files: (name: string) => readonly Upload[]
  readonly values: (name: string) => readonly string[]
}

/** Un formulaire avec fichiers (multipart/form-data). Le nom et le type viennent du client : seuls les octets font foi. */
export async function readMultipart(c: AppContext): Promise<MultipartForm> {
  if (!mediaType(c).startsWith("multipart/form-data")) throw new HTTPException(415)
  let form: FormData
  try {
    form = await c.req.formData()
  } catch (error) {
    if (error instanceof TypeError) throw new HTTPException(400, { cause: error }) // corps mal formé
    throw error
  }
  const fields: Record<string, string> = Object.create(null)
  const uploads = new Map<string, Upload[]>()
  let count = 0
  for (const [name, value] of form.entries()) {
    if (typeof value === "string") {
      fields[name] = value
      continue
    }
    // Un champ fichier laissé vide arrive sans nom et sans octets.
    if (value.name === "" && value.size === 0) continue
    if (++count > MAX_FILES) throw new HTTPException(400)
    const upload = { filename: value.name, contentType: value.type, bytes: new Uint8Array(await value.arrayBuffer()) }
    uploads.set(name, [...(uploads.get(name) ?? []), upload])
  }
  const files = (name: string): readonly Upload[] => uploads.get(name) ?? []
  const values = (name: string): string[] => form.getAll(name).filter((value) => typeof value === "string")
  return { fields, files, values, file: (name) => files(name).at(-1) ?? null }
}

export const mediaType = (c: AppContext): string => (c.req.header("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? ""

function parsed<T>(raw: unknown, schema: ZodType<T>): T {
  const result = schema.safeParse(raw)
  if (!result.success) throw new HTTPException(400, { cause: result.error })
  return result.data
}
