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

      test "it implements the frozen port, cohort_returns waits for lot C" do
        assert_includes ActivityReadRepository.ancestors, Ports::Analytics::ActivityReadPort
        assert_raises(NotImplementedError) { @repository.cohort_returns(population: :students, from: DAY, to: DAY, school_id: nil) }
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
