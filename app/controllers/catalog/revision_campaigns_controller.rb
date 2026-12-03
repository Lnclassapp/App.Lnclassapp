# 🌐 DELIVERY · Catalog::RevisionCampaignsController — la fiche d'une campagne, sans compte (lnclass.com/r1 ou /r/r1)
# Rôle : résout l'adresse courte à chaque accès ; campagne fermée, notion ou leçon retirée : introuvable. Pas de redirection :
#        les paramètres d'attribution (src, utm_campaign) restent sur la visite
# ADR  : 0152 · UDR : 0191 · PRD : CA-02, CA-07 (les questions et la correction : lot A)
module Catalog
  class RevisionCampaignsController < PublicController
    def show
      result = UseCases::Catalog::ResolveRevisionCampaign.new(campaigns: Repositories::Catalog::RevisionCampaignRepository.new)
                                                         .call(short_path: slug_param(:short_path))
      return render_not_found if result.failure?

      @campaign = result.value
    end
  end
end
