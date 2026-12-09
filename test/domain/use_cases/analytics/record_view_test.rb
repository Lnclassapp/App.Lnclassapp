require "test_helper"

module UseCases
  module Analytics
    # ADR-XXXX-evenements-d-usage-v2 §4.1, §4.3 : une consultation s'écrit pour l'acteur seul, nom et objet fermés, une fois par jour.
    class RecordViewTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 9, 9)
      Clock = Data.define(:now)

      setup do
        @log = FakeEventLog.new
        @teacher = Entities::Identity::Actor.new(user_id: 7, role: :teacher, school_id: 3)
      end

      def view(actor: @teacher, object: "assignment", object_id: "AsSiGnMeNt0001", classroom_id: 5, assignment_id: 42)
        RecordView.new(event_log: @log, policy: Policies::Analytics::RecordUsagePolicy.new, clock: Clock.new(NOW)).call(actor:, object:, object_id:, classroom_id:, assignment_id:)
      end

      test "un suivi de devoir s'écrit pour l'enseignant, clé view:<empreinte>, une fois par jour, sans l'identifiant de l'objet" do
        assert view.success?
        assert view.success?

        event = @log.named("followup_viewed").sole
        digest = Digest::SHA256.hexdigest("7:assignment:AsSiGnMeNt0001:2026-12-09")
        assert_equal [ 7, "teacher", 3, 5, "view:#{digest}", { "object" => "assignment", "assignment_id" => 42 } ],
                     [ event.user_id, event.role, event.school_id, event.classroom_id, event.dedup_key, event.properties ]
        refute_includes event.dedup_key, "AsSiGnMeNt0001"
      end

      test "la fiche d'un élève s'écrit pour la direction, sans identité de l'élève dans les propriétés" do
        direction = Entities::Identity::Actor.new(user_id: 8, role: :school_admin, school_id: 3)

        assert view(actor: direction, object: "student", object_id: "StUdEnT0000001").success?

        event = @log.named("followup_viewed").sole
        assert_equal [ "school_admin", { "object" => "student" } ], [ event.role, event.properties ]
      end

      test "une fiche d'élève n'écrit aucun identifiant d'élève ni de devoir, ni dans les propriétés ni dans la clé" do
        view(object: "student", object_id: "StUdEnT0000001", assignment_id: 42)

        event = @log.named("followup_viewed").sole
        assert_equal({ "object" => "student" }, event.properties)
        refute_includes event.dedup_key, "StUdEnT0000001"
      end

      test "un objet hors liste est refusé et n'écrit rien" do
        assert_equal :invalid, view(object: "payment").code
        assert_empty @log.events
      end

      test "un élève, l'équipe ou personne n'écrivent rien" do
        [ Entities::Identity::Actor.new(user_id: 9, role: :student),
          Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "admin"), nil ].each do |actor|
          assert view(actor:).success?
        end
        assert_empty @log.events
      end

      test "un journal qui échoue ne casse pas la consultation" do
        @log.fail_next!

        assert view.success?
      end
    end
  end
end
