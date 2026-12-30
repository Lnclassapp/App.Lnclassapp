const MAX_MEGABYTES = 1

export const ProfilePhoto = {
  CONTENT_TYPES: { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" },
  MAX_MEGABYTES,
  MAX_BYTES: MAX_MEGABYTES * 1024 * 1024,
  MAX_SIDE: 1024,
} as const
