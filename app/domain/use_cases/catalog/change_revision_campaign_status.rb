# 🧠 DOMAINE · UseCases::Catalog::ChangeRevisionCampaignStatus
# Rôle : l'équipe ouvre (publie) ou ferme une campagne ; on n'ouvre qu'une campagne dont la notion et la leçon sont publiées
# ADR  : 0152 · UDR : 0191
module UseCases
  module Catalog
    class ChangeRevisionCampaignStatus
      TARGETS = %w[active closed].freeze

      def initialize(campaigns:, policy:, clock:)
        @campaigns = campaigns
        @policy = policy
        @clock = clock
      end

      # status : "active" | "closed" → Result(RevisionCampaign) | :forbidden | :not_found | :conflict (base: [:unavailable])
      def call(actor:, public_id:, status:)
        raise ArgumentError, "état inconnu : #{status}" unless TARGETS.include?(status)

        allowed = @policy.call(actor:)
        return allowed if allowed.failure?

        campaign = @campaigns.find(public_id:)
        return Shared::Result.failure(:not_found) if campaign.nil?
        return Shared::Result.failure(:conflict, errors: { base: [ :unavailable ] }) if status == "active" && !campaign.available

        published_at = @clock.now if status == "active" && campaign.published_at.nil?
        Shared::Result.success(@campaigns.change_status(id: campaign.id, status:, published_at:))
      end
    end
  end
end
