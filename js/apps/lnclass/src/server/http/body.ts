import { MIMEType } from "node:util"
import type { MiddlewareHandler } from "hono"
import { bodyLimit } from "hono/body-limit"
import { HTTPException } from "hono/http-exception"
import type { ZodType } from "zod"
import { t } from "#i18n/server.ts"
import type { AppContext, AppEnv } from "./env.ts"

const MIB = 1024 * 1024
/** Une route qui ne dit rien (mountRoutes). Le plus long corps légitime sans fichier, un article de 100 000 signes, fait moins de 600 Ko. */
export const DEFAULT_BODY_BYTES = MIB
/** Une image ou un son. La règle est de 1 ou 2 Mo : la marge laisse une photo brute de téléphone recevoir le message de son champ. */
export const FILE_BODY_BYTES = 16 * MIB
/** http_content_length_limit de Puma : 50 Mo de fichiers d'import et leurs champs. */
export const MAX_BODY_BYTES = 55 * MIB
/** Rack::Utils.multipart_file_limit et multipart_total_part_limit. */
const MAX_FILES = 128
const MAX_PARTS = 4096
/** RFC 2046. Chercher une limite plus longue dans 16 Mo faits pour lui ressembler bloquait tout le serveur 34 s. */
const MAX_BOUNDARY = 70

/** Lisible sous le formulaire (errors.base) ; 413, comme Puma. */
export const tooLarge = (c: AppContext): Response =>
  c.json({ error: "too_large", errors: { base: [t("teams.imports.error_codes.too_large")] } }, 413)

/**
 * La limite du corps de cette route, comptée avec ou sans Content-Length ; elle remplace DEFAULT_BODY_BYTES et passe après la garde.
 * Au-delà de 1 Mo, elle ne vaut que pour un formulaire avec fichiers : lire 55 Mo de JSON bloquerait tout le serveur.
 */
export function limitBody(maxSize: number, refusal: (c: AppContext) => Response = tooLarge): MiddlewareHandler<AppEnv> {
  const handler: MiddlewareHandler<AppEnv> = async (c, next) => {
    const allowed = mediaType(c) === "multipart/form-data" ? maxSize : Math.min(maxSize, DEFAULT_BODY_BYTES)
    // Ne pas toucher au corps : une lecture commencée puis laissée empêche le serveur de le vider, et coupe la requête suivante de la connexion.
    const announced = c.req.header("transfer-encoding") === undefined ? c.req.header("content-length") : undefined
    if (announced !== undefined) return Number(announced) > allowed ? refusal(c) : next()
    const onError = (): Response => {
      c.header("Connection", "close")
      return refusal(c)
    }
    return bodyLimit({ maxSize: allowed, onError })(c, next)
  }
  limits.add(handler)
  return handler
}
const limits = new WeakSet<object>()
export const isBodyLimit = (handler: object): boolean => limits.has(handler)

/**
 * Le corps JSON, contrôlé par son schéma : illisible, ou refusé par lui, il répond 400. Le schéma dit ce que le contrôleur
 * Rails accepte : params.expect et permit ignorent une valeur d'une autre forme (sentText), et expect veut un champ (someField).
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

/** Un paramètre d'adresse (« ?page=2 ») : la dernière valeur d'un nom répété, comme Rack. c.req.query rend la première. */
export const queryParam = (c: AppContext, name: string): string | undefined => c.req.queries(name)?.at(-1)

/** Un filtre de l'adresse, null s'il est vide. Une liste forgée (« niveau[]=tle ») reste un texte, que rien ne porte : 404, comme en Rails. */
export function presentQuery(c: AppContext, name: string): string | null {
  if (Object.keys(c.req.queries()).some((key) => key.startsWith(`${name}[`))) return `${name}[]`
  const value = queryParam(c, name) ?? ""
  return value.trim() === "" ? null : value
}

/** Les paramètres d'adresse, contrôlés par un schéma : la dernière valeur d'un nom répété, comme Rack. */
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
  const form = await parsedForm(c)
  const fields: Record<string, string> = Object.create(null)
  const uploads = new Map<string, Upload[]>()
  let count = 0
  let text = 0
  for (const [name, value] of form.entries()) {
    if (typeof value === "string") {
      text += Buffer.byteLength(value)
      if (text > DEFAULT_BODY_BYTES) throw new HTTPException(413)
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

/** Les champs texte d'un formulaire, dans l'ordre et répétés s'ils le sont ; au plus 4096, comme Rack. */
export async function readFormEntries(c: AppContext): Promise<[name: string, value: string][]> {
  const isMultipart = mediaType(c) === "multipart/form-data"
  const form = isMultipart ? await parsedForm(c) : new URLSearchParams(await c.req.text())
  const entries: [string, string][] = []
  for (const [name, value] of form.entries()) if (typeof value === "string") entries.push([name, value])
  if (entries.length > MAX_PARTS) throw new HTTPException(400)
  return entries
}

/** Les parties se comptent sur les octets, avant d'en faire des objets : 55 Mo en porteraient un million. */
async function parsedForm(c: AppContext): Promise<FormData> {
  const type = c.req.header("content-type") ?? ""
  const bytes = Buffer.from(await c.req.arrayBuffer())
  try {
    const boundary = new MIMEType(type).params.get("boundary") ?? ""
    if (boundary === "" || boundary.length > MAX_BOUNDARY) throw new HTTPException(400)
    checkParts(bytes, `--${boundary}`)
    return await new Response(bytes, { headers: { "Content-Type": type } }).formData()
  } catch (error) {
    if (error instanceof TypeError) throw new HTTPException(400, { cause: error }) // corps mal formé
    throw error
  }
}

/** Au plus 4096 parties, et 1 Mo pour tous leurs en-têtes : 16 Mo d'en-têtes bloqueraient le serveur 2 s. */
function checkParts(bytes: Buffer, delimiter: string): void {
  let parts = -1 // la dernière limite ferme le formulaire
  let left = DEFAULT_BODY_BYTES
  for (let at = bytes.indexOf(delimiter); at !== -1; at = bytes.indexOf(delimiter, at + delimiter.length)) {
    if (++parts > MAX_PARTS) throw new HTTPException(400)
    const rest = bytes.subarray(at, at + left)
    const end = rest.indexOf("\r\n\r\n")
    if (end === -1 && rest.length === left) throw new HTTPException(413)
    if (end === -1) return // plus aucune partie lisible : la fin du formulaire, ou un corps mal formé que formData refuse
    left -= end
  }
}

export const mediaType = (c: AppContext): string => (c.req.header("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? ""

function parsed<T>(raw: unknown, schema: ZodType<T>): T {
  const result = schema.safeParse(raw)
  if (!result.success) throw new HTTPException(400, { cause: result.error })
  return result.data
}
