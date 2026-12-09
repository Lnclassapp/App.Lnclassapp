require "test_helper"

module UseCases
  module Classroom
    # ADR-0153 : une salle privée se crée pour un élève éligible, avec un nom de 1 à 80 caractères.
    class CreatePrivateStudyRoomTest < ActiveSupport::TestCase
      class FakeRooms
        attr_reader :created

        Room = Data.define(:id)

        def create(owner_id:, name:)
          @created = [ owner_id, name ]
          ::Shared::Result.success(Room.new(id: 31))
        end
      end

      NOW = Time.utc(2026, 12, 9, 9)
      Clock = Data.define(:now)

      def actor = Entities::Identity::Actor.new(user_id: 5, role: :student, school_id: 2)

      def call(name, allowed: true, rooms: FakeRooms.new)
        [ CreatePrivateStudyRoom.new(rooms:, policy: ->(actor:) { allowed }, event_log: @log, clock: Clock.new(NOW)).call(actor:, name:), rooms ]
      end

      setup { @log = FakeEventLog.new }

      test "crée la salle de l'élève" do
        result, rooms = call("Maths")

        assert_predicate result, :success?
        assert_equal [ 5, "Maths" ], rooms.created
      end

      # Lot E5 (pilotage-produit) : study_room_created, la salle de l'élève, sans son nom.
      test "écrit study_room_created : élève, genre private, taille 1, une fois par salle ; le nom n'y est pas" do
        call("Maths")

        event = @log.named("study_room_created").sole
        assert_equal [ 5, "student", 2, "srcreated:31", { "kind" => "private", "size" => 1 }, NOW ],
                     [ event.user_id, event.role, event.school_id, event.dedup_key, event.properties, event.occurred_at ]
        assert_not_includes event.properties.to_s, "Maths"
      end

      test "une salle qui n'a pas pu être créée n'écrit pas study_room_created" do
        rooms = Class.new { def create(owner_id:, name:) = ::Shared::Result.failure(:conflict) }.new

        result, = call("Maths", rooms:)

        assert_equal :conflict, result.code
        assert_empty @log.events
      end

      test "refuse un acteur non éligible sans rien créer" do
        result, rooms = call("Maths", allowed: false)

        assert_equal :forbidden, result.code
        assert_nil rooms.created
        assert_empty @log.events
      end

      test "refuse un nom vide ou trop long sans rien créer" do
        [ "", "x" * 81 ].each do |name|
          result, rooms = call(name)

          assert_equal :invalid, result.code
          assert_nil rooms.created
          assert_empty @log.events
        end
      end
    end
  end
end
