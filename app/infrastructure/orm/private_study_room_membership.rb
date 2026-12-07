# 🔌 INFRA · Orm::PrivateStudyRoomMembership
# Rôle : adhésion élève, rôle de gestion et retrait persistant
# ADR : 0153
module Orm
  class PrivateStudyRoomMembership < ApplicationRecord
    belongs_to :private_study_room, class_name: "Orm::PrivateStudyRoom"
    belongs_to :student, class_name: "Orm::User"

    scope :active, -> { where(revoked_at: nil) }
  end
end
