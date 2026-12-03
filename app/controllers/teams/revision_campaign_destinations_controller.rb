# 🌐 DELIVERY · Teams::RevisionCampaignDestinationsController
# Rôle : « Remplacer le lien » WhatsApp d'une campagne ; une invitation mal formée garde le groupe actif, avec l'erreur sur le champ
# ADR  : 0152 (destination WhatsApp) · UDR : 0191 · PRD : CA-06, CA-08
module Teams
  class RevisionCampaignDestinationsController < BaseController
    def update
      whatsapp_url = params.dig(:revision_campaign, :whatsapp_url).to_s
      result = UseCases::Catalog::ReplaceRevisionCampaignDestination.new(campaigns: repository, policy: Policies::Catalog::ManageContentPolicy.new,
                                                                          clock: Time.zone)
                                                                     .call(actor: current_actor, public_id: params[:revision_campaign_public_id], whatsapp_url:)
      return render_error_page(result.code) if result.code.in?(%i[forbidden not_found])
      if result.success?
        return redirect_to(edit_teams_revision_campaign_path(params[:revision_campaign_public_id]), notice: t(".done"), status: :see_other)
      end

      @campaign = repository.find(public_id: params[:revision_campaign_public_id])
      @form = Dtos::Catalog::RevisionCampaignInput.new(short_path: @campaign.short_path)
      @whatsapp_form = Dtos::Catalog::RevisionCampaignInput.new(whatsapp_url:)
      result.errors.each { |attribute, codes| codes.each { @whatsapp_form.errors.add(attribute, it) } }
      render "teams/revision_campaigns/edit", status: :unprocessable_entity
    end

    private

    def repository = @repository ||= Repositories::Catalog::RevisionCampaignRepository.new
  end
end
