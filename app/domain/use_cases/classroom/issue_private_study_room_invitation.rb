# 🧠 DOMAINE · UseCases::Classroom::IssuePrivateStudyRoomInvitation
# Rôle : émettre une invitation temporaire de rôle élève ou enseignant
# ADR : 0153
module UseCases
  module Classroom
    class IssuePrivateStudyRoomInvitation
      def initialize(rooms:, clock:, policy:)
        @rooms = rooms
        @clock = clock
        @policy = policy
      end

      def call(actor:, room_id:, role:, guest_name:)
        return Shared::Result.failure(:invalid) unless %w[student teacher].include?(role)

        guest_name = nil if role == "student"
        return Shared::Result.failure(:invalid) if role == "teacher" && !guest_name.length.between?(1, 80)

        @rooms.issue(actor:, room_id:, role:, guest_name:, expires_at: @clock.now + 7 * 86_400, policy: @policy)
      end
    end
  end
end
