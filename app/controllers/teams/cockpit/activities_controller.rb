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
        @frame = read { activity.frame(actor: current_actor, today:, school_public_id: @query["school"]) }
        school_id = @frame&.school_id
        @school_public_id = (@query["school"] if school_id)
        @period = Entities::Analytics::ActivityPeriod.from_params(period: params[:period], from: params[:from], to: params[:to], today:,
                                                                  first_day: @frame&.first_day)
        @today = read { activity.today(actor: current_actor, now: @now, role: @role, school_id:) }
        @activity_period = read { activity.period(actor: current_actor, period: @period, today:, role: @role, school_id:) }
        @population = POPULATIONS.include?(@query["population"]) ? @query["population"] : POPULATIONS.first
        @cohort = Entities::Analytics::ActivityCohort.from_params(from: params[:cohort_from], to: params[:cohort_to], today:,
                                                                  rolled_through: @frame&.rolled_through)
        @retention = read do
          activity.retention(actor: current_actor, population: @population, cohort: @cohort, school_id:, rolled_through: @frame&.rolled_through)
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

      # → la valeur du Result ; nil si le bloc est refusé (404) ou si sa lecture échoue (500, erreur rapportée).
      def read
        result = yield
        return result.value if result.success?

        @forbidden = true
        nil
      rescue ActiveRecord::ActiveRecordError => error
        Rails.error.report(error, handled: true, context: { screen: "cockpit_activity" })
        @failed = true
        nil
      end
    end
  end
end
