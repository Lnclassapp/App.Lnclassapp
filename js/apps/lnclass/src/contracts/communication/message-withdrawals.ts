/** POST /announcements/:public_id/withdrawal : la ligne quitte la liste sur place, avec ce message. */
export type WithdrawalReply = { flash: { kind: "notice"; message: string } }
