# 🌐 DELIVERY · Catalog::RevisionCampaignGroupsController — le lien d'action « Rejoindre le groupe » d'une fiche invitée
# Rôle : résout le groupe WhatsApp actif de la campagne à chaque clic, redirection temporaire jamais mise en cache ; un lien
#        déjà imprimé ou partagé suit le groupe remplacé par l'équipe. L'emplacement (from) est mesuré au lot C
# ADR  : 0152 (destination WhatsApp) · PRD : CA-02, CA-06
module Catalog
  class RevisionCampaignGroupsController < PublicController
    include RevisionJourney

    def show
      result = UseCases::Catalog::ResolveRevisionCampaign.new(campaigns: Repositories::Catalog::RevisionCampaignRepository.new)
                                                         .call(short_path: slug_param(:short_path))
      return render_not_found if result.failure?

      @campaign = result.value
      record_group_click
      response.headers["Cache-Control"] = "no-store"
      redirect_to result.value.destination_url, allow_other_host: true, status: :found
    end

    private

    def record_group_click
      return unless @origin && @trackable_visit && !@visit_throttled && !prefetched_revision?

      journey = stored_revision_journey || remember_revision_journey
      placement = %w[sheet result print].include?(params[:from]) ? params[:from] : "unknown"
      destination_id = @campaign.destination_id
      record_revision_event("whatsapp_group_clicked", journey:, key: "#{journey.fetch('journey_id')}:#{placement}:#{destination_id}",
                            placement:, destination_id:)
    end
  end
end
