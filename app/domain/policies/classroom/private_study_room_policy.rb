# 🧠 DOMAINE · Policies::Classroom::PrivateStudyRoomPolicy
# Rôle : lecture, gestion des invitations et retrait des membres
# ADR : 0153
module Policies
  module Classroom
    module PrivateStudyRoomPolicy
      def self.read?(actor:, owner_id:, membership:)
        actor&.student? && (actor.user_id == owner_id || membership && membership.revoked_at.nil?)
      end

      def self.manage?(actor:, owner_id:, membership:)
        read?(actor:, owner_id:, membership:) && (actor.user_id == owner_id || membership&.admin)
      end
    end
  end
end
