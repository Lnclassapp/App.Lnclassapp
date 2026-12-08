require "test_helper"

module UseCases
  module Classroom
    # ADR-0153 : une salle privée se crée pour un élève éligible, avec un nom de 1 à 80 caractères.
    class CreatePrivateStudyRoomTest < ActiveSupport::TestCase
      class FakeRooms
        attr_reader :created

        def create(owner_id:, name:)
          @created = [ owner_id, name ]
          ::Shared::Result.success(:room)
        end
      end

      def actor = Entities::Identity::Actor.new(user_id: 5, role: :student)

      def call(name, allowed: true, rooms: FakeRooms.new)
        [ CreatePrivateStudyRoom.new(rooms:, policy: ->(actor:) { allowed }).call(actor:, name:), rooms ]
      end

      test "crée la salle de l'élève" do
        result, rooms = call("Maths")

        assert_predicate result, :success?
        assert_equal [ 5, "Maths" ], rooms.created
      end

      test "refuse un acteur non éligible sans rien créer" do
        result, rooms = call("Maths", allowed: false)

        assert_equal :forbidden, result.code
        assert_nil rooms.created
      end

      test "refuse un nom vide ou trop long sans rien créer" do
        [ "", "x" * 81 ].each do |name|
          result, rooms = call(name)

          assert_equal :invalid, result.code
          assert_nil rooms.created
        end
      end
    end
  end
end
