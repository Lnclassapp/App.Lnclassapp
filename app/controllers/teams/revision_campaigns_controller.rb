# 🌐 DELIVERY · Teams::RevisionCampaignsController
# Rôle : campagnes de fiche invitée : liste, préparation (notion, adresse courte, groupe WhatsApp), adresse avant publication,
#        ouverture et fermeture
# ADR  : 0152 · UDR : 0191 (configuration de la campagne côté équipe) · PRD : CA-07, CA-11
module Teams
  class RevisionCampaignsController < BaseController
    def index
      @campaigns = campaigns_query.call
    end

    def new
      @form = Dtos::Catalog::RevisionCampaignInput.new
      prepare_new
    end

    def create
      @form = Dtos::Catalog::RevisionCampaignInput.new(**params.expect(revision_campaign: %i[notion short_path whatsapp_url]).to_h.symbolize_keys)
      result = UseCases::Catalog::CreateRevisionCampaign.new(campaigns: repository, policy:, clock: Time.zone).call(actor: current_actor, dto: @form)
      prepare_new if result.failure?
      render_result result, form: :new, success: lambda { |campaign|
        redirect_to edit_teams_revision_campaign_path(campaign.public_id), notice: t(".done"), status: :see_other
      }
    end

    def edit
      @campaign = repository.find(public_id: params[:public_id]) or return render_not_found
      @form = Dtos::Catalog::RevisionCampaignInput.new(short_path: @campaign.short_path)
    end

    # L'adresse courte, tant que la campagne n'a jamais été publiée.
    def update
      result = UseCases::Catalog::UpdateRevisionCampaignPath.new(campaigns: repository, policy:)
                                                            .call(actor: current_actor, public_id: params[:public_id],
                                                                  short_path: params.dig(:revision_campaign, :short_path).to_s)
      render_edit_result(result, notice: t(".done"))
    end

    def publish = change_status("active")
    def close = change_status("closed")

    private

    def change_status(status)
      result = UseCases::Catalog::ChangeRevisionCampaignStatus.new(campaigns: repository, policy:, clock: Time.zone)
                                                              .call(actor: current_actor, public_id: params[:public_id], status:)
      return render_error_page(result.code) if result.code.in?(%i[forbidden not_found])

      flash_key = result.success? ? { notice: t(".done") } : { alert: t(".unavailable") }
      redirect_to edit_teams_revision_campaign_path(params[:public_id]), **flash_key, status: :see_other
    end

    def render_edit_result(result, notice:)
      return render_error_page(result.code) if result.code.in?(%i[forbidden not_found])
      return redirect_to(edit_teams_revision_campaign_path(params[:public_id]), notice:, status: :see_other) if result.success?

      @campaign = repository.find(public_id: params[:public_id])
      @form = Dtos::Catalog::RevisionCampaignInput.new(short_path: params.dig(:revision_campaign, :short_path).to_s)
      render_form :edit, result
    end

    def prepare_new
      @notion_groups = campaigns_query.notion_options
      @next_short_path = Entities::Catalog::RevisionShortPath.next_auto(repository.auto_short_paths)
    end

    def repository = @repository ||= Repositories::Catalog::RevisionCampaignRepository.new
    def campaigns_query = Queries::Catalog::RevisionCampaignsQuery.new
    def policy = Policies::Catalog::ManageContentPolicy.new
  end
end
