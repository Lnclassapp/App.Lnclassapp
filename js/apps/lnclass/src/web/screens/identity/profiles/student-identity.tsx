import type { StudentProfileModel } from "#contracts/identity/profiles.ts"
import { Avatar } from "#web/components/avatar.tsx"

/** La carte bleue de l'élève, dès lg : la photo ou les initiales, et le nom seul. */
export const StudentIdentity = ({
  publicId,
  displayName,
  photoUrl,
}: Pick<StudentProfileModel, "publicId" | "displayName" | "photoUrl">) => (
  <section
    id="profile_identity"
    aria-labelledby="profile_identity_name"
    className="rounded-card bg-brand p-5 text-on-brand shadow-pop sm:p-6 lg:col-span-2"
  >
    <div className="flex min-w-0 items-center gap-4">
      {/* Le nom est écrit à côté : l'avatar est décoratif ici. */}
      <span aria-hidden="true" className="shrink-0 rounded-full ring-4 ring-white">
        <Avatar name={displayName} src={photoUrl} size="xl" toneSeed={publicId} addPhoto />
      </span>
      <div className="min-w-0">
        <h2 id="profile_identity_name" className="font-display text-2xl leading-tight font-medium break-words">
          {displayName}
        </h2>
      </div>
    </div>
  </section>
)
