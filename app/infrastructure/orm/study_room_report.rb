# 🔌 INFRA · Orm::StudyRoomReport
# ADR : 0153
module Orm
  class StudyRoomReport < ApplicationRecord
    belongs_to :study_room_post, class_name: "Orm::StudyRoomPost"
    belongs_to :reporter, class_name: "Orm::User"
    belongs_to :resolved_by, class_name: "Orm::User", optional: true
  end
end
