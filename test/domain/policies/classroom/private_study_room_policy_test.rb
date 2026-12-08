require "test_helper"

module Policies
  module Classroom
    # ADR-0153 : le propriétaire et les membres actifs lisent la salle ; le propriétaire et les admins la gèrent.
    class PrivateStudyRoomPolicyTest < ActiveSupport::TestCase
      Membership = Data.define(:revoked_at, :admin)

      def student(id) = Entities::Identity::Actor.new(user_id: id, role: :student)

      def read?(actor, membership: nil) = PrivateStudyRoomPolicy.read?(actor:, owner_id: 1, membership:)

      def manage?(actor, membership: nil) = PrivateStudyRoomPolicy.manage?(actor:, owner_id: 1, membership:)

      test "un visiteur ou un non-élève ne lit pas" do
        assert_not read?(nil)
        assert_not read?(Entities::Identity::Actor.new(user_id: 1, role: :teacher))
      end

      test "le propriétaire lit et gère sans adhésion" do
        assert read?(student(1))
        assert manage?(student(1))
      end

      test "un membre actif lit, un membre révoqué ou un inconnu non" do
        assert read?(student(2), membership: Membership.new(revoked_at: nil, admin: false))
        assert_not read?(student(2), membership: Membership.new(revoked_at: Time.current, admin: false))
        assert_not read?(student(2))
      end

      test "seul un membre admin gère" do
        assert manage?(student(2), membership: Membership.new(revoked_at: nil, admin: true))
        assert_not manage?(student(2), membership: Membership.new(revoked_at: nil, admin: false))
        assert_not manage?(student(2))
      end
    end
  end
end
