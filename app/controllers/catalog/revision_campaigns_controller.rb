# 🌐 DELIVERY · Catalog::RevisionCampaignsController — fiche et entraînement d'une campagne invitée
# Rôle : résout la campagne active à chaque accès, présente une seule notion et corrige sans écrire de copie scolaire.
# ADR : 0152, 0119 · UDR : 0191 · PRD : CA-01 à CA-04
module Catalog
  class RevisionCampaignsController < PublicController
    include PracticeResponses

    before_action :load_campaign
    rate_limit to: 30, within: 1.minute, name: :checks, only: :check, with: -> { refuse_practice_limit }
    rate_limit to: 5, within: 1.hour, name: :contacts, only: :contact, with: -> { present_contact_error(:too_many, :too_many_requests) }

    def show
      @sheet = revision_sheet
    end

    def check
      reading = practice_reading
      return render_not_found unless reading&.readable_chain_published?

      result = UseCases::Catalog::GradePractice.new.call(notion: reading, digest: params[:digest].to_s, responses:)
      return present_practice(:changed, :conflict) if result.failure?

      @check = result.value
      mark_grant(:practice, digest: reading.practice.digest)
      present_practice(:checked, :ok)
    end

    def contact
      return render_not_found unless valid_grant?(:practice)

      raw = params[:phone]
      phone = Entities::Identity::Contact.normalize(raw) if raw.is_a?(String) && raw.length <= 24
      return present_contact_error(:invalid, :unprocessable_entity) unless phone

      Orm::RevisionCampaignContact.create_or_find_by!(revision_campaign_id: @campaign.id, phone:)
      mark_grant(:print)
      render partial: "catalog/revision_campaigns/print_link", locals: { campaign_path: @campaign.short_path }
    end

    def print_sheet
      return render_not_found unless valid_grant?(:print)

      @sheet = revision_sheet
      render_not_found unless @sheet
    end

    private

    def mark_grant(stage, digest: grant&.last)
      grants = session[:revision_campaign_grants] || {}
      grants = grants.except(@campaign.public_id)
      grants[@campaign.public_id] = [ stage.to_s, Time.current.to_i, digest ]
      session[:revision_campaign_grants] = grants.to_a.last(5).to_h
    end

    def valid_grant?(stage)
      granted, time = grant
      return false unless time && time >= 30.minutes.ago.to_i

      granted == stage.to_s || (stage == :practice && granted == "print")
    end

    def grant = session[:revision_campaign_grants]&.dig(@campaign.public_id)

    def practice_reading
      Repositories::Catalog::EssentialRepository.new.practice_for(course_slug:, notion_slug:, statuses: %w[published])
    end

    def refuse_practice_limit
      reading = practice_reading
      return render_not_found unless reading&.readable_chain_published?

      # Le corrigé précédent peut être relu sans juger une nouvelle soumission. Une version modifiée reste masquée.
      if valid_grant?(:practice) && reading.practice.digest == grant.last
        @check = UseCases::Catalog::GradePractice.new.correction(notion: reading)
      end
      present_practice(:rate_limited, :too_many_requests)
    end

    def present_contact_error(error, status)
      return render_not_found unless valid_grant?(:practice)

      render partial: "catalog/revision_campaigns/contact", locals: { campaign_path: @campaign.short_path,
                     phone: (params[:phone].first(24) if params[:phone].is_a?(String)),
                     error: t("catalog.revision_campaigns.contact.#{error}") }, status:
    end

    def load_campaign
      result = UseCases::Catalog::ResolveRevisionCampaign.new(campaigns: Repositories::Catalog::RevisionCampaignRepository.new)
                                                         .call(short_path: slug_param(:short_path))
      return render_not_found if result.failure?

      @campaign = result.value
      @course_slug, @notion_slug = Orm::Essential.joins(:course).where(id: @campaign.essential_id, status: "published",
                                                                     courses: { status: "published" }).pick("courses.slug", "essentials.slug")
      return render_not_found unless @course_slug && @notion_slug

      response.headers["Cache-Control"] = "no-store"
    end

    attr_reader :course_slug, :notion_slug

    def revision_sheet
      Queries::Catalog::RevisionSheetQuery.new.call(course_slug:, actor: nil, essential_id: @campaign.essential_id).sheet
    end

    def present_practice(state, status)
      @sheet = revision_sheet
      notion = @sheet&.notions&.first
      return render_not_found unless notion&.practice

      @guest_practice = { check: @check, state:, values: responses, campaign_path: @campaign.short_path }
      if turbo_frame_request?
        render partial: "catalog/practice_checks/result", locals: { course_slug:, notion_slug:, practice: notion.practice,
                                                                    title_id: "#{notion.anchor}-practice-title", **@guest_practice }, status:
      else
        render :show, status:
      end
    end
  end
end
