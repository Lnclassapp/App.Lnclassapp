# 🔌 INFRA · Résout les droits de la salle à chaque requête
# ADR : 0153
module Queries
  module Classroom
    class StudyRoomAccessQuery
      Access = Data.define(:room, :kind, :actor, :guest, :moderator) do
        def official? = kind == "classe"
        def announce? = official? && actor&.teacher?
        def student? = actor&.student?
        def scope = official? ? { classroom_id: room.id } : { private_study_room_id: room.id }

        def attribution(account:, invitation:)
          { account => actor&.user_id, invitation => guest&.id }
        end

        def sessions = Orm::StudyRoomSession.where(scope)
        def posts = Orm::StudyRoomPost.where(scope)
      end

      def call(kind:, public_id:, actor:, guest_key: nil, at:)
        case kind
        when "classe"
          room = StudyRoomPilotQuery.new.call(actor:).find_by(public_id:)
          Access.new(room:, kind:, actor:, guest: nil, moderator: actor.teacher?) if room
        when "privees"
          found = PrivateStudyRoomsQuery.new.access(actor:, public_id:)
          Access.new(room: found.room, kind:, actor:, guest: nil, moderator: found.can_manage) if found
        when "invite"
          return if guest_key.blank?

          room = Orm::PrivateStudyRoom.find_by(public_id:)
          return unless room

          guest = room.invitations.valid_at(at).where(role: "teacher").where.not(activated_at: nil).find_by(public_id: guest_key)
          Access.new(room:, kind:, actor: nil, guest:, moderator: false) if guest
        end
      end
    end
  end
end
