import { createHash } from "node:crypto"

/** 16 hexadécimaux du SHA-256 du JSON aux clés triées, comme OfflinePackQuery.digest. */
export const packDigest = (questions: unknown): string =>
  createHash("sha256")
    .update(JSON.stringify(canonical(questions)))
    .digest("hex")
    .slice(0, 16)

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value === null || typeof value !== "object") return value
  const sorted = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))
  return Object.fromEntries(sorted.map(([key, item]) => [key, canonical(item)]))
}
