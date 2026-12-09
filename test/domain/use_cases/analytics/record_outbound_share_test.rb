require "test_helper"

module UseCases
  module Analytics
    # ADR-XXXX-evenements-d-usage-v2 §4.1 : relance et partage WhatsApp, écrits par le serveur avant la redirection.
    class RecordOutboundShareTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 9, 9)
      Clock = Data.define(:now)

      setup do
        @log = FakeEventLog.new
        @teacher = Entities::Identity::Actor.new(user_id: 7, role: :teacher, school_id: 3)
        @use_case = RecordOutboundShare.new(event_log: @log, policy: Policies::Analytics::RecordUsagePolicy.new, clock: Clock.new(NOW))
      end

      test "la relance écrit reminder_sent : devoir, nombre d'élèves, canal whatsapp, sans clé d'unicité" do
        2.times { assert @use_case.reminder(actor: @teacher, assignment_id: 11, count: 4, classroom_id: 5).success? }

        events = @log.named("reminder_sent")
        event = events.first
        assert_equal 2, events.size
        assert_equal [ 7, "teacher", 3, 5, nil, { "assignment_id" => 11, "count" => 4, "channel" => "whatsapp" } ],
                     [ event.user_id, event.role, event.school_id, event.classroom_id, event.dedup_key, event.properties ]
      end

      test "le partage de classe par WhatsApp écrit class_link_shared, une fois par jour" do
        2.times { assert @use_case.link(actor: @teacher, kind: "classroom", classroom_id: 5).success? }

        event = @log.named("class_link_shared").sole
        assert_equal [ "share:7:classroom:whatsapp:2026-12-09", 5, { "kind" => "classroom", "channel" => "whatsapp" } ],
                     [ event.dedup_key, event.classroom_id, event.properties ]
      end

      test "le partage de l'établissement s'écrit pour la direction" do
        direction = Entities::Identity::Actor.new(user_id: 8, role: :school_admin, school_id: 3)

        assert @use_case.link(actor: direction, kind: "school").success?
        assert_equal "school_admin", @log.named("class_link_shared").sole.role
      end

      test "un genre inconnu est refusé, un élève ou personne n'écrit rien" do
        assert_equal :invalid, @use_case.link(actor: @teacher, kind: "other").code
        assert_equal :forbidden, @use_case.link(actor: nil, kind: "classroom").code
        assert_equal :forbidden, @use_case.link(actor: Entities::Identity::Actor.new(user_id: 9, role: :student), kind: "classroom").code
        assert_equal :forbidden, @use_case.reminder(actor: nil, assignment_id: 1, count: 1, classroom_id: 5).code
        assert_empty @log.events
      end

      test "l'équipe passe sans rien écrire" do
        team = Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "admin")

        assert @use_case.link(actor: team, kind: "classroom").success?
        assert_empty @log.events
      end

      test "un journal qui échoue ne bloque pas la redirection" do
        @log.fail_next!

        assert @use_case.reminder(actor: @teacher, assignment_id: 11, count: 4, classroom_id: 5).success?
      end
    end
  end
end
