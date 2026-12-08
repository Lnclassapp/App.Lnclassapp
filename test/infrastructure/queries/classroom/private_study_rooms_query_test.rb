require "test_helper"

module Queries
  module Classroom
    # ADR-0153 : un élève ne voit que les salles privées dont il est propriétaire ou membre actif.
    class PrivateStudyRoomsQueryTest < ActiveSupport::TestCase
      setup do
        @owner = create_student
        @member = create_student
        @room = Orm::PrivateStudyRoom.create!(owner: @owner, name: "Maths")
        @membership = Orm::PrivateStudyRoomMembership.create!(private_study_room: @room, student: @member)
        @query = PrivateStudyRoomsQuery.new
      end

      def actor(user, role = :student) = Entities::Identity::Actor.new(user_id: user.id, role:)

      test "non-students and visitors see nothing" do
        assert_empty @query.call(actor: nil)
        assert_empty @query.call(actor: actor(@owner, :teacher))
      end

      test "the owner manages the room" do
        access = @query.access(actor: actor(@owner), public_id: @room.public_id)

        assert_equal [ @room, true, true ], [ access.room, access.can_manage, access.owner ]
      end

      test "an active member reads but only an admin member manages" do
        access = @query.access(actor: actor(@member), public_id: @room.public_id)
        assert_equal [ false, false ], [ access.can_manage, access.owner ]

        @membership.update!(admin: true)
        assert @query.access(actor: actor(@member), public_id: @room.public_id).can_manage
      end

      test "a removed member or a stranger has no access" do
        @membership.update!(revoked_at: Time.current)

        assert_nil @query.access(actor: actor(@member), public_id: @room.public_id)
        assert_nil @query.access(actor: actor(create_student), public_id: @room.public_id)
        assert_nil @query.access(actor: actor(@owner), public_id: "inconnue")
      end
    end
  end
end
