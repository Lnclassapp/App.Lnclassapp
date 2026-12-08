# 🔌 INFRA · Orm::StudyRoomMute
# ADR : 0153
module Orm
  class StudyRoomMute < ApplicationRecord
    belongs_to :classroom, class_name: "Orm::Classroom"
    belongs_to :student, class_name: "Orm::User"
    belongs_to :teacher, class_name: "Orm::User"
  end
end
