# 🧠 DOMAINE · Policies::Classroom::ManageStudyRoomPilotPolicy
# Rôle : réserver le ciblage du pilote aux admins de l’équipe
# ADR : 0153
module Policies
  module Classroom
    class ManageStudyRoomPilotPolicy
      def call(actor:)
        return Shared::Result.success if actor&.team? && actor.team_role == "admin"

        Shared::Result.failure(:forbidden)
      end
    end
  end
end
