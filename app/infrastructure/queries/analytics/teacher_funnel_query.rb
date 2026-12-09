# 🔌 INFRA · Queries::Analytics::TeacherFunnelQuery
# Rôle : entonnoir des enseignants inscrits sur 4 semaines closes (inscription → classe active), médianes et canaux d'arrivée ; lecture seule
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Queries
  module Analytics
    # 3 requêtes sur le journal (inscrits, faits de l'enseignant, faits de ses classes), puis le calcul en Ruby.
    class TeacherFunnelQuery
      D = Entities::Analytics::Definitions
      STEPS = Ports::Analytics::TeacherFunnelReadPort::STEPS
      COHORT_WEEKS = 4
      FOLLOW_DAYS = 14
      DROPS_SHOWN = 2
      OWN_EVENTS = %w[school_joined class_created class_link_shared assignment_created].freeze
      CLASS_EVENTS = %w[signup_completed classroom_joined exercise_completed].freeze
      MIN_STUDENTS = D::TEACHER_ACTIVATION_STUDENTS

      def funnel(week:)
        teachers = signups(week.shift(1 - COHORT_WEEKS).monday, week.sunday)
        times = step_times_by_teacher(teachers, week.sunday)
        steps = build_steps(teachers, times)
        { steps:, drops: drops(steps), channels: channels(teachers, times) }
      end

      private

      def parse(value) = Time.zone.parse(value.to_s)

      def signups(from, to)
        rows = Sql.rows(<<~SQL, from:, to:)
          SELECT DISTINCT ON (user_id) user_id, occurred_at AS at, school_id, COALESCE(properties->>'flow', 'other') AS channel
          FROM analytics_events
          WHERE name = 'signup_completed' AND role = 'teacher' AND user_id IS NOT NULL AND occurred_on BETWEEN :from AND :to
          ORDER BY user_id, occurred_at, id
        SQL
        rows.map { { user_id: it["user_id"].to_i, at: parse(it["at"]), school_id: it["school_id"]&.to_i, channel: it["channel"] } }
      end

      # { user_id => { étape => instant ou nil } }, les faits lus dans la fenêtre de 14 jours de chaque enseignant.
      def step_times_by_teacher(teachers, last_day)
        return {} if teachers.empty?

        own = own_events(teachers.pluck(:user_id), last_day).group_by { it["user_id"].to_i }
        classrooms = own.transform_values { |rows| rows.select { it["name"] == "class_created" }.map { it["classroom_id"].to_i }.uniq }
        by_class = class_events(classrooms.values.flatten.uniq, last_day).group_by { it["classroom_id"].to_i }
        teachers.to_h do |teacher|
          window = teacher[:at]..(teacher[:at] + FOLLOW_DAYS.days)
          mine = own.fetch(teacher[:user_id], []).select { window.cover?(parse(it["at"])) }
          [ teacher[:user_id], step_times(teacher, mine, classrooms.fetch(teacher[:user_id], []), by_class, window) ]
        end
      end

      def own_events(user_ids, last_day)
        Sql.rows(<<~SQL, user_ids:, names: OWN_EVENTS, to: last_day + FOLLOW_DAYS)
          SELECT user_id, name, classroom_id, occurred_at AS at FROM analytics_events
          WHERE role = 'teacher' AND user_id IN (:user_ids) AND name IN (:names) AND occurred_on <= :to
        SQL
      end

      # Le premier fait de chaque élève dans la classe, par nom d'événement.
      def class_events(classroom_ids, last_day)
        return [] if classroom_ids.empty?

        Sql.rows(<<~SQL, classroom_ids:, names: CLASS_EVENTS, to: last_day + FOLLOW_DAYS)
          SELECT classroom_id, user_id, name, MIN(occurred_at) AS at FROM analytics_events
          WHERE role = 'student' AND user_id IS NOT NULL AND classroom_id IN (:classroom_ids) AND name IN (:names) AND occurred_on <= :to
          GROUP BY classroom_id, user_id, name
        SQL
      end

      # Instant où l'enseignant franchit chaque marche, ou nil. Une marche suppose la précédente franchie.
      def step_times(teacher, mine, classrooms, by_class, window)
        first = ->(name) { mine.filter_map { parse(it["at"]) if it["name"] == name }.min }
        found = { signed_up: teacher[:at],
                  school_joined: [ first.("school_joined"), (teacher[:at] if teacher[:school_id]) ].compact.min,
                  classes_chosen: first.("class_created"),
                  link_shared: first.("class_link_shared"),
                  students_joined: fifth_student([ classrooms ], by_class, %w[signup_completed classroom_joined], window),
                  first_assignment: first.("assignment_created"),
                  active_class: fifth_student(classrooms.map { [ it ] }, by_class, %w[exercise_completed], window) }
        reached = true
        found.transform_values { |time| (reached &&= time) && time }
      end

      # Instant du 5e élève distinct de chaque groupe de classes ; le plus tôt des groupes.
      def fifth_student(groups, by_class, names, window)
        groups.filter_map do |ids|
          firsts = ids.flat_map { by_class.fetch(it, []) }.select { names.include?(it["name"]) }.group_by { it["user_id"] }.values
          firsts.filter_map { |rows| rows.map { parse(it["at"]) }.select { window.cover?(it) }.min }.sort[MIN_STUDENTS - 1]
        end.min
      end

      def build_steps(teachers, times)
        total = teachers.size
        previous = nil
        STEPS.map do |step|
          reached = teachers.select { times[it[:user_id]][step] }
          days = reached.map { (times[it[:user_id]][step].utc.to_date - it[:at].utc.to_date).to_i }
          row = { step:, count: reached.size, share: D.rate(reached.size, total),
                  conversion: previous && D.rate(reached.size, previous), median_days: step == :signed_up ? nil : median(days) }
          previous = reached.size
          row
        end
      end

      def median(values)
        return nil if values.empty?

        sorted = values.sort
        middle = sorted.size / 2
        sorted.size.odd? ? sorted[middle] : ((sorted[middle - 1] + sorted[middle]) / 2.0).round
      end

      # Les deux passages où la part perdue est la plus forte (un passage sans perte n'est pas une chute).
      def drops(steps)
        pairs = steps.each_cons(2).filter_map do |before, after|
          next unless before[:count].positive? && after[:count] < before[:count]

          { from: before[:step], to: after[:step], lost: before[:count] - after[:count], rate: (100 - after[:conversion]).round(1) }
        end
        pairs.sort_by { [ -it[:rate], -it[:lost] ] }.first(DROPS_SHOWN)
      end

      def channels(teachers, times)
        teachers.group_by { it[:channel] }.map do |channel, group|
          { channel:, signups: group.size, active_rate: D.rate(group.count { times[it[:user_id]][:active_class] }, group.size) }
        end.sort_by { [ -it[:signups], it[:channel] ] }
      end
    end
  end
end
