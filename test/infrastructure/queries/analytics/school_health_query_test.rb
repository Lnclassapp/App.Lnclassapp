require "test_helper"

module Queries
  module Analytics
    # Pilotage produit, Lot D : santé des établissements, lue dans analytics_weekly_actives (élèves, enseignants) et le journal des devoirs.
    class SchoolHealthQueryTest < ActiveSupport::TestCase
      WEEK = Entities::Analytics::SchoolWeek.new(monday: Date.new(2026, 11, 30))

      def active(week, role, count, school:, classroom: nil, first: 1)
        count.times do |i|
          Orm::AnalyticsWeeklyActive.create!(week_start: week.monday, user_id: first + i, role:, school_id: school.id, classroom_id: classroom&.id)
        end
      end

      def assigned(school, at: WEEK.sunday) = log_event("assignment_created", at:, user_id: 5, role: "teacher", school_id: school.id)

      def rows = SchoolHealthQuery.new.call(week: WEEK)

      test "a school going from 100 to 70 learners over four weeks is at risk with −30 %" do
        school = create_school
        active(WEEK.shift(-4), "student", 100, school:)
        active(WEEK, "student", 70, school:)
        assigned(school)

        row = rows.sole

        assert_equal school.name, row[:name]
        assert_equal :at_risk, row[:trend].status
        assert_in_delta(-30.0, row[:trend].change)
        assert_equal [ 100, 0, 0, 0, 70 ], row[:series]
      end

      test "rows are sorted by risk: at risk, then stable, then growing" do
        growing = create_school(name: "A croît")
        stable = create_school(name: "B stable")
        risk = create_school(name: "C risque")
        [ growing, stable, risk ].each { |school| assigned(school) }
        active(WEEK.shift(-4), "student", 10, school: growing)
        active(WEEK, "student", 20, school: growing)
        active(WEEK.shift(-4), "student", 10, school: stable)
        active(WEEK, "student", 10, school: stable)
        active(WEEK.shift(-4), "student", 10, school: risk)
        active(WEEK, "student", 5, school: risk)

        assert_equal [ risk.id, stable.id, growing.id ], rows.pluck(:school_id)
      end

      test "an assignment older than 14 days makes a growing school at risk" do
        school = create_school
        active(WEEK.shift(-4), "student", 10, school:)
        active(WEEK, "student", 20, school:)
        assigned(school, at: WEEK.sunday - 14)

        assert_equal :at_risk, rows.sole[:trend].status
      end

      test "active teachers over attached teachers, active classes over active classes of the school" do
        school = create_school
        busy = create_classroom(school:)
        quiet = create_classroom(school:)
        create_classroom(school:, status: "archived")
        2.times { create_teacher(school:) }
        active(WEEK, "student", 5, school:, classroom: busy)
        active(WEEK, "student", 4, school:, classroom: quiet, first: 100)
        active(WEEK, "teacher", 1, school:, first: 900)

        row = rows.sole

        assert_equal [ 1, 2 ], [ row[:teachers_active], row[:teachers_total] ]
        assert_equal [ 1, 2 ], [ row[:classes_active], row[:classes_total] ]
      end

      test "a school without any activity in the five weeks is not listed" do
        create_school

        assert_empty rows
      end
    end
  end
end
