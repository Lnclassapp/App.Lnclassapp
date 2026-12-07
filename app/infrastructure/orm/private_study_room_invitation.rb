# 🔌 INFRA · Orm::PrivateStudyRoomInvitation
# Rôle : invitation révocable et activation du professeur invité
# ADR : 0153
module Orm
  class PrivateStudyRoomInvitation < ApplicationRecord
    include HasPublicId

    belongs_to :private_study_room, class_name: "Orm::PrivateStudyRoom"

    scope :valid_at, ->(at) { where(revoked_at: nil).where("expires_at > ?", at) }

    def teacher? = role == "teacher"
  end
end
