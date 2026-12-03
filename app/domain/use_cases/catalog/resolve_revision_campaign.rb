# 🧠 DOMAINE · UseCases::Catalog::ResolveRevisionCampaign
# Rôle : l'adresse courte d'une fiche invitée, sans compte : la campagne si elle est ouverte et sa notion et sa leçon publiées
# ADR  : 0152 · CA-02 (campagne fermée ou contenu retiré : introuvable), CA-07
module UseCases
  module Catalog
    class ResolveRevisionCampaign
      def initialize(campaigns:)
        @campaigns = campaigns
      end

      # short_path : l'adresse lue dans l'URL, toute casse. → Result(RevisionCampaign) | :not_found
      def call(short_path:)
        path = Entities::Catalog::RevisionShortPath.normalize(short_path)
        return Shared::Result.failure(:not_found) unless path.match?(Entities::Catalog::RevisionShortPath::FORMAT)

        campaign = @campaigns.find_by_short_path(short_path: path)
        return Shared::Result.failure(:not_found) unless campaign&.open_to_guests? && campaign.destination_url

        Shared::Result.success(campaign)
      end
    end
  end
end
