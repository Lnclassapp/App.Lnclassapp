require "test_helper"

module Queries
  module Classroom
    # Pilotage produit, Lot I (UDR « accueil enseignant » §3.2) : les faits lus en direct pour « À faire aujourd'hui », en nombre
    # fixe de requêtes quel que soit le nombre de classes ; les seuils eux-mêmes sont jugés par le domaine.
    class TeacherTodayQueryTest < ActiveSupport::TestCase
      TODAY = Date.new(2026, 12, 9)

      setup do
        @school = create_school
        @svt = create_material(name: "SVT", category: "science")
        @tle = create_level(name: "Tle", position: 7)
        @series = create_series(name: "D")
        @classroom = create_classroom(school: @school, level: @tle, series: @series, name: "Tle D 1", school_year: "2026-2027")
        @teacher = create_teacher(school: @school, material: @svt, classrooms: [ @classroom ])
        @essential = create_essential(course: create_course(material: @svt, level: @tle))
        @students = Array.new(4) { create_student(classroom: @classroom) }
      end

      def facts(teacher = @teacher, **) = TeacherTodayQuery.new.call(teacher_id: teacher.id, school_id: @school.id, today: TODAY, **)
      def fact(**) = facts(**).sole
      def exercise(essential: @essential, **) = create_exercise(essential:, **)

      def assign(due: TODAY - 1, classroom: @classroom, by: @teacher, exercise: exercise(title: "Devoir #{due}"), **)
        create_assignment(classroom:, assignable: exercise, by:, due_on: due, assigned_at: (due - 1).in_time_zone.change(hour: 10), **)
      end

      def hand_in(student, assignment, score: 100)
        create_exercise_session(student:, exercise: Orm::Exercise.find(assignment.assignable_id), status: "completed", score_percent: score,
                                classroom_assignment: assignment)
      end

      def log(name, user: @teacher, on: TODAY, **properties)
        log_event(name, at: on, user_id: user.id, role: "teacher", school_id: @school.id, classroom_id: @classroom.id, properties:)
      end

      test "a classroom: identity, catalogue slugs, short level name, present students" do
        gone = create_student(classroom: @classroom)
        Orm::ClassroomStudent.where(student: gone).update_all(left_at: Time.current)
        create_student(classroom: @classroom, anonymized_at: Time.current)

        row = fact

        assert_equal [ @classroom.public_id, "Tle D 1", "Tle D", "tle", "d", 4 ],
                     [ row.public_id, row.name, row.level_short, row.level_slug, row.series_slug, row.present ]
        assert_nil row.last_assigned_on
        assert_equal 0, row.active_assignments
      end

      test "no declared classroom: nothing, and no query beyond the first" do
        assert_empty facts(create_teacher(school: @school))
      end

      test "only the active classrooms of the current school year and school" do
        other_year = create_classroom(school: @school, level: @tle, name: "Tle D 2", school_year: "2000-2001")
        archived = create_classroom(school: @school, level: @tle, name: "Tle D 3", school_year: "2026-2027", status: "archived")
        other_school = create_classroom(school: create_school, level: @tle, name: "Tle D 4", school_year: "2026-2027")
        [ other_year, archived, other_school ].each { Orm::TeacherClassroom.create!(teacher: @teacher, classroom: it) }

        assert_equal [ "Tle D 1" ], facts.map(&:name)
      end

      test "overdue: the oldest assignment that someone did not hand in, with how many missed it" do
        newer = assign(due: TODAY - 1)
        older = assign(due: TODAY - 5)
        hand_in(@students.first, older)
        hand_in(@students.second, newer)

        overdue = fact.overdue

        assert_equal [ older.public_id, "Devoir #{TODAY - 5}", TODAY - 5, 3, false ],
                     [ overdue.assignment_public_id, overdue.title, overdue.due_on, overdue.missing, overdue.reminded_today ]
      end

      test "overdue: an assignment everybody handed in is skipped for the next oldest" do
        done = assign(due: TODAY - 5)
        later = assign(due: TODAY - 2)
        @students.each { hand_in(it, done) }

        assert_equal [ later.public_id, 4 ], [ fact.overdue.assignment_public_id, fact.overdue.missing ]
      end

      test "overdue: none when nothing is due, due today, or everything is handed in; the window is 14 days" do
        assign(due: TODAY)
        assign(due: TODAY + 2)
        assign(due: TODAY - 15)
        assert_nil fact.overdue

        assign(due: TODAY - 14)
        assert_equal TODAY - 14, fact.overdue.due_on
      end

      test "refusal: a classroom of the same school the teacher is not attached to produces no fact" do
        other = create_classroom(school: @school, level: @tle, name: "Tle D 9", school_year: "2026-2027")
        create_student(classroom: other)
        assign(classroom: other, by: @teacher, due: TODAY - 2)

        assert_equal [ "Tle D 1" ], facts.map(&:name)
      end

      test "refusal: an assignment of a subject the teacher does not teach in this school yields neither overdue nor remediation" do
        maths = create_material(name: "Maths")
        foreign = create_exercise(essential: create_essential(course: create_course(material: maths, level: @tle)))
        assign(exercise: foreign, due: TODAY - 2)

        assert_nil fact.overdue
        assert_nil fact.remediation
      end

      test "overdue: a student who left or an anonymized one is not missing; an archived or other subject assignment is not read" do
        assignment = assign(due: TODAY - 1)
        @students.first(3).each { hand_in(it, assignment) }
        assert_equal 1, fact.overdue.missing
        Orm::ClassroomStudent.where(student: @students.last).update_all(left_at: Time.current)
        assert_nil fact.overdue

        assign(due: TODAY - 2, status: "archived")
        assign(due: TODAY - 3, exercise: create_exercise(essential: create_essential(course: create_course(material: create_material(name: "Maths")))))
        assert_nil fact.overdue
      end

      test "overdue: a reminder sent today for that assignment, by anyone, marks it; yesterday's or another assignment's does not" do
        assignment = assign(due: TODAY - 1)
        log("reminder_sent", assignment_id: assignment.id, count: 4, channel: "whatsapp", on: TODAY - 1)
        log("reminder_sent", assignment_id: assignment.id + 1000, count: 4, channel: "whatsapp")
        assert_not fact.overdue.reminded_today

        log("reminder_sent", user: create_teacher(school: @school), assignment_id: assignment.id, count: 4, channel: "whatsapp")
        assert fact.overdue.reminded_today
      end

      test "assignments: active ones counted, last assignment date over every assignment, any status" do
        assign(due: TODAY + 3)
        assign(due: TODAY - 9, status: "archived")

        row = fact

        assert_equal 1, row.active_assignments
        assert_equal TODAY + 2, row.last_assigned_on
      end

      test "a classroom with no assignment has no last assignment date" do
        assert_nil fact.last_assigned_on
      end

      test "remediation: the most recent overdue assignment, each question counted on the best session of each present student" do
        old = assign(due: TODAY - 6)
        recent = assign(due: TODAY - 2)
        questions = recent.then { Orm::Exercise.find(it.assignable_id).questions.order(:position).to_a }
        @students.first(3).each do |student|
          first = hand_in(student, recent, score: 40)
          create_attempt(session: first, question: questions.first, correct: false)
          create_attempt(session: first, question: questions.second, correct: false)
        end
        # The second try is the best session of the first student: it replaces the first one.
        better = hand_in(@students.first, recent, score: 100)
        create_attempt(session: better, question: questions.first, correct: true)
        create_attempt(session: better, question: questions.second, correct: false)
        # An attempt of a student who left is not counted.
        gone = create_student(classroom: @classroom)
        Orm::ClassroomStudent.where(student: gone).update_all(left_at: Time.current)
        create_attempt(session: hand_in(gone, recent), question: questions.first, correct: true)
        hand_in(@students.last, old)

        remediation = fact.remediation

        assert_equal [ recent.public_id, TODAY - 2 ], [ remediation.assignment_public_id, remediation.due_on ]
        assert_equal [ [ 1, 1, 3 ], [ 2, 0, 3 ] ], remediation.questions.map { [ it.number, it.correct, it.answered ] }
      end

      test "remediation: a question nobody answered counts zero answers; no remediation without an overdue assignment" do
        assert_nil fact.remediation
        assign(due: TODAY - 1)

        assert_equal [ [ 1, 0, 0 ], [ 2, 0, 0 ] ], fact.remediation.questions.map { [ it.number, it.correct, it.answered ] }
      end

      test "remediation: an exercise is ready when the same notion has another published exercise, never the assigned one" do
        assigned = exercise
        assign(due: TODAY - 1, exercise: assigned)
        assert_not fact.remediation.exercise

        exercise(status: "draft")
        assert_not fact.remediation.exercise

        exercise
        assert fact.remediation.exercise
      end

      test "remediation: the follow-up opened after the due date marks it, on the due day or by someone else it does not" do
        assignment = assign(due: TODAY - 3)
        log("followup_viewed", object: "assignment", assignment_id: assignment.id, on: TODAY - 3)
        log("followup_viewed", user: create_teacher(school: @school), object: "assignment", assignment_id: assignment.id, on: TODAY - 1)
        log("followup_viewed", object: "assignment", assignment_id: assignment.id + 1000, on: TODAY - 1)
        assert_not fact.remediation.viewed_after_due

        log("followup_viewed", object: "assignment", assignment_id: assignment.id, on: TODAY - 2)
        assert fact.remediation.viewed_after_due
      end

      test "one row per classroom, in level then name order, whatever the number of classrooms: a fixed number of queries" do
        six = create_level(name: "6ème", position: 1)
        extra = Array.new(5) do |index|
          create_classroom(school: @school, level: six, name: "6ème #{index + 1}", school_year: "2026-2027").tap do |classroom|
            Orm::TeacherClassroom.create!(teacher: @teacher, classroom:)
            create_student(classroom:)
            assign(classroom:, due: TODAY - 1 - index)
          end
        end
        assign(due: TODAY - 1)

        assert_equal [ "6e", "6e", "6e", "6e", "6e", "Tle D" ], facts.map(&:level_short)
        assert_equal extra.size + 1, facts.size
        assert_operator count_queries { facts }, :<=, 14
        extra.first(2).each { Orm::TeacherClassroom.where(classroom: it).delete_all }
        assert_equal count_queries { facts }, count_queries { facts }
      end

      def count_queries(&)
        count = 0
        counter = ->(*args) { count += 1 unless args.last[:name] == "SCHEMA" }
        ActiveSupport::Notifications.subscribed(counter, "sql.active_record", &)
        count
      end
    end
  end
end
