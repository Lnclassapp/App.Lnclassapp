# 🌐 DELIVERY · Catalog::RevisionCampaignsController — fiche et entraînement d'une campagne invitée
# Rôle : résout la campagne active à chaque accès, présente une seule notion et corrige sans écrire de copie scolaire.
# ADR : 0152, 0119 · UDR : 0191 · PRD : CA-01 à CA-04
module Catalog
  class RevisionCampaignsController < PublicController
    include PracticeResponses
    include RevisionJourney

    before_action :load_campaign
    rate_limit to: 30, within: 1.minute, name: :checks, only: :check, with: -> { refuse_practice_limit }
    rate_limit to: 5, within: 1.hour, name: :contacts, only: :contact, with: -> { present_contact_error(:too_many, :too_many_requests) }

    rate_limit to: 60, within: 1.minute, name: :starts, only: :start_practice

    def show
      @sheet = revision_sheet
      attach_revision_journey
      if @revision_journey
        record_revision_event("revision_sheet_opened", journey: @revision_journey, key: "sheet:#{@revision_journey.fetch('journey_id')}")
      end
    end

    def start_practice
      journey = read_revision_attempt
      record_practice_event("notion_practice_started", journey)
      head :no_content
    end

    def check
      reading = practice_reading
      return render_not_found unless reading&.readable_chain_published?

      result = Entities::Catalog::PracticeGrading.new.call(notion: reading, digest: params[:digest].to_s, responses:)
      return present_practice(:changed, :conflict) if result.failure?

      @check = result.value
      mark_grant(:practice, digest: reading.practice.digest)
      journey = read_revision_attempt
      if journey && practice_answered?
        record_practice_event("notion_practice_started", journey)
        record_practice_event("notion_practice_completed", journey)
      end
      if journey
        @revision_contact = revision_contact_token(journey)
        @revision_attempt = revision_attempt_token(journey.except("attempt_id"))
      end
      present_practice(:checked, :ok)
    end

    def contact
      return render_not_found unless valid_grant?(:practice)

      raw = params[:phone]
      phone = Entities::Identity::Contact.normalize(raw) if raw.is_a?(String) && raw.length <= 24
      return present_contact_error(:invalid, :unprocessable_entity) unless phone

      Orm::RevisionCampaignContact.create_or_find_by!(revision_campaign_id: @campaign.id, phone:)
      mark_grant(:print)
      journey = read_revision_token(:revision_contact) || stored_revision_journey
      session[:revision_print_journey] = journey
      record_journey_step("revision_contact_submitted", journey)
      render partial: "catalog/revision_campaigns/print_link", locals: { campaign_path: @campaign.short_path }
    end

    def print_sheet
      return render_not_found unless valid_grant?(:print)

      @sheet = revision_sheet
      return render_not_found unless @sheet

      journey = session[:revision_print_journey]
      journey = stored_revision_journey unless journey&.fetch("campaign_id") == @campaign.public_id
      record_journey_step("revision_pdf_requested", journey) unless prefetched_revision?
    end

    private

    # Une impression est une étape du parcours, pas une nouvelle arrivée.
    def record_visit_landed
      super if action_name == "show" && !prefetched_revision?
    end

    def visit_landed_key
      @revision_journey ? "visit:r:#{@revision_journey.fetch('journey_id')}" : super
    end

    def visit_landed_properties
      @revision_journey ? super.merge(revision_event_properties(@revision_journey)) : super
    end

    def record_practice_event(name, journey)
      return unless journey

      record_revision_event(name, journey:, key: journey.fetch("attempt_id"))
    end

    def practice_answered?
      @check.questions.any? do |question|
        question.verdicts.any? { it != :blank } ||
          (question.kind_name == "written" && responses.dig((question.number - 1).to_s, "text").present?)
      end
    end

    def record_journey_step(name, journey)
      return unless journey

      record_revision_event(name, journey:, key: journey.fetch("journey_id"))
    end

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
        @check = Entities::Catalog::PracticeGrading.new.correction(notion: reading)
      end
      if (journey = read_revision_attempt)
        @revision_attempt = params[:revision_attempt]
        @revision_contact = revision_contact_token(journey) if @check
      end
      present_practice(:rate_limited, :too_many_requests)
    end

    def present_contact_error(error, status)
      return render_not_found unless valid_grant?(:practice)

      render partial: "catalog/revision_campaigns/contact", locals: { campaign_path: @campaign.short_path,
                     phone: (params[:phone].first(24) if params[:phone].is_a?(String)),
                     revision_contact: (params[:revision_contact] if read_revision_token(:revision_contact)),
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

      @guest_practice = { check: @check, state:, values: responses, campaign_path: @campaign.short_path, revision_attempt: @revision_attempt, revision_contact: @revision_contact }
      if turbo_frame_request?
        render partial: "catalog/practice_checks/result", locals: { course_slug:, notion_slug:, practice: notion.practice,
                                                                    title_id: "#{notion.anchor}-practice-title", **@guest_practice }, status:
      else
        render :show, status:
      end
    end
  end
end
