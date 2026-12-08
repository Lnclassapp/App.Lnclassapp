# 🔌 INFRA · Orm::StudyRoomGrade
# Rôle : la note (sur 20) et l'appréciation d'un participant ; lues par l'élève concerné et les correcteurs seulement
# ADR  : 0153
module Orm
  class StudyRoomGrade < ApplicationRecord
    belongs_to :study_room_session, class_name: "Orm::StudyRoomSession", inverse_of: :grades
    belongs_to :student, class_name: "Orm::User"
    belongs_to :graded_by, class_name: "Orm::User", optional: true
    belongs_to :graded_by_invitation, class_name: "Orm::PrivateStudyRoomInvitation", optional: true
  end
end
