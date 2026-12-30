import type { SessionState } from "../entities/session-state.ts"
import type { User } from "../entities/user.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"

/** Le compte d'une session ouverte existe toujours (clé étrangère) ; son absence est une faute, pas un refus. */
export async function sessionAccount(users: UserRepositoryPort, session: SessionState): Promise<User> {
  const user = await users.find({ id: session.userId })
  if (!user) throw new Error(`session ${session.id} sans compte`)
  return user
}
