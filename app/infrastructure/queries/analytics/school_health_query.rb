# 🔌 INFRA · Queries::Analytics::SchoolHealthQuery
# Rôle : santé de chaque établissement actif (élèves apprenants S-4..S, enseignants actifs, classes actives, devoir récent) ; lit les agrégats hebdomadaires
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Queries
  module Analytics
    class SchoolHealthQuery
      WEEKS_BACK = 4
      ORDER = { at_risk: 0, stable: 1, growing: 2 }.freeze

      def call(week:)
        weeks = Array.new(WEEKS_BACK + 1) { |index| week.shift(index - WEEKS_BACK) }
        learners = learners_by_school(weeks)
        teachers = teachers_by_school(week)
        classes = active_classes(week)
        assigned = assigned_school_ids(week)
        schools = Orm::School.where(id: learners.keys | teachers.keys).includes(:drena).index_by(&:id)
        totals = totals_for(schools.keys)
        rows = schools.values.map { |school| row(school, weeks:, learners:, teachers:, classes:, assigned:, totals:) }
        rows.select! { |row| row[:series].first.positive? || row[:series].last.positive? || row[:teachers_active].positive? }
        rows.sort_by { |row| [ ORDER.fetch(row[:trend].status), row[:trend].change || 0, row[:name] ] }
      end

      private

      def row(school, weeks:, learners:, teachers:, classes:, assigned:, totals:)
        series = weeks.map { |week| learners.dig(school.id, week.monday) || 0 }
        trend = Entities::Analytics::SchoolTrend.new(learners_start: series.first, learners_now: series.last,
                                                     recent_assignment: assigned.include?(school.id))
        { school_id: school.id, public_id: school.public_id, name: school.name, drena: school.drena.name, series:, trend:,
          teachers_active: teachers.fetch(school.id, 0), teachers_total: totals[:teachers].fetch(school.id, 0),
          classes_active: classes.fetch(school.id, 0), classes_total: totals[:classes].fetch(school.id, 0) }
      end

      def learners_by_school(weeks)
        scope = Orm::AnalyticsWeeklyActive.where(role: "student", week_start: weeks.map(&:monday)).where.not(school_id: nil)
        scope.group(:school_id, :week_start).distinct.count(:user_id).each_with_object({}) do |((school_id, monday), count), by_school|
          (by_school[school_id] ||= {})[monday] = count
        end
      end

      def teachers_by_school(week)
        Orm::AnalyticsWeeklyActive.where(role: "teacher", week_start: week.monday).where.not(school_id: nil)
                                  .group(:school_id).distinct.count(:user_id)
      end

      # Classe active : au moins 5 élèves apprenants dans la semaine.
      def active_classes(week)
        minimum = Entities::Analytics::CockpitRules::ACTIVE_CLASS_MIN_LEARNERS
        busy = Orm::AnalyticsWeeklyActive.where(role: "student", week_start: week.monday).where.not(school_id: nil).where.not(classroom_id: nil)
                                         .group(:school_id, :classroom_id).having("COUNT(DISTINCT user_id) >= ?", minimum).count
        busy.keys.group_by(&:first).transform_values(&:size)
      end

      # Établissements où un devoir a été donné dans les 14 jours qui finissent le dimanche de la semaine.
      def assigned_school_ids(week)
        since = week.sunday - (Entities::Analytics::SchoolTrend::QUIET_DAYS - 1)
        Orm::AnalyticsEvent.where(name: "assignment_created", occurred_on: since..week.sunday).where.not(school_id: nil)
                           .distinct.pluck(:school_id).to_set
      end

      def totals_for(school_ids)
        { teachers: Orm::TeacherSchool.where(school_id: school_ids).group(:school_id).count,
          classes: Orm::Classroom.where(school_id: school_ids, status: "active").group(:school_id).count }
      end
    end
  end
end
