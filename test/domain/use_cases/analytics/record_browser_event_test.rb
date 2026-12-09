require "test_helper"

module UseCases
  module Analytics
    # Lot D : le domaine du point d'entrée navigateur : deux noms, un envoi vérifié, une écriture qui ne casse jamais le geste.
    class RecordBrowserEventTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 2, 9, 0)
      Clock = Data.define(:now)

      class Deliveries
        def initialize(rows = {}) = @rows = rows
        def find_delivered(user_id:, object_key:) = @rows[[ user_id, object_key ]]
      end

      setup do
        @log = FakeEventLog.new
        @student = Entities::Identity::Actor.new(user_id: 7, role: :student, school_id: 3)
      end

      def call(name, actor: @student, deliveries: Deliveries.new, **extra)
        RecordBrowserEvent.new(event_log: @log, deliveries:, clock: Clock.new(NOW)).call(actor:, name:, **extra)
      end

      test "pwa_installed : écrit sur le compte, clé install:<user>, plateforme connue ou other" do
        assert call("pwa_installed", platform: "ios").success?
        assert call("pwa_installed", platform: "ios").success?
        assert call("pwa_installed", actor: Entities::Identity::Actor.new(user_id: 8, role: :teacher), platform: "<script>").success?

        first, second = @log.named("pwa_installed")
        assert_equal 2, @log.named("pwa_installed").size
        assert_equal [ 7, "student", 3, "install:7", { "platform" => "ios" } ], [ first.user_id, first.role, first.school_id, first.dedup_key, first.properties ]
        assert_equal({ "platform" => "other" }, second.properties)
      end

      test "pwa_installed sans compte : écrit pour le visiteur du cookie, clé install:v:<visiteur>, sans identité" do
        assert call("pwa_installed", actor: nil, platform: "android", visitor_id: "v-1").success?

        event = @log.named("pwa_installed").sole
        assert_nil event.user_id
        assert_equal [ "v-1", "install:v:v-1" ], [ event.visitor_id, event.dedup_key ]
      end

      test "pwa_installed sans compte ni visiteur lisible : rien n'est écrit" do
        assert call("pwa_installed", actor: nil, platform: "android").success?

        assert_empty @log.events
      end

      test "push_opened : un envoi de l'élève écrit une fois, clé pushopen:<id>, motif de l'envoi" do
        deliveries = Deliveries.new([ 7, "result:abc" ] => { id: 42, motive: "result" })

        2.times { assert call("push_opened", deliveries:, delivery: "result:abc").success? }

        event = @log.named("push_opened").sole
        assert_equal [ "pushopen:42", { "motive" => "result" }, 7 ], [ event.dedup_key, event.properties, event.user_id ]
      end

      test "push_opened : sans acteur, envoi inconnu ou absent, rien n'est écrit" do
        deliveries = Deliveries.new([ 7, "result:abc" ] => { id: 42, motive: "result" })

        assert call("push_opened", actor: nil, deliveries:, delivery: "result:abc").success?
        assert call("push_opened", deliveries:, delivery: "result:autre").success?
        assert call("push_opened", deliveries:, delivery: nil).success?
        assert call("push_opened", deliveries:, delivery: [ "x" ]).success?
        assert call("push_opened", deliveries:, delivery: "a" * 500).success?

        assert_empty @log.events
      end

      # ADR-XXXX-evenements-d-usage-v2 §4.1 : la copie du code ou du lien (canal copy), pour l'enseignant et la direction seulement.
      test "class_link_shared : la copie d'un enseignant écrit canal copy et genre, une fois par jour" do
        teacher = Entities::Identity::Actor.new(user_id: 8, role: :teacher, school_id: 3)

        2.times { assert call("class_link_shared", actor: teacher, kind: "classroom").success? }

        event = @log.named("class_link_shared").sole
        assert_equal [ "share:8:classroom:copy:2026-12-02", { "kind" => "classroom", "channel" => "copy" }, "teacher" ],
                     [ event.dedup_key, event.properties, event.role ]
      end

      test "class_link_shared : le genre school n'est accepté que de la direction" do
        teacher = Entities::Identity::Actor.new(user_id: 8, role: :teacher, school_id: 3)
        direction = Entities::Identity::Actor.new(user_id: 9, role: :school_admin, school_id: 3)

        assert call("class_link_shared", actor: teacher, kind: "school").success?
        assert_empty @log.events

        assert call("class_link_shared", actor: direction, kind: "school").success?
        assert_equal [ "school_admin" ], @log.named("class_link_shared").map(&:role)
      end

      test "class_link_shared : genre inconnu, élève ou sans compte, rien n'est écrit" do
        assert call("class_link_shared", kind: "classroom").success? # @student est un élève
        assert call("class_link_shared", actor: nil, kind: "classroom").success?
        assert call("class_link_shared", actor: Entities::Identity::Actor.new(user_id: 8, role: :teacher), kind: "<script>").success?

        assert_empty @log.events
      end

      # Lot E4 : l'ouverture du QR de la classe (canal qr), même règle d'acteur et de genre que la copie ; clé distincte de la copie.
      test "class_link_shared : le QR d'un enseignant écrit canal qr, une fois par jour, à côté de la copie" do
        teacher = Entities::Identity::Actor.new(user_id: 8, role: :teacher, school_id: 3)

        2.times { assert call("class_link_shared", actor: teacher, kind: "classroom", channel: "qr").success? }
        assert call("class_link_shared", actor: teacher, kind: "classroom").success?

        assert_equal [ [ "share:8:classroom:qr:2026-12-02", { "kind" => "classroom", "channel" => "qr" } ],
                       [ "share:8:classroom:copy:2026-12-02", { "kind" => "classroom", "channel" => "copy" } ] ],
                     @log.named("class_link_shared").map { [ it.dedup_key, it.properties ] }
      end

      test "class_link_shared : QR, school réservé à la direction ; élève, sans compte ou canal inconnu, rien n'est écrit" do
        teacher = Entities::Identity::Actor.new(user_id: 8, role: :teacher, school_id: 3)
        direction = Entities::Identity::Actor.new(user_id: 9, role: :school_admin, school_id: 3)

        assert call("class_link_shared", actor: teacher, kind: "school", channel: "qr").success?
        assert call("class_link_shared", kind: "classroom", channel: "qr").success? # élève
        assert call("class_link_shared", actor: nil, kind: "classroom", channel: "qr").success?
        assert call("class_link_shared", actor: teacher, kind: "classroom", channel: "whatsapp").success?
        assert call("class_link_shared", actor: teacher, kind: "classroom", channel: [ "qr" ]).success?
        assert_empty @log.events

        assert call("class_link_shared", actor: direction, kind: "school", channel: "qr").success?
        assert_equal [ "share:9:school:qr:2026-12-02" ], @log.named("class_link_shared").map(&:dedup_key)
      end

      # Revue sécurité #825 : l'équipe ne partage pas de lien de classe ; ni copie ni QR, aucun genre, rien n'est écrit.
      test "class_link_shared : l'équipe n'écrit rien, ni copie ni QR, quel que soit le genre" do
        team = Entities::Identity::Actor.new(user_id: 10, role: :team, team_role: "content")

        %w[classroom school].each do |kind|
          assert call("class_link_shared", actor: team, kind:).success?
          assert call("class_link_shared", actor: team, kind:, channel: "qr").success?
        end

        assert_empty @log.events
      end

      test "un nom non autorisé est refusé (invalid) et n'écrit rien" do
        [ "exercise_completed", "active_day", "", nil, :pwa_installed ].each do |name|
          assert_equal :invalid, call(name).code, name.inspect
        end
        assert_empty @log.events
      end

      test "un échec d'écriture du journal ne fait pas échouer le geste" do
        @log.fail_next!

        assert call("pwa_installed", platform: "android").success?
      end
    end
  end
end
