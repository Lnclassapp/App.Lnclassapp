# 🧠 DOMAINE · UseCases::Catalog::ReplaceRevisionCampaignDestination
# Rôle : l'équipe remplace le groupe WhatsApp d'une campagne ; une invitation invalide laisse le groupe actif en service
# ADR  : 0152 (destination WhatsApp) · UDR : 0191 · CA-06, CA-08
module UseCases
  module Catalog
    class ReplaceRevisionCampaignDestination
      def initialize(campaigns:, policy:, clock:)
        @campaigns = campaigns
        @policy = policy
        @clock = clock
      end

      # → Result(RevisionCampaign) | :forbidden | :not_found | :invalid (whatsapp_url: [:blank | :invalid])
      def call(actor:, public_id:, whatsapp_url:)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?

        campaign = @campaigns.find(public_id:)
        return Shared::Result.failure(:not_found) if campaign.nil?

        invite = Entities::Catalog::WhatsappInvite.normalize(whatsapp_url)
        return Shared::Result.failure(:invalid, errors: { whatsapp_url: [ whatsapp_url.to_s.strip.empty? ? :blank : :invalid ] }) if invite.nil?
        return Shared::Result.success(campaign) if invite == campaign.destination_url

        Shared::Result.success(@campaigns.add_destination(id: campaign.id, invite:, author_id: actor.user_id, at: @clock.now))
      end
    end
  end
end
