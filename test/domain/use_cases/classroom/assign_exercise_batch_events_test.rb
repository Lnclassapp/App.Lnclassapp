require "test_helper"
require_relative "assign_exercise_batch_test"

module UseCases
  module Classroom
    # dashboard-aarrr, Lot C : un devoir donné à deux classes écrit deux `assignment_created` (clé assign:<envoi>:<classe>) et un seul
    # `active_day` de l'enseignant ; un envoi sans rien de créé, ou refusé, n'écrit rien.
    class AssignExerciseBatchEventsTest < ActiveSupport::TestCase
      Base = AssignExerciseBatchTest
      MONDAY = Base::MONDAY

      setup do
        @classes = [ Entities::Classroom::Classroom.new(school_id: 1, id: 3, public_id: "cls3e1", name: "3e 1", teacher_ids: [ 7 ], level_id: 9),
                     Entities::Classroom::Classroom.new(school_id: 1, id: 4, public_id: "cls3e2", name: "3e 2", teacher_ids: [ 7 ], level_id: 9) ]
        resources = (1..3).to_h do |n|
          [ [ "Exercise", "ex#{n}" ], Base::Resolved.new(assignable: Base::Assignable.new(type: "Exercise", id: n, key: "ex#{n}", name: "E#{n}"),
                                                         status: "published", parents_published: true, course_level: { level_id: 9, series_id: nil }) ]
        end
        @assignments = Base::FakeAssignments.new(resources)
        @session_days = Base::FakeSessionDays.new([ 7, 3 ] => [ 1, 4 ], [ 7, 4 ] => [ 1, 4 ])
        @event_log = FakeEventLog.new
        @teacher = Entities::Identity::Actor.new(user_id: 7, role: :teacher, school_id: 1)
      end

      def send_batch(ids, classroom:, actor: @teacher)
        AssignExerciseBatch.new(classrooms: Base::FakeClassrooms.new(*@classes), assignments: @assignments, session_days: @session_days,
                                transaction: FakeTransaction.new,
                                policy: Policies::Classroom::AssignPolicy.new,
                                session_days_policy: Policies::Classroom::SetSessionDaysPolicy.new,
                                clock: Base::Clock.new(MONDAY), push_pass: FakePushPass.new, event_log: @event_log)
                           .call(actor:, classroom_public_id: classroom, exercise_public_ids: ids)
      end

      test "un devoir donné à deux classes écrit deux assignment_created et un seul active_day de l'enseignant" do
        first = send_batch(%w[ex1 ex2], classroom: "cls3e1").value.created.first.batch_public_id
        second = send_batch(%w[ex1 ex2], classroom: "cls3e2").value.created.first.batch_public_id

        created = @event_log.named("assignment_created")
        assert_equal [ "assign:#{first}:3", "assign:#{second}:4" ], created.map(&:dedup_key)
        assert_equal [ [ 3, 1, 7, "teacher", { "exercises" => 2 } ], [ 4, 1, 7, "teacher", { "exercises" => 2 } ] ],
                     created.map { [ it.classroom_id, it.school_id, it.user_id, it.role, it.properties ] }
        active = @event_log.named("active_day").sole
        assert_equal [ 7, "teacher", 1, "active:7:2026-10-05" ], [ active.user_id, active.role, active.school_id, active.dedup_key ]
      end

      test "le nombre d'exercices est celui réellement créé, pas celui demandé" do
        send_batch(%w[ex1], classroom: "cls3e1")
        send_batch(%w[ex1 ex2], classroom: "cls3e1")

        assert_equal [ 1, 1 ], @event_log.named("assignment_created").map { it.properties["exercises"] }
      end

      test "un envoi dont tout est déjà assigné, ou refusé, n'écrit rien" do
        send_batch(%w[ex1], classroom: "cls3e1")
        @event_log.events.clear

        send_batch(%w[ex1], classroom: "cls3e1")
        send_batch(%w[ex9], classroom: "cls3e1")
        send_batch(%w[ex1], classroom: "cls3e1", actor: Entities::Identity::Actor.new(user_id: 8, role: :teacher, school_id: 1))
        assert_empty @event_log.events
      end

      test "l'équipe qui envoie écrit assignment_created mais pas d'active_day d'enseignant" do
        team = Entities::Identity::Actor.new(user_id: 99, role: :team, team_role: "content")
        send_batch(%w[ex1], classroom: "cls3e1", actor: team)

        assert_equal 1, @event_log.named("assignment_created").size
        assert_empty @event_log.named("active_day")
      end

      test "un journal qui échoue ne fait pas échouer l'envoi" do
        @event_log.fail_next!

        assert send_batch(%w[ex1], classroom: "cls3e1").success?
      end
    end
  end
end
