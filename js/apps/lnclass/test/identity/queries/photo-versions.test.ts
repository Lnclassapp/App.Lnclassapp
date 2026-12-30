import { expect, it } from "vitest"
import { PhotoVersions } from "#server/infrastructure/identity/queries/photo-versions.ts"
import { attachPhoto, student, withDatabase, withPhotoFolder } from "./support.ts"

withDatabase()
withPhotoFolder()

it("une version par compte avec photo, sûre dans une adresse, qui change avec le fichier", async () => {
  const withPhoto = await student()
  const without = await student()
  const versions = () => PhotoVersions.for({ userIds: [withPhoto.id, without.id] })
  await attachPhoto(withPhoto)

  const first = await versions()
  expect([...first.keys()]).toEqual([withPhoto.id])
  expect(first.get(withPhoto.id)).toMatch(/^[A-Za-z0-9_-]{22}$/)

  await attachPhoto(withPhoto, "photo.png")
  const second = await versions()
  expect(second.get(withPhoto.id)).toMatch(/^[A-Za-z0-9_-]{22}$/)
  expect(second.get(withPhoto.id)).not.toBe(first.get(withPhoto.id))
  expect((await PhotoVersions.for({ userIds: [] })).size).toBe(0)
})

it.each([
  ["1B2M2Y8AsgTpgAmY7PhCfg==", "1B2M2Y8AsgTpgAmY7PhCfg"],
  ["a+b/", "a-b_"],
  [null, null],
])("of : l'empreinte %s devient la version %s", (checksum, version) => {
  expect(PhotoVersions.of(checksum)).toBe(version)
})
