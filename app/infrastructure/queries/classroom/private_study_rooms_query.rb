# 🔌 INFRA · Queries::Classroom::PrivateStudyRoomsQuery
# Rôle : projection des salles privées du compte et contrôles de lecture
# ADR : 0153
module Queries
  module Classroom
    class PrivateStudyRoomsQuery
      Access = Data.define(:room, :can_manage, :owner)

      def call(actor:)
        scope = Orm::PrivateStudyRoom.all
        return scope.none unless actor&.student?

        member_room_ids = Orm::PrivateStudyRoomMembership.active.where(student_id: actor.user_id).select(:private_study_room_id)
        scope.where(owner_id: actor.user_id).or(scope.where(id: member_room_ids))
      end

      def access(actor:, public_id:)
        room = call(actor:).find_by(public_id:)
        return unless room

        owner = room.owner_id == actor.user_id
        membership = room.memberships.active.find_by(student_id: actor.user_id) unless owner
        allowed = Policies::Classroom::PrivateStudyRoomPolicy
        return unless allowed.read?(actor:, owner_id: room.owner_id, membership:)

        Access.new(room:, can_manage: allowed.manage?(actor:, owner_id: room.owner_id, membership:), owner:)
      end
    end
  end
end
