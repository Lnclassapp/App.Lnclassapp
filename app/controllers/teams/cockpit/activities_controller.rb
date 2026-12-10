# 🌐 DELIVERY · Teams::Cockpit::ActivitiesController
# Rôle : onglet « Activité » du Cockpit (Aujourd'hui, Actifs sur la période, Rétention à J+n) ; lit le use case, ne calcule rien
# ADR  : XXXX (agrégat d'activité quotidienne) §4.4 · UDR : XXXX (cockpit, onglet Activité)
module Teams
  module Cockpit
    class ActivitiesController < BaseController
      # Les seuls paramètres de l'écran ; tout ce qui n'est pas un texte (tableau, hash) est ignoré.
      QUERY_KEYS = %w[period from to role school population cohort_from cohort_to].freeze
      CARRIED_KEYS = %w[population cohort_from cohort_to].freeze
      POPULATIONS = UseCases::Analytics::BuildActivity::POPULATIONS.map(&:to_s).freeze
      ROLE_ALL = UseCases::Analytics::BuildActivity::ALL

      # Chaque bloc se lit seul : une lecture en échec rend son erreur sous son titre, les autres s'affichent, statut 500.
      def show
        @now = Time.current.utc
        today = @now.to_date
        @query = QUERY_KEYS.filter_map { |key| [ key, params[key] ] if params[key].is_a?(String) }.to_h
        @carried = @query.slice(*CARRIED_KEYS)
        @role = role_param
        @all_days = params[:all_days] == "1"
        @frame = read(:frame) { activity.frame(actor: current_actor, today:, school_public_id: @query["school"]) }
        # Sans repère, ni l'établissement ni le dernier jour agrégé ne sont connus : aucun autre bloc ne se lit (jamais un chiffre « tous établissements »).
        @frame_failed = @frame.nil? && @failed
        school_id = @frame&.school_id
        @school_public_id = (@query["school"] if school_id)
        @period = Entities::Analytics::ActivityPeriod.from_params(period: params[:period], from: params[:from], to: params[:to], today:,
                                                                  first_day: @frame&.first_day)
        @population = POPULATIONS.include?(@query["population"]) ? @query["population"] : POPULATIONS.first
        @cohort = Entities::Analytics::ActivityCohort.from_params(from: params[:cohort_from], to: params[:cohort_to], today:,
                                                                  rolled_through: @frame&.rolled_through)
        unless @frame_failed || @forbidden
          @today = read(:today) { activity.today(actor: current_actor, now: @now, role: @role, school_id:) }
          @activity_period = read(:period) { activity.period(actor: current_actor, period: @period, today:, role: @role, school_id:) }
          @retention = read(:retention) do
            activity.retention(actor: current_actor, population: @population, cohort: @cohort, school_id:, rolled_through: @frame.rolled_through)
          end
        end
        return render_not_found if @forbidden

        render status: @failed ? :internal_server_error : :ok
      end

      private

      def activity
        @activity ||= UseCases::Analytics::BuildActivity.new(activity: Repositories::Analytics::ActivityReadRepository.new,
                                                          policy: Policies::Analytics::ReadCockpitPolicy.new)
      end

      def role_param
        value = params[:role]
        Entities::Analytics::ActivityRules::ROLES.include?(value) ? value : ROLE_ALL
      end

      # → la valeur du Result ; nil si le bloc est refusé (:forbidden, 404) ou si sa lecture échoue (autre code ou erreur de base : 500, rapportée).
      def read(block)
        result = yield
        return result.value if result.success?
        if result.code == :forbidden
          @forbidden = true
        else
          Rails.error.report(RuntimeError.new("cockpit_activity: #{result.code}"), handled: true, context: { screen: "cockpit_activity", block: block.to_s })
          @failed = true
        end
        nil
      rescue ActiveRecord::ActiveRecordError => error
        Rails.error.report(error, handled: true, context: { screen: "cockpit_activity", block: block.to_s })
        @failed = true
        nil
      end
    end
  end
end
