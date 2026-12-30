import { randomInt } from "node:crypto"

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"

/** SecureRandom.base58 de Rails. */
export const base58 = (length: number): string => Array.from({ length }, () => BASE58[randomInt(BASE58.length)]).join("")

/** Le public_id opaque de 14 caractères (ADR-0029). */
export const newPublicId = (): string => base58(14)
