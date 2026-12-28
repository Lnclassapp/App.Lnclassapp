/** Les membres de l'équipe à qui confier une école ou une relance. */
export interface AssignableMembers {
  call(): Promise<readonly { readonly userId: number }[]>
}

export const isAssignable = async (members: AssignableMembers, userId: number | null): Promise<boolean> =>
  (await members.call()).some((member) => member.userId === userId)
