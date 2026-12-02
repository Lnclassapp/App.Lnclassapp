# 🌐 DELIVERY · Teams::GrowthController
# Rôle : page « Croissance » de l'équipe : entonnoir AARRR des élèves, k enseignant, partages, cycle viral, parrains, classement, attente
# ADR  : 0028, 0049, 0062, 0063 · UDR : 0006, 0018, 0050, 0175 · ne touche pas /teams/dashboard (pilotage-equipe)
module Teams
  class GrowthController < BaseController
    PERIODS = [ 7, 30, 90 ].freeze
    DEFAULT_PERIOD = 30

    def show
      render_result Policies::Identity::ReadGrowthPolicy.new.call(actor: current_actor), success: lambda { |_|
        @period = period
        now = Time.current
        from, to = report_window(now)
        @source = (Orm::GrowthVisit::SOURCES + %w[unknown]).include?(params[:source]) ? params[:source] : "all"
        @campaign = params[:campaign].is_a?(String) ? params[:campaign].strip.first(64) : ""
        @activity = Queries::Identity::GrowthActivityQuery.new.call(from:, to:, source: @source, campaign: @campaign, now:)
        if params[:event].in?(%w[signup read start complete])
          access = Policies::Identity::ReadUserPolicy.new.call(actor: current_actor)
          if access.success? && access.value.show_contact
            no_store
            @event = params[:event]
            after_id = Integer(params[:after_id].to_s, 10, exception: false).to_i.clamp(0, 2**63 - 1)
            result = Queries::Identity::GrowthActivityQuery.new.contacts(from:, to:, source: @source, campaign: @campaign,
                                                                         kind: @event, after_id:)
            @contacts = result.first(Queries::Identity::GrowthActivityQuery::PAGE_SIZE)
            @next_cursor = @contacts.last.fetch("id") if result.size > @contacts.size
          end
        end
        @metrics = Queries::Identity::GrowthMetricsQuery.new.call(from:, to:)
        @funnel = Queries::Identity::StudentFunnelQuery.new.call(from:, to:, now: now)
        @signup_k = Queries::Classroom::SignupKFactorQuery.new.call(from:, to:)
      }
    end

    private

    def report_window(now)
      return [ now - @period.days, now ] unless params[:from].present? || params[:to].present?

      from, to = %i[from to].map { |key| Date.iso8601(params[key].to_s) }
      raise Date::Error unless from <= to && to <= now.to_date

      @custom_dates = [ from, to ]
      [ from.in_time_zone, [ to.tomorrow.in_time_zone, now ].min ]
    rescue Date::Error
      @invalid_dates = true
      [ now - @period.days, now ]
    end

    # Lu en texte : un tableau ou un hash (period[]=7) vaut la période par défaut.
    def period
      days = params[:period].is_a?(String) ? params[:period].to_i : DEFAULT_PERIOD
      PERIODS.include?(days) ? days : DEFAULT_PERIOD
    end
  end
end
