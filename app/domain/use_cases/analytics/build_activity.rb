# 🧠 DOMAINE · UseCases::Analytics::BuildActivity
# Rôle : assemble les blocs de l'onglet « Activité » du Cockpit : repères (jours agrégés, établissements), Aujourd'hui (avec hier et J-7 à la même heure), Actifs sur la période, Rétention à J+n
# ADR  : XXXX (agrégat d'activité quotidienne) §4.4 · lecture seule, appelé par Teams::Cockpit::ActivitiesController#show ; un appel par bloc, pour qu'un échec n'éteigne que lui
module UseCases
  module Analytics
    class BuildActivity
      Rules = Entities::Analytics::ActivityRules
      SCHOOLS_WINDOW_DAYS = 90
      COMPARED_DAYS_AGO = [ 1, 7 ].freeze
      ALL = "all".freeze
      # Les tuiles d'Aujourd'hui, dans l'ordre de l'écran, et les rôles pour lesquels chacune se montre.
      TILES = { students: %w[student], teachers: %w[teacher], school_admins: %w[school_admin],
                signups: %w[student teacher], exercises: %w[student] }.freeze

      Frame = Data.define(:first_day, :rolled_through, :schools, :school_id)
      Tile = Data.define(:key, :value, :yesterday, :last_week) # yesterday, last_week : Integer, nil si le jour n'est pas agrégé
      Today = Data.define(:hour, :tiles)
      # series : [DayActives] des jours clos agrégés ; live_dau : DAU du jour en cours s'il est dans la période, sinon nil.
      Period = Data.define(:series, :live_dau, :dau_average, :wau, :mau, :ratio, :last_day)

      POPULATIONS = %i[students teachers].freeze
      # rates : { n => pourcentage (Float) } pour n de 1 à 30, nil si la cohorte n'a pas atteint le jour n (ou est vide) : jamais 0 % sans mesure.
      Retention = Data.define(:population, :cohort, :size, :rates)

      # activity : Ports::Analytics::ActivityReadPort ; policy : Policies::Analytics::ReadCockpitPolicy.
      def initialize(activity:, policy:)
        @activity = activity
        @policy = policy
        @today_counts = {}
      end

      # school_public_id : texte ou nil ; un identifiant inconnu ou mal formé donne school_id nil (tous les établissements). → Result(Frame) | :forbidden
      def frame(actor:, today:, school_public_id:)
        denied = @policy.call(actor:)
        return denied if denied.failure?

        school_id = (@activity.school_id_for(public_id: school_public_id) if school_public_id)
        Shared::Result.success(Frame.new(first_day: @activity.first_rolled_day, rolled_through: @activity.rolled_through,
                                         schools: @activity.active_schools(since: today - (SCHOOLS_WINDOW_DAYS - 1)), school_id:))
      end

      # role : « all » ou un rôle de ActivityRules::ROLES (tout autre texte vaut « all »). → Result(Today) | :forbidden
      def today(actor:, now:, role:, school_id:)
        denied = @policy.call(actor:)
        return denied if denied.failure?

        day = now.utc.to_date
        hour = now.utc.hour
        counts = today_counts(day, school_id)
        yesterday, last_week = COMPARED_DAYS_AGO.map { @activity.counts_at_hour(day: day - it, hour:, school_id:) }
        tiles = TILES.filter_map do |key, roles|
          next unless (roles & roles_for(role)).any?

          Tile.new(key:, value: value(counts, key), yesterday: yesterday && value(yesterday, key), last_week: last_week && value(last_week, key))
        end
        Shared::Result.success(Today.new(hour:, tiles:))
      end

      # period : Entities::Analytics::ActivityPeriod. → Result(Period) | :forbidden
      def period(actor:, period:, today:, role:, school_id:)
        denied = @policy.call(actor:)
        return denied if denied.failure?

        roles = roles_for(role)
        return one_day_today(roles, today, school_id) if period.includes_today? && period.days.size == 1

        series = @activity.daily_actives(from: period.from, to: period.to, roles:, school_id:).reject { it.day >= today }
        live = (live_dau(today, roles, school_id) if period.includes_today?)
        Shared::Result.success(build_period(series, live))
      end

      # population : « students » ou « teachers » (tout autre texte vaut « students ») ; cohort : Entities::Analytics::ActivityCohort ;
      # rolled_through : dernier jour agrégé (nil si aucun). → Result(Retention) | :forbidden
      def retention(actor:, population:, cohort:, school_id:, rolled_through:)
        denied = @policy.call(actor:)
        return denied if denied.failure?

        kind = POPULATIONS.find { it.to_s == population.to_s } || POPULATIONS.first
        found = @activity.cohort_returns(population: kind, from: cohort.from, to: cohort.to, school_id:)
        rates = found.returns.to_h do |step, count|
          [ step, (count * 100.0 / found.size if found.size.positive? && cohort.reached?(step, rolled_through:)) ]
        end
        Shared::Result.success(Retention.new(population: kind, cohort:, size: found.size, rates:))
      end

      private

      # « Aujourd'hui » seul : aucun jour clos à moyenner, donc le DAU est le jour en direct ; WAU et MAU sont ceux de la veille (le dernier jour clos).
      def one_day_today(roles, today, school_id)
        live = live_dau(today, roles, school_id)
        last = @activity.daily_actives(from: today - 1, to: today - 1, roles:, school_id:).last
        ratio = (live * 100.0 / last.mau if last && last.mau.positive?)
        Shared::Result.success(Period.new(series: [], live_dau: live, dau_average: live.to_f, wau: last&.wau, mau: last&.mau, ratio:, last_day: last&.day))
      end

      def roles_for(role) = Rules::ROLES.include?(role) ? [ role ] : Rules::ROLES

      # Le journal du jour se lit une fois par appel de page : les blocs Aujourd'hui et Actifs partagent la lecture (budget de requêtes).
      def today_counts(day, school_id) = @today_counts[[ day, school_id ]] ||= @activity.today_counts(day:, school_id:)

      def value(counts, key) = counts.public_send(key)

      def live_dau(today, roles, school_id)
        counts = today_counts(today, school_id)
        { "student" => counts.students, "teacher" => counts.teachers, "school_admin" => counts.school_admins }.slice(*roles).values.sum
      end

      def build_period(series, live)
        last = series.last
        average = (series.sum(&:dau).to_f / series.size if series.any?)
        ratio = (average * 100 / last.mau if average && last.mau.positive?)
        Period.new(series:, live_dau: live, dau_average: average, wau: last&.wau, mau: last&.mau, ratio:, last_day: last&.day)
      end
    end
  end
end
