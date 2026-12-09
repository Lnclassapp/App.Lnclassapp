require "test_helper"

module UseCases
  module Analytics
    # Lot E5 (pilotage-produit), ADR-XXXX-evenements-d-usage-v2 §4.2 et revue de sécurité du Lot 0 : chaque fait s'écrit une fois, pour
    # le bon acteur, avec des propriétés fermées ; une valeur libre est refusée sans écriture.
    class RecordBehaviorTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 9, 9)
      Clock = Data.define(:now)
      FREE_TEXT = "Jean 0700000000".freeze

      setup do
        @log = FakeEventLog.new
        @student = Entities::Identity::Actor.new(user_id: 7, role: :student, school_id: 3)
        @teacher = Entities::Identity::Actor.new(user_id: 8, role: :teacher, school_id: 3)
      end

      def behavior = RecordBehavior.new(event_log: @log, policy: Policies::Analytics::RecordBehaviorPolicy.new, clock: Clock.new(NOW))
      def written = @log.events.map { [ it.name, it.user_id, it.role, it.school_id, it.classroom_id, it.dedup_key, it.properties ] }

      # --- correction_opened -------------------------------------------------------------------------------------------------

      test "correction_opened s'écrit une fois par copie, pour l'élève, avec l'exercice et la médaille" do
        2.times { assert behavior.correction_opened(actor: @student, session_public_id: "Ses0000000001", exercise_id: 42, medal: "silver", classroom_id: 5).success? }

        assert_equal [ [ "correction_opened", 7, "student", 3, 5, "corr:Ses0000000001", { "exercise_id" => 42, "medal" => "silver" } ] ], written
      end

      test "correction_opened accepte une copie sans médaille" do
        assert behavior.correction_opened(actor: @student, session_public_id: "Ses0000000002", exercise_id: 42, medal: nil).success?

        assert_equal [ { "exercise_id" => 42, "medal" => nil } ], @log.events.map(&:properties)
      end

      test "correction_opened refuse une médaille libre, un exercice non entier, un enseignant et un visiteur : rien n'est écrit" do
        assert_equal :invalid, behavior.correction_opened(actor: @student, session_public_id: "S", exercise_id: 42, medal: FREE_TEXT).code
        assert_equal :invalid, behavior.correction_opened(actor: @student, session_public_id: "S", exercise_id: FREE_TEXT, medal: nil).code
        assert_equal :forbidden, behavior.correction_opened(actor: @teacher, session_public_id: "S", exercise_id: 42, medal: nil).code
        assert_equal :forbidden, behavior.correction_opened(actor: nil, session_public_id: "S", exercise_id: 42, medal: nil).code

        assert_empty @log.events
      end

      # --- help_requested ----------------------------------------------------------------------------------------------------

      test "help_requested s'écrit pour tout rôle connecté, chaque demande compte, l'écran est fermé" do
        2.times { assert behavior.help_requested(actor: @student, screen: "student_home").success? }
        assert behavior.help_requested(actor: @teacher, screen: "teacher_home").success?

        assert_equal [ [ "help_requested", 7, "student", 3, nil, nil, { "screen" => "student_home" } ],
                       [ "help_requested", 7, "student", 3, nil, nil, { "screen" => "student_home" } ],
                       [ "help_requested", 8, "teacher", 3, nil, nil, { "screen" => "teacher_home" } ] ], written
      end

      test "help_requested refuse un écran libre et un visiteur : rien n'est écrit" do
        assert_equal :invalid, behavior.help_requested(actor: @student, screen: FREE_TEXT).code
        assert_equal :invalid, behavior.help_requested(actor: @student, screen: nil).code
        assert_equal :forbidden, behavior.help_requested(actor: nil, screen: "other").code

        assert_empty @log.events
      end

      # --- feature_interest --------------------------------------------------------------------------------------------------

      test "feature_interest s'écrit une fois par compte et par porte" do
        Entities::Analytics::Door::ALL.each do |door|
          2.times { assert behavior.feature_interest(actor: @student, feature: door).success? }
        end

        assert_equal Entities::Analytics::Door::ALL.size, @log.named("feature_interest").size
        assert_equal [ "feature_interest", 7, "student", 3, nil, "interest:7:subscribe", { "feature" => "subscribe" } ], written.first
      end

      test "feature_interest refuse une porte libre et un visiteur : rien n'est écrit" do
        assert_equal :invalid, behavior.feature_interest(actor: @student, feature: FREE_TEXT).code
        assert_equal :forbidden, behavior.feature_interest(actor: nil, feature: "littera").code

        assert_empty @log.events
      end

      # --- empty_state_seen --------------------------------------------------------------------------------------------------

      test "empty_state_seen s'écrit une fois par compte, écran et jour" do
        2.times { assert behavior.empty_state_seen(actor: @student, screen: "student_classroom").success? }

        assert_equal [ [ "empty_state_seen", 7, "student", 3, nil, "empty:7:student_classroom:2026-12-09", { "screen" => "student_classroom" } ] ], written
      end

      test "empty_state_seen refuse un écran libre et un visiteur : rien n'est écrit" do
        assert_equal :invalid, behavior.empty_state_seen(actor: @student, screen: FREE_TEXT).code
        assert_equal :forbidden, behavior.empty_state_seen(actor: nil, screen: "student_classroom").code

        assert_empty @log.events
      end

      # --- offline_copy_downloaded -------------------------------------------------------------------------------------------

      test "offline_copy_downloaded s'écrit une fois par exercice et par jour, pour l'élève" do
        2.times { assert behavior.offline_copy_downloaded(actor: @student, exercise_id: 42).success? }

        assert_equal [ [ "offline_copy_downloaded", 7, "student", 3, nil, "offdl:7:42:2026-12-09", { "exercise_id" => 42 } ] ], written
      end

      test "offline_copy_downloaded refuse un exercice libre, un enseignant et un visiteur : rien n'est écrit" do
        assert_equal :invalid, behavior.offline_copy_downloaded(actor: @student, exercise_id: FREE_TEXT).code
        assert_equal :forbidden, behavior.offline_copy_downloaded(actor: @teacher, exercise_id: 42).code
        assert_equal :forbidden, behavior.offline_copy_downloaded(actor: nil, exercise_id: 42).code

        assert_empty @log.events
      end

      # --- study_room_joined -------------------------------------------------------------------------------------------------

      test "study_room_joined s'écrit une fois par salle et par membre, avec le genre et la taille" do
        2.times { assert behavior.study_room_joined(actor: @student, room_id: 11, kind: "private", size: 3).success? }

        assert_equal [ [ "study_room_joined", 7, "student", 3, nil, "srjoin:private:11:7", { "kind" => "private", "size" => 3 } ] ], written
      end

      test "study_room_joined refuse un genre libre, une taille libre, un enseignant et un visiteur : rien n'est écrit" do
        assert_equal :invalid, behavior.study_room_joined(actor: @student, room_id: 11, kind: FREE_TEXT, size: 3).code
        assert_equal :invalid, behavior.study_room_joined(actor: @student, room_id: 11, kind: "private", size: FREE_TEXT).code
        assert_equal :invalid, behavior.study_room_joined(actor: @student, room_id: 11, kind: "private", size: 0).code
        assert_equal :forbidden, behavior.study_room_joined(actor: @teacher, room_id: 11, kind: "private", size: 3).code
        assert_equal :forbidden, behavior.study_room_joined(actor: nil, room_id: 11, kind: "private", size: 3).code

        assert_empty @log.events
      end

      test "un échec du journal ne fait pas échouer le geste" do
        @log.fail_next!

        assert behavior.help_requested(actor: @student, screen: "other").success?
      end
    end
  end
end
