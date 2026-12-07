# 🔌 INFRA · Orm::StudyRoomParticipation
# ADR : 0153
module Orm
  class StudyRoomParticipation < ApplicationRecord
    belongs_to :study_room_session, class_name: "Orm::StudyRoomSession"
    belongs_to :student, class_name: "Orm::User"
    belongs_to :removed_by, class_name: "Orm::User", optional: true
  end
end
