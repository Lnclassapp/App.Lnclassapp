require "test_helper"

module UseCases
  module Assessment
    # Chantier dashboard-aarrr, Lot A : une copie hors ligne rangée écrit exercise_completed et active_day ; la rejouer ne double rien.
    class SyncOfflineCopyEventsTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 2, 12)
      UUID = "3f2b8a1e-5c4d-4e6f-9a7b-1c2d3e4f5a6b".freeze
      Clock = Data.define(:now)
      Access = Data.define(:blocked) { def blocked? = blocked }

      class FakeAccess
        def call(student_id:, at:) = Access.new(false)
      end

      setup do
        @exercise = create_exercise(questions: 2)
        @student = create_student_for(@exercise.course)
        @actor = Entities::Identity::Actor.new(user_id: @student.id, role: :student, school_id: 3)
        @first, @second = @exercise.questions.order(:position).to_a
        @log = FakeEventLog.new
      end

      def shown(question, id)
        order = Entities::Assessment::AnswerShuffle.for(session_id: @exercise.id, question_id: question.id, ids: question.answers.pluck(:id))
        [ order.index(id).to_s ]
      end

      def right(question) = question.answers.find_by!(correct: true).id

      def payload(blank: false)
        token = Repositories::Assessment::OfflinePackSigner.new.sign(
          student_id: @student.id, exercise_id: @exercise.id, issued_at: NOW - 3600,
          digest: Queries::Assessment::OfflinePackQuery.new.call(public_id: @exercise.public_id).digest
        )
        answers = blank ? {} : [ @first, @second ].to_h { [ it.id.to_s, { display_order: shown(it, right(it)) } ] }
        { client_copy_id: UUID, exercise_public_id: @exercise.public_id, pack_token: token, started_at: (NOW - 1800).iso8601,
          submitted_at: (NOW - 600).iso8601, answers: }
      end

      # Annuaire réel des classes, sauf la classe principale de l'élève, inconnue.
      class NoPrimaryClass < Repositories::Classroom::MembershipRepository
        def primary_for(student_id:) = nil
      end

      def sync(event_log: @log, memberships: Repositories::Classroom::MembershipRepository.new, blank: false)
        UseCases::Assessment::SyncOfflineCopy.new(
          signer: Repositories::Assessment::OfflinePackSigner.new, exercises: Repositories::Assessment::ExerciseRepository.new,
          sessions: Repositories::Assessment::ExerciseSessionRepository.new, gaps: Repositories::Assessment::KnowledgeGapRepository.new,
          badges: Repositories::Assessment::BadgeRepository.new, memberships:,
          assignments: Repositories::Classroom::AssignmentRepository.new, policy: Policies::Assessment::StartSessionPolicy.new,
          transaction: Repositories::Shared::Transaction.new, clock: Clock.new(NOW), access: FakeAccess.new,
          current_digest: ->(exercise) { Queries::Assessment::OfflinePackQuery.new.call(public_id: exercise.public_id).digest },
          push_pass: FakePushPass.new, event_log:
        ).call(actor: @actor, dto: Dtos::Assessment::OfflineCopyInput.new(**payload(blank:)))
      end

      test "une copie hors ligne rangée écrit un exercise_completed : médaille, score, durée du travail" do
        assert_predicate sync, :success?

        completed = @log.named("exercise_completed").sole
        assert_equal [ @student.id, "student", "done:#{Orm::ExerciseSession.find_by!(client_copy_id: UUID).public_id}" ],
                     [ completed.user_id, completed.role, completed.dedup_key ]
        assert_equal [ "diamond", 100.0, 1200, @exercise.id ], completed.properties.values_at("medal", "score", "duration_s", "exercise_id")
        assert_equal NOW - 600, completed.occurred_at
        assert_equal 1, @log.named("active_day").size
      end

      # Lot E5 (pilotage-produit) : offline_copy_synced, une fois par copie rangée, à l'heure de réception.
      test "une copie hors ligne rangée écrit offline_copy_synced : élève, exercice, une fois par copie, à l'heure de réception" do
        2.times { assert_predicate sync, :success? }

        synced = @log.named("offline_copy_synced").sole
        assert_equal [ @student.id, "student", 3, "offsync:#{Orm::ExerciseSession.find_by!(client_copy_id: UUID).public_id}", { "exercise_id" => @exercise.id }, NOW ],
                     [ synced.user_id, synced.role, synced.school_id, synced.dedup_key, synced.properties, synced.occurred_at ]
      end

      test "une copie refusée n'écrit pas offline_copy_synced" do
        other = Entities::Identity::Actor.new(user_id: @student.id + 1, role: :student, school_id: 3)
        UseCases::Assessment::SyncOfflineCopy.new(
          signer: Repositories::Assessment::OfflinePackSigner.new, exercises: Repositories::Assessment::ExerciseRepository.new,
          sessions: Repositories::Assessment::ExerciseSessionRepository.new, gaps: Repositories::Assessment::KnowledgeGapRepository.new,
          badges: Repositories::Assessment::BadgeRepository.new, memberships: Repositories::Classroom::MembershipRepository.new,
          assignments: Repositories::Classroom::AssignmentRepository.new, policy: Policies::Assessment::StartSessionPolicy.new,
          transaction: Repositories::Shared::Transaction.new, clock: Clock.new(NOW), access: FakeAccess.new,
          current_digest: ->(exercise) { Queries::Assessment::OfflinePackQuery.new.call(public_id: exercise.public_id).digest },
          push_pass: FakePushPass.new, event_log: @log
        ).call(actor: other, dto: Dtos::Assessment::OfflineCopyInput.new(**payload))

        assert_empty @log.events
      end

      test "la même copie synchronisée deux fois ne laisse qu'un exercise_completed et un active_day" do
        2.times { assert_predicate sync, :success? }

        assert_equal [ 1, 1 ], [ @log.named("exercise_completed").size, @log.named("active_day").size ]
      end

      test "une copie vide n'a pas de médaille ; sans classe principale, l'événement n'a pas de classe" do
        assert_predicate sync(blank: true, memberships: NoPrimaryClass.new), :success?

        completed = @log.named("exercise_completed").sole
        assert_equal [ nil, 0.0, nil ], [ completed.properties["medal"], completed.properties["score"], completed.classroom_id ]
      end

      test "une copie refusée n'écrit rien" do
        stranger = create_student_for(@exercise.course)
        @actor = Entities::Identity::Actor.new(user_id: stranger.id, role: :student)

        assert_predicate sync, :failure?
        assert_empty @log.events
      end

      test "une panne du journal ne casse pas la synchronisation ; sans journal elle réussit comme avant" do
        @log.fail_next!

        assert_predicate sync, :success?
        assert_predicate sync(event_log: nil), :success?
      end
    end
  end
end
