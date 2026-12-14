require "test_helper"

module Repositories
  module Analytics
    # Lot B du chantier cockpit-activite : lecture du jour (journal) et des agrégats (analytics_daily_actives), selon le port gelé.
    class ActivityReadRepositoryTest < ActiveSupport::TestCase
      DAY = Date.new(2026, 12, 10)

      setup { @repository = ActivityReadRepository.new }

      def hourly(from_hour, value) = Array.new(24) { |hour| hour >= from_hour ? value : 0 }

      def aggregate(day, role, school_id: nil, all_schools: school_id.nil?, dau: 0, wau: 0, mau: 0, actives: nil, signups: nil, exercises: nil)
        Orm::AnalyticsDailyActive.create!(day:, role:, school_id:, all_schools:, dau:, wau:, mau:,
                                          actives_by_hour: actives || Array.new(24, 0),
                                          signups_by_hour: signups || Array.new(24, 0),
                                          exercises_by_hour: exercises || Array.new(24, 0))
      end

      test "it implements the frozen port" do
        assert_includes ActivityReadRepository.ancestors, Ports::Analytics::ActivityReadPort
      end

      def student_fact(user_id, signed_up_on, offsets, school_id: nil)
        Orm::AnalyticsStudentFact.create!(user_id:, school_id:, signed_up_on:, signed_up_at: signed_up_on.to_time(:utc), active_offsets: offsets)
      end

      def teacher_fact(user_id, signed_up_on, offsets, school_id: nil)
        Orm::AnalyticsTeacherFact.create!(user_id:, school_id:, signed_up_on:, active_offsets: offsets)
      end

      test "cohort_returns counts the cohort and the members active at each offset, in one query" do
        day = DAY - 40
        student_fact(1, day, [ 1, 7 ])
        student_fact(2, day, [ 1 ])
        student_fact(3, day, [])
        student_fact(4, day, [ 30 ])
        student_fact(5, day - 10, [ 1 ]) # hors cohorte
        student_fact(6, day + 1, [ 1 ]) # hors cohorte

        queries = []
        recorder = ->(*, payload) { queries << payload[:sql] unless payload[:name] == "SCHEMA" }
        result = ActiveSupport::Notifications.subscribed(recorder, "sql.active_record") do
          @repository.cohort_returns(population: :students, from: day, to: day, school_id: nil)
        end

        assert_equal 1, queries.size
        assert_equal 4, result.size
        assert_equal (1..30).to_a, result.returns.keys
        assert_equal [ 2, 0, 1, 0, 1 ], [ 1, 2, 7, 14, 30 ].map { result.returns.fetch(it) }
        assert_in_delta 50.0, result.returns.fetch(1) * 100.0 / result.size
        assert_in_delta 25.0, result.returns.fetch(7) * 100.0 / result.size
      end

      test "cohort_returns reads the teacher facts for the teachers population" do
        teacher_fact(1, DAY - 40, [ 2 ])
        teacher_fact(2, DAY - 40, [])
        student_fact(3, DAY - 40, [ 2 ])

        result = @repository.cohort_returns(population: :teachers, from: DAY - 41, to: DAY - 39, school_id: nil)

        assert_equal [ 2, 1 ], [ result.size, result.returns.fetch(2) ]
      end

      test "cohort_returns keeps the members of the school only" do
        student_fact(1, DAY - 40, [ 1 ], school_id: 7)
        student_fact(2, DAY - 40, [ 1 ], school_id: 8)
        student_fact(3, DAY - 40, [], school_id: 8)

        result = @repository.cohort_returns(population: :students, from: DAY - 40, to: DAY - 40, school_id: 8)

        assert_equal [ 2, 1 ], [ result.size, result.returns.fetch(1) ]
      end

      test "cohort_returns of an empty cohort has size zero and zero returns" do
        result = @repository.cohort_returns(population: :students, from: DAY - 40, to: DAY - 40, school_id: nil)

        assert_equal 0, result.size
        assert_equal [ 0 ], result.returns.values.uniq
      end

      test "cohort_returns refuses an unknown population" do
        assert_raises(ArgumentError) { @repository.cohort_returns(population: :admins, from: DAY, to: DAY, school_id: nil) }
      end

      test "today_counts counts the distinct active accounts of each role, signups and exercises, of that day only" do
        [ 1, 2, 3 ].each { log_event("active_day", at: DAY, user_id: it) }
        log_event("active_day", at: DAY.to_time(:utc) + 5.hours, user_id: 1)
        log_event("followup_viewed", at: DAY, user_id: 50, role: "teacher")
        log_event("lesson_read", at: DAY, user_id: 51, role: "teacher")
        log_event("login_succeeded", at: DAY, user_id: 70, role: "school_admin")
        log_event("signup_completed", at: DAY, user_id: 4, role: "student", dedup_key: "user:4")
        log_event("signup_completed", at: DAY, user_id: 5, role: "student", dedup_key: "user:5")
        log_event("signup_completed", at: DAY, user_id: 52, role: "teacher", dedup_key: "user:52")
        4.times { log_event("exercise_completed", at: DAY, user_id: 1) }
        log_event("active_day", at: DAY - 1, user_id: 9)
        log_event("exercise_completed", at: DAY - 1, user_id: 9)

        counts = @repository.today_counts(day: DAY, school_id: nil)

        assert_equal Ports::Analytics::ActivityReadPort::DayCounts.new(students: 3, teachers: 1, school_admins: 1, signups: 3, exercises: 4), counts
      end

      test "today_counts is zero on an empty journal and filters on the school" do
        assert_equal Ports::Analytics::ActivityReadPort::DayCounts.new(students: 0, teachers: 0, school_admins: 0, signups: 0, exercises: 0),
                     @repository.today_counts(day: DAY, school_id: nil)

        log_event("active_day", at: DAY, user_id: 1, school_id: 7)
        log_event("active_day", at: DAY, user_id: 2, school_id: 8)

        assert_equal 1, @repository.today_counts(day: DAY, school_id: 7).students
        assert_equal 2, @repository.today_counts(day: DAY, school_id: nil).students
      end

      test "counts_at_hour reads the hourly series at the hour, summed over the roles" do
        aggregate(DAY - 1, "student", dau: 9, actives: hourly(14, 5), signups: hourly(10, 2), exercises: hourly(14, 7))
        aggregate(DAY - 1, "teacher", actives: hourly(9, 3), signups: hourly(12, 1))
        aggregate(DAY - 1, "school_admin", actives: hourly(15, 1))

        counts = @repository.counts_at_hour(day: DAY - 1, hour: 14, school_id: nil)

        assert_equal Ports::Analytics::ActivityReadPort::DayCounts.new(students: 5, teachers: 3, school_admins: 0, signups: 3, exercises: 7), counts
        assert_equal 0, @repository.counts_at_hour(day: DAY - 1, hour: 13, school_id: nil).students
        assert_equal 5, @repository.counts_at_hour(day: DAY - 1, hour: 23, school_id: nil).students
      end

      test "counts_at_hour reads the school line, and is nil only when the day is not aggregated" do
        aggregate(DAY - 1, "student", actives: hourly(0, 4))
        aggregate(DAY - 1, "student", school_id: 7, actives: hourly(0, 2))

        assert_equal 2, @repository.counts_at_hour(day: DAY - 1, hour: 5, school_id: 7).students
        assert_equal 0, @repository.counts_at_hour(day: DAY - 1, hour: 5, school_id: 99).students
        assert_nil @repository.counts_at_hour(day: DAY - 2, hour: 5, school_id: nil)
        assert_nil @repository.counts_at_hour(day: DAY - 2, hour: 5, school_id: 7)
      end

      test "daily_actives sums the chosen roles per day, in order, for aggregated days only" do
        aggregate(DAY - 3, "student", dau: 10, wau: 20, mau: 30)
        aggregate(DAY - 3, "teacher", dau: 1, wau: 2, mau: 3)
        aggregate(DAY - 1, "student", dau: 12, wau: 22, mau: 32)
        aggregate(DAY - 1, "student", school_id: 7, dau: 4, wau: 5, mau: 6)
        aggregate(DAY - 1, "school_admin", dau: 2, wau: 2, mau: 2)

        both = @repository.daily_actives(from: DAY - 5, to: DAY, roles: %w[student teacher], school_id: nil)
        school = @repository.daily_actives(from: DAY - 5, to: DAY, roles: %w[student], school_id: 7)

        assert_equal [ Ports::Analytics::ActivityReadPort::DayActives.new(day: DAY - 3, dau: 11, wau: 22, mau: 33),
                       Ports::Analytics::ActivityReadPort::DayActives.new(day: DAY - 1, dau: 12, wau: 22, mau: 32) ], both
        assert_equal [ Ports::Analytics::ActivityReadPort::DayActives.new(day: DAY - 1, dau: 4, wau: 5, mau: 6) ], school
        assert_empty @repository.daily_actives(from: DAY - 2, to: DAY - 2, roles: %w[student], school_id: nil)
      end

      test "first_rolled_day and rolled_through are the extreme aggregated days, nil without any" do
        assert_nil @repository.first_rolled_day
        assert_nil @repository.rolled_through

        aggregate(DAY - 5, "student")
        aggregate(DAY - 1, "student")

        assert_equal DAY - 5, @repository.first_rolled_day
        assert_equal DAY - 1, @repository.rolled_through
      end

      test "active_schools lists the schools with an active line since the date, sorted by name" do
        zeta = create_school(name: "Zeta")
        alpha = create_school(name: "Alpha")
        old = create_school(name: "Ancienne")
        aggregate(DAY - 1, "student", school_id: zeta.id)
        aggregate(DAY - 2, "teacher", school_id: alpha.id)
        aggregate(DAY - 1, "student", school_id: nil, all_schools: true)
        aggregate(DAY - 100, "student", school_id: old.id)

        options = @repository.active_schools(since: DAY - 89)

        assert_equal [ Ports::Analytics::ActivityReadPort::SchoolOption.new(public_id: alpha.public_id, name: "Alpha"),
                       Ports::Analytics::ActivityReadPort::SchoolOption.new(public_id: zeta.public_id, name: "Zeta") ], options
      end

      test "school_id_for resolves a public id and answers nil for an unknown, malformed or non-text value" do
        school = create_school

        assert_equal school.id, @repository.school_id_for(public_id: school.public_id)
        assert_nil @repository.school_id_for(public_id: "inconnu")
        assert_nil @repository.school_id_for(public_id: "x' OR 1=1 --")
        assert_nil @repository.school_id_for(public_id: [ school.public_id ])
        assert_nil @repository.school_id_for(public_id: nil)
        assert_nil @repository.school_id_for(public_id: "a" * 200)
      end
    end
  end
end
