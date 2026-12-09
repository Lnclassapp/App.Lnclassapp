require "test_helper"

module Repositories
  module Analytics
    # PRD « Rétention » : cohortes hebdomadaires d'inscription, actif = ligne de l'agrégat hebdomadaire, cellule non atteinte vide.
    class RetentionReadRepositoryTest < ActiveSupport::TestCase
      AS_OF = Entities::Analytics::SchoolWeek.new(monday: Date.new(2026, 11, 30))
      COHORT = Date.new(2026, 11, 2)

      setup { @repository = RetentionReadRepository.new }

      def add_student(id, on:, school_id: nil, classroom_id: nil)
        Orm::AnalyticsStudentFact.create!(user_id: id, school_id:, classroom_id:, signed_up_on: on, signed_up_at: on.to_time(:utc) + 8.hours)
      end

      def active(user_id, monday, role: "student") = Orm::AnalyticsWeeklyActive.create!(week_start: monday, user_id:, role:)

      test "a student cohort of 4 with 1 active at S+1 reads 25 percent, and S+6 stays empty" do
        4.times { |i| add_student(i + 1, on: COHORT + i) }
        active(1, COHORT + 7)
        active(2, COHORT + 14)

        cohort = @repository.cohorts(population: :students, as_of: AS_OF).fetch(nil).first

        assert_equal COHORT, cohort.monday
        assert_equal 4, cohort.size
        assert_equal 25.0, cohort.rate(1, as_of: AS_OF)
        assert_equal 25.0, cohort.rate(2, as_of: AS_OF)
        assert_equal 0.0, cohort.rate(3, as_of: AS_OF)
        assert_nil cohort.rate(6, as_of: AS_OF)
      end

      test "the signup week itself and the weeks after the chosen one do not count" do
        add_student(1, on: COHORT)
        active(1, COHORT)
        active(1, AS_OF.monday + 7)

        cohort = @repository.cohorts(population: :students, as_of: AS_OF).fetch(nil).first

        assert_equal({}, cohort.actives)
      end

      test "only the 8 last cohorts up to the chosen week are read" do
        add_student(1, on: COHORT - (8 * 7))
        add_student(2, on: COHORT - 7)
        add_student(3, on: AS_OF.sunday + 1)

        mondays = @repository.cohorts(population: :students, as_of: AS_OF).fetch(nil).map(&:monday)

        assert_equal [ COHORT - 7 ], mondays
      end

      test "a teacher is active in a week when the weekly aggregate has a teacher row; student rows do not count for them" do
        log_signup(10, at: COHORT + 1, role: "teacher")
        log_signup(11, at: COHORT + 1, role: "teacher")
        active(10, COHORT + 7, role: "teacher")
        active(11, COHORT + 7, role: "student")

        cohort = @repository.cohorts(population: :teachers, as_of: AS_OF).fetch(nil).first

        assert_equal 2, cohort.size
        assert_equal 50.0, cohort.rate(1, as_of: AS_OF)
      end

      test "the split by school, level and source gives one list of cohorts per segment" do
        school = create_school(name: "Lycée Savane")
        level = create_level(name: "Niveau test")
        classroom = create_classroom(school:, level:)
        add_student(1, on: COHORT, school_id: school.id, classroom_id: classroom.id)
        add_student(2, on: COHORT)
        log_signup(1, at: COHORT, properties: { source: "whatsapp" })
        active(1, COHORT + 7)

        by_school = @repository.cohorts(population: :students, as_of: AS_OF, split: :school)
        by_level = @repository.cohorts(population: :students, as_of: AS_OF, split: :level)
        by_source = @repository.cohorts(population: :students, as_of: AS_OF, split: :source)

        assert_equal [ nil, "Lycée Savane" ], by_school.keys.sort_by(&:to_s)
        assert_equal 100.0, by_school["Lycée Savane"].first.rate(1, as_of: AS_OF)
        assert_equal [ nil, "Niveau test" ], by_level.keys.sort_by(&:to_s)
        assert_equal 1, by_source["whatsapp"].first.size
      end

      test "a teacher is split by the level of the first class they teach" do
        teacher = create_teacher
        classroom = create_classroom(level: create_level(name: "Niveau enseignant"))
        Orm::TeacherClassroom.create!(teacher_id: teacher.id, classroom_id: classroom.id)
        log_signup(teacher.id, at: COHORT, role: "teacher")
        log_signup(999_001, at: COHORT, role: "teacher")

        by_level = @repository.cohorts(population: :teachers, as_of: AS_OF, split: :level)

        assert_equal [ nil, "Niveau enseignant" ], by_level.keys.sort_by(&:to_s)
      end

      test "an unknown split is refused" do
        assert_raises(ArgumentError) { @repository.cohorts(population: :students, as_of: AS_OF, split: :nope) }
      end

      test "without any signup the result is empty" do
        assert_equal({}, @repository.cohorts(population: :students, as_of: AS_OF))
      end
    end
  end
end
