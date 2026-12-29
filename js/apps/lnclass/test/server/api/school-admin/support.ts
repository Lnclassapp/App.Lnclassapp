import { expectRights, signInAs } from "../../../support/index.ts"

type Route = Parameters<typeof expectRights>[0]

/** Les refus de l'espace direction : visiteur, autres rôles, et une direction sans établissement. */
export async function expectOwnSchoolOnly(route: Route, body?: object): Promise<void> {
  const given = body && { body }
  await expectRights(route, { visitor: 401, student: 403, teacher: 403, team: 403 }, { ...given })
  await expectRights(route, { school_admin: 403 }, { ...given, options: { schoolId: null } })
}

type Options = NonNullable<Parameters<typeof signInAs>[2]>
/** Une direction connectée de l'établissement donné, chef d'établissement par défaut. */
export const direction = (school: { id: number }, position: Options["position"] = "head", user: Parameters<typeof signInAs>[1] = {}) =>
  signInAs("school_admin", user, { schoolId: school.id, position })
