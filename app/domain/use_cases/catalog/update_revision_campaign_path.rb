# 🧠 DOMAINE · UseCases::Catalog::UpdateRevisionCampaignPath
# Rôle : l'équipe change l'adresse courte d'une campagne jamais publiée ; publiée une fois, l'adresse reste la sienne
# ADR  : 0152 (adresse de publication) · UDR : 0191
module UseCases
  module Catalog
    class UpdateRevisionCampaignPath
      def initialize(campaigns:, policy:)
        @campaigns = campaigns
        @policy = policy
      end

      # → Result(RevisionCampaign) | :forbidden | :not_found | :invalid | :conflict (short_path: [:taken | :published])
      def call(actor:, public_id:, short_path:)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?

        campaign = @campaigns.find(public_id:)
        return Shared::Result.failure(:not_found) if campaign.nil?
        return Shared::Result.failure(:conflict, errors: { short_path: [ :published ] }) unless campaign.path_editable?

        path = Entities::Catalog::RevisionShortPath.normalize(short_path)
        error = Entities::Catalog::RevisionShortPath.error(path)
        return Shared::Result.failure(:invalid, errors: { short_path: [ error ] }) if error
        return Shared::Result.success(campaign) if path == campaign.short_path

        @campaigns.update_short_path(id: campaign.id, short_path: path)
      end
    end
  end
end
