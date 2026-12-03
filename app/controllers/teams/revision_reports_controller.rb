# 🌐 DELIVERY · Teams::RevisionReportsController
# Rôle : affiche les mesures du mini-programme et la page restreinte des demandes de fiche.
# ADR : 0152 · UDR : 0191 · PRD : CA-09, CA-11
module Teams
  class RevisionReportsController < BaseController
    before_action :load_filters

    def show
      @report = Queries::Analytics::RevisionReportQuery.new.call(from: @from, to: @to, source: @source,
                                                                  campaign_id: @campaign&.public_id, notion_id: @notion&.id,
                                                                  publication: @publication)
    end

    def contacts
      response.headers["Cache-Control"] = "no-store"
      page_size = 24
      contacts = Orm::RevisionCampaignContact.joins(:revision_campaign).where(created_at: @from.beginning_of_day...(@to + 1).beginning_of_day)
      contacts = contacts.where(revision_campaign_id: @campaign.id) if @campaign
      contacts = contacts.where(revision_campaigns: { essential_id: @notion.id }) if @notion
      @pages = [ contacts.count.fdiv(page_size).ceil, 1 ].max
      @page = params[:page].to_s.to_i.clamp(1, @pages)
      @contacts = contacts.order(created_at: :desc, id: :desc).offset((@page - 1) * page_size).limit(page_size)
                          .pluck(:phone, "revision_campaigns.short_path", "revision_campaign_contacts.created_at")
    end

    private

    def render_forbidden = render_not_found

    def load_filters
      @period = DashboardsController::PERIODS.include?(params[:period]) ? params[:period] : DashboardsController::DEFAULT_PERIOD
      @to = Date.current
      @from = @period == "year" ? Entities::School::ReportingPeriod.school_year_start(@to) : @to - (@period.to_i - 1)
      @source = Entities::Analytics::Source::ALL.find { it == params[:source] }
      publication = params[:publication]
      @publication = publication if publication.is_a?(String) && publication.match?(GrowthArrival::CAMPAIGN)
      @campaigns = Orm::RevisionCampaign.order(:short_path).select(:id, :public_id, :short_path, :essential_id).to_a
      @notions = Orm::Essential.where(id: @campaigns.map(&:essential_id)).order(:name).select(:id, :name, :slug).to_a
      @campaign = @campaigns.find { it.public_id == params[:campaign] }
      @notion = @notions.find { it.slug == params[:notion] }
    end
  end
end
