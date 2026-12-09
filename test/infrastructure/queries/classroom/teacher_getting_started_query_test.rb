require "test_helper"

module Queries
  module Classroom
    # Pilotage produit, Lot I (UDR « accueil enseignant » §3.3, §3.8) : les faits de la liste de démarrage, lus sur les événements
    # existants (class_link_shared, assignment_created, exercise_completed) et sur les classes ; rien n'est rejoué quand tout est fait.
    class TeacherGettingStartedQueryTest < ActiveSupport::TestCase
      TODAY = Date.new(2026, 12, 9)

      setup do
        @school = create_school
        @classroom = create_classroom(school: @school, name: "Tle D 1", school_year: "2026-2027")
        @teacher = create_teacher(school: @school, classrooms: [ @classroom ])
      end

      def facts(teacher = @teacher) = TeacherGettingStartedQuery.new.call(teacher_id: teacher.id, school_id: @school.id, today: TODAY)

      def log(name, user: @teacher, role: "teacher", classroom: @classroom, **properties)
        log_event(name, at: TODAY, user_id: user.id, role:, school_id: @school.id, classroom_id: classroom&.id, properties:)
      end

      test "a teacher who just arrived: one class, nothing else" do
        assert_equal [ 1, false, 0, false, false, @classroom.public_id ],
                     facts.then { [ it.classrooms, it.link_shared, it.students, it.first_assignment, it.active_class, it.first_classroom_public_id ] }
      end

      test "no classroom: nothing, and no classroom to share" do
        row = facts(create_teacher(school: @school))

        assert_equal [ 0, 0, nil ], [ row.classrooms, row.students, row.first_classroom_public_id ]
        assert_not row.active_class
      end

      test "only the active classrooms of the current school and year count" do
        other = create_classroom(school: @school, name: "Tle D 2", school_year: "2000-2001")
        archived = create_classroom(school: @school, name: "Tle D 3", school_year: "2026-2027", status: "archived")
        [ other, archived ].each { Orm::TeacherClassroom.create!(teacher: @teacher, classroom: it) }

        assert_equal 1, facts.classrooms
      end

      test "the link is shared when the teacher has a class_link_shared, on any channel; another teacher's does not count" do
        log("class_link_shared", user: create_teacher(school: @school), channel: "whatsapp", kind: "classroom")
        assert_not facts.link_shared

        log("class_link_shared", channel: "copy", kind: "classroom")
        assert facts.link_shared
      end

      test "students: distinct present students over all the classrooms, a departed or anonymized one is not counted" do
        second = create_classroom(school: @school, name: "Tle D 2", school_year: "2026-2027")
        Orm::TeacherClassroom.create!(teacher: @teacher, classroom: second)
        shared = create_student(classroom: @classroom)
        Orm::ClassroomStudent.create!(classroom: second, student: shared, primary: false, joined_at: Time.current, joined_via: "standard")
        create_student(classroom: second)
        gone = create_student(classroom: @classroom)
        Orm::ClassroomStudent.where(student: gone).update_all(left_at: Time.current)
        create_student(classroom: @classroom, anonymized_at: Time.current)

        assert_equal 2, facts.students
      end

      test "first assignment: the assignment_created event, or an assignment already given before the event existed" do
        assert_not facts.first_assignment

        log("assignment_created", exercises: 1)
        assert facts.first_assignment
        Orm::AnalyticsEvent.delete_all
        assert_not facts.first_assignment

        create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher)
        assert facts.first_assignment
      end

      test "active class: five distinct students completed an exercise in the same class, not four, not five spread over two classes" do
        second = create_classroom(school: @school, name: "Tle D 2", school_year: "2026-2027")
        Orm::TeacherClassroom.create!(teacher: @teacher, classroom: second)
        students = Array.new(5) { create_student }
        4.times { |index| log("exercise_completed", user: students[index], role: "student") }
        log("exercise_completed", user: students.first, role: "student")
        log("exercise_completed", user: students.last, role: "student", classroom: second)
        assert_not facts.active_class

        log("exercise_completed", user: students.last, role: "student")
        assert facts.active_class
      end

      test "a fixed number of queries" do
        count = 0
        counter = ->(*args) { count += 1 unless args.last[:name] == "SCHEMA" }
        ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { facts }

        assert_operator count, :<=, 5
      end
    end
  end
end
