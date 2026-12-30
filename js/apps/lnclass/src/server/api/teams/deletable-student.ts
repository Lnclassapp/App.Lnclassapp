import type { User } from "@lnclass/domain/identity/entities/user"
import { DeleteUserPolicy } from "@lnclass/domain/identity/policies/delete-user-policy"
import type { AppContext } from "#server/http/env.ts"
import { forbidden, notFound } from "#server/http/responses.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

/**
 * L'élève de l'adresse. La règle avant le compte : un membre qui n'est pas `admin` reçoit 403, que le compte existe ou non (ADR-0038).
 * Un compte inconnu, déjà anonymisé ou qui n'est pas un élève n'a pas de demande de suppression : 404 (ADR-0036 §4).
 */
export async function deletableStudent(c: AppContext): Promise<User | Response> {
  if (!new DeleteUserPolicy().call({ actor: c.var.actor }).ok) return forbidden(c)
  const account = await new UserRepository().findByPublicId({ publicId: c.req.param("user_public_id") ?? "" })
  return account?.isStudent && !account.isAnonymized ? account : notFound(c)
}
