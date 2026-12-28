import { expect, test } from "vitest"
import { ManageOwnPolicy } from "../../../src/communication/policies/manage-own-policy.ts"
import { ArchiveMessage } from "../../../src/communication/use-cases/archive-message.ts"
import { codeOf, DAY, unwrap, utc, World } from "../fakes.ts"

const NOW = utc(2026, 10, 3, 9)

const setup = () => {
  const world = new World()
  const lauriers = world.school()
  const kamate = world.account("school_admin", { schools: [lauriers] })
  const archive = async (account: typeof kamate, { publicId }: { publicId: string }) =>
    new ArchiveMessage({ messages: world.repository, policy: new ManageOwnPolicy() }).call({
      actor: await world.actorOf(account),
      publicId,
    })
  return { world, lauriers, kamate, archive }
}

test("retirée pendant que son auteur l'archivait, elle reste retirée : conflict", async () => {
  const { world, kamate, archive } = setup()
  const message = world.message(kamate)
  world.race = () => world.commitElsewhere(message.id, { status: "withdrawn", withdrawnAt: NOW, withdrawnById: 9 })

  expect(codeOf(await archive(kamate, message))).toBe("conflict")
  expect(world.reload(message)).toMatchObject({ status: "withdrawn", withdrawnById: 9 })
})

test("AN-19 : son auteur archive une annonce publiée, programmée ou en brouillon", async () => {
  const { world, kamate, archive } = setup()
  const publishedAt = new Date(NOW.getTime() + 2 * DAY)
  const live = world.message(kamate)
  const draft = world.message(kamate, { status: "draft", publishedAt: null })
  const messages = [live, world.message(kamate, { status: "scheduled", publishedAt }), draft]

  for (const message of messages) expect(unwrap(await archive(kamate, message)).status, message.status).toBe("archived")
  expect(world.statuses(messages)).toEqual(["archived", "archived", "archived"])
  expect(world.reload(live).endsAt).toEqual(live.endsAt)
  expect(world.reload(draft).endsAt, "un brouillon s'archive sans date de fin").toBeNull()
})

test("AN-19 : archivée, elle ne s'archive plus", async () => {
  const { world, kamate, archive } = setup()

  expect(codeOf(await archive(kamate, world.message(kamate, { status: "archived" })))).toBe("conflict")
})

test("AN-15 : une autre direction, l'équipe et un enseignant reçoivent not_found ; rien ne change", async () => {
  const { world, lauriers, kamate, archive } = setup()
  const message = world.message(kamate)
  const others = [
    world.account("school_admin", { schools: [lauriers] }),
    world.account("team"),
    world.account("teacher", { schools: [lauriers] }),
  ]

  for (const other of others) expect(codeOf(await archive(other, message)), other.role).toBe("not_found")
  expect(world.reload(message).status).toBe("published")
})

test("une annonce inconnue : not_found", async () => {
  const { kamate, archive } = setup()

  expect(codeOf(await archive(kamate, { publicId: "inconnue" }))).toBe("not_found")
})
