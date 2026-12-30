import { db } from "@lnclass/db"

/** Les numéros laissés pour recevoir la fiche imprimable, une fois par campagne. */
export class RevisionCampaignContactRepository {
  async add({ campaignId, phone }: { campaignId: number; phone: string }): Promise<void> {
    await db()
      .insertInto("revision_campaign_contacts")
      .values({ revision_campaign_id: campaignId, phone, created_at: new Date() })
      .onConflict((conflict) => conflict.columns(["revision_campaign_id", "phone"]).doNothing())
      .execute()
  }
}
