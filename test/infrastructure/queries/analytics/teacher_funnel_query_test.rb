require "test_helper"

module Queries
  module Analytics
    # Entonnoir enseignant : inscrits sur 4 semaines closes, suivis 14 jours ; une marche suppose la précédente franchie.
    class TeacherFunnelQueryTest < ActiveSupport::TestCase
      WEEK = Entities::Analytics::SchoolWeek.new(monday: Date.new(2026, 11, 30)) # cohorte du 9 nov. au 6 déc.
      SIGNUP = Time.utc(2026, 11, 12, 9)

      setup { @query = TeacherFunnelQuery.new }

      def teacher(id, at: SIGNUP, school_id: 1, flow: "standard")
        log_event("signup_completed", at:, user_id: id, role: "teacher", school_id:, properties: { flow: }, dedup_key: "user:#{id}")
      end

      def teach(id, name, at, classroom_id: nil)
        log_event(name, at:, user_id: id, role: "teacher", classroom_id:, dedup_key: "#{name}:#{id}:#{classroom_id}")
      end

      def students(classroom_id, count, name: "signup_completed", at: SIGNUP + 1.day, base: 1000)
        count.times { |n| log_event(name, at:, user_id: base + (classroom_id * 10) + n, classroom_id:, dedup_key: "#{name}:#{base + (classroom_id * 10) + n}") }
      end

      def counts = @query.funnel(week: WEEK)[:steps].to_h { [ it[:step], it[:count] ] }

      # Gherkin Entonnoir : 5 élèves, aucun devoir : étapes 1 à 5 franchies, pas le 1er devoir.
      test "a teacher with 5 students and no assignment reaches step 5 and not the first assignment" do
        teacher(1)
        teach(1, "class_created", SIGNUP + 1.hour, classroom_id: 11)
        teach(1, "class_link_shared", SIGNUP + 2.hours, classroom_id: 11)
        students(11, 5)

        assert_equal({ signed_up: 1, school_joined: 1, classes_chosen: 1, link_shared: 1, students_joined: 1, first_assignment: 0, active_class: 0 }, counts)
      end

      test "a step counts only teachers who passed the previous one" do
        teacher(1)
        teach(1, "assignment_created", SIGNUP + 1.hour) # un devoir sans avoir choisi de classe : pas compté

        assert_equal 0, counts[:first_assignment]
      end

      test "four students are not enough; five distinct students are, across the teacher's classes" do
        teacher(1)
        teach(1, "class_created", SIGNUP, classroom_id: 11)
        teach(1, "class_link_shared", SIGNUP)
        teach(1, "class_created", SIGNUP, classroom_id: 12)
        students(11, 2)
        students(12, 2)

        assert_equal 0, counts[:students_joined]

        students(12, 1, base: 5000)

        assert_equal 1, counts[:students_joined]
      end

      test "facts after 14 days from the signup are ignored" do
        teacher(1)
        teach(1, "class_created", SIGNUP + 15.days, classroom_id: 11)

        assert_equal 0, counts[:classes_chosen]
      end

      test "an active class has 5 distinct students who completed an exercise; the median is in days since signup" do
        teacher(1)
        teacher(2)
        [ [ 1, 11 ], [ 2, 12 ] ].each do |id, classroom|
          teach(id, "class_created", SIGNUP, classroom_id: classroom)
          teach(id, "class_link_shared", SIGNUP)
          students(classroom, 5)
          teach(id, "assignment_created", SIGNUP + (id * 2).days)
        end
        students(11, 5, name: "exercise_completed", at: SIGNUP + 4.days)

        result = @query.funnel(week: WEEK)
        active = result[:steps].last
        assignment = result[:steps].find { it[:step] == :first_assignment }

        assert_equal 1, active[:count]
        assert_equal 4, active[:median_days]
        assert_equal 3, assignment[:median_days] # 2 j et 4 j : médiane arrondie
        assert_equal 50.0, active[:share]
        assert_equal 50.0, active[:conversion]
      end

      test "teachers outside the four weeks are not counted" do
        teacher(1, at: Time.utc(2026, 11, 2, 9))
        teacher(2, at: Time.utc(2026, 12, 7, 9))

        assert_equal 0, counts[:signed_up]
      end

      test "a teacher signed up without a school has not joined one until a school_joined fact says so" do
        teacher(1, school_id: nil)
        teacher(2, school_id: nil)
        teach(2, "school_joined", SIGNUP + 1.hour)

        assert_equal 2, counts[:signed_up]
        assert_equal 1, counts[:school_joined]
      end

      test "without any teacher every share is nil, never 0 percent" do
        result = @query.funnel(week: WEEK)

        assert_equal [ 0 ], result[:steps].pluck(:count).uniq
        assert_equal [ nil ], result[:steps].pluck(:share).uniq
        assert_empty result[:drops]
        assert_empty result[:channels]
      end

      test "the two biggest drops come first and a step with no loss is not a drop" do
        3.times { |i| teacher(i + 1) }
        teach(1, "class_created", SIGNUP, classroom_id: 11)
        teach(2, "class_created", SIGNUP, classroom_id: 12)
        teach(1, "class_link_shared", SIGNUP)

        drops = @query.funnel(week: WEEK)[:drops]

        assert_equal 2, drops.size
        assert_equal %i[link_shared students_joined], drops.first.values_at(:from, :to)
        assert_equal 100.0, drops.first[:rate]
      end

      test "channels come from the signup flow, most numerous first, with the share of active classes" do
        teacher(1, flow: "colleague")
        teacher(2, flow: "standard")
        teacher(3, flow: "standard")
        teach(1, "class_created", SIGNUP, classroom_id: 11)
        teach(1, "class_link_shared", SIGNUP)
        students(11, 5)
        teach(1, "assignment_created", SIGNUP + 1.day)
        students(11, 5, name: "exercise_completed", at: SIGNUP + 2.days)

        channels = @query.funnel(week: WEEK)[:channels]

        assert_equal [ "standard", "colleague" ], channels.pluck(:channel)
        assert_equal [ 2, 1 ], channels.pluck(:signups)
        assert_equal [ 0.0, 100.0 ], channels.pluck(:active_rate)
      end

      test "the repository relays to the query" do
        teacher(1)

        assert_equal 1, Repositories::Analytics::TeacherFunnelReadRepository.new.funnel(week: WEEK)[:steps].first[:count]
      end
    end
  end
end
