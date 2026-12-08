# 🔌 INFRA · Orm::PrivateStudyRoom
# Rôle : salle de révision privée et propriétaire
# ADR : 0153 · UDR : 0197
module Orm
  class PrivateStudyRoom < ApplicationRecord
    include HasPublicId

    belongs_to :owner, class_name: "Orm::User"
    has_many :memberships, class_name: "Orm::PrivateStudyRoomMembership", inverse_of: :private_study_room
    has_many :invitations, class_name: "Orm::PrivateStudyRoomInvitation", inverse_of: :private_study_room
  end
end
