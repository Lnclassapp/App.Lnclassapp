# 🌐 DELIVERY · Catalog::RevisionCampaignGroupsController — le lien d'action « Rejoindre le groupe » d'une fiche invitée
# Rôle : résout le groupe WhatsApp actif de la campagne à chaque clic, redirection temporaire jamais mise en cache ; un lien
#        déjà imprimé ou partagé suit le groupe remplacé par l'équipe. L'emplacement (from) est mesuré au lot C
# ADR  : 0152 (destination WhatsApp) · PRD : CA-02, CA-06
module Catalog
  class RevisionCampaignGroupsController < PublicController
    def show
      result = UseCases::Catalog::ResolveRevisionCampaign.new(campaigns: Repositories::Catalog::RevisionCampaignRepository.new)
                                                         .call(short_path: slug_param(:short_path))
      return render_not_found if result.failure?

      response.headers["Cache-Control"] = "no-store"
      redirect_to result.value.destination_url, allow_other_host: true, status: :found
    end
  end
end
