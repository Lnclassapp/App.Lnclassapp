require "test_helper"

module UseCases
  module Classroom
    # ADR-0153 : une invitation élève est anonyme, une invitation enseignant porte un nom d'invité de 1 à 80 caractères.
    class IssuePrivateStudyRoomInvitationTest < ActiveSupport::TestCase
      class FakeRooms
        attr_reader :issued

        def issue(**args)
          @issued = args
          ::Shared::Result.success
        end
      end

      Clock = Data.define(:now)

      NOW = Time.utc(2026, 12, 8, 10)

      def actor = Entities::Identity::Actor.new(user_id: 5, role: :student)

      def call(role:, guest_name:)
        rooms = FakeRooms.new
        result = IssuePrivateStudyRoomInvitation.new(rooms:, clock: Clock.new(NOW), policy: :policy)
                                                .call(actor:, room_id: "r1", role:, guest_name:)
        [ result, rooms ]
      end

      test "une invitation élève ignore le nom d'invité et expire dans 7 jours" do
        result, rooms = call(role: "student", guest_name: "Ignoré")

        assert_predicate result, :success?
        assert_nil rooms.issued[:guest_name]
        assert_equal NOW + 7 * 86_400, rooms.issued[:expires_at]
      end

      test "une invitation enseignant garde son nom d'invité" do
        _, rooms = call(role: "teacher", guest_name: "Mme Durand")

        assert_equal "Mme Durand", rooms.issued[:guest_name]
      end

      test "refuse un rôle inconnu" do
        result, rooms = call(role: "admin", guest_name: "x")

        assert_equal :invalid, result.code
        assert_nil rooms.issued
      end

      test "refuse un enseignant sans nom ou avec un nom trop long" do
        [ "", "x" * 81 ].each do |name|
          result, rooms = call(role: "teacher", guest_name: name)

          assert_equal :invalid, result.code
          assert_nil rooms.issued
        end
      end
    end
  end
end
