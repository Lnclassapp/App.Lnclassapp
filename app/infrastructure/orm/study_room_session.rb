# 🔌 INFRA · Orm::StudyRoomSession
# ADR : 0153
module Orm
  class StudyRoomSession < ApplicationRecord
    include HasPublicId

    belongs_to :classroom, class_name: "Orm::Classroom", optional: true
    belongs_to :private_study_room, class_name: "Orm::PrivateStudyRoom", optional: true
    belongs_to :organizer, class_name: "Orm::User", optional: true
    belongs_to :organizer_invitation, class_name: "Orm::PrivateStudyRoomInvitation", optional: true
    belongs_to :course, class_name: "Orm::Course", optional: true

    has_many :participations, class_name: "Orm::StudyRoomParticipation", inverse_of: :study_room_session
    has_one :subject, class_name: "Orm::StudyRoomSubject", inverse_of: :study_room_session
    has_many :copies, class_name: "Orm::StudyRoomCopy", inverse_of: :study_room_session
    has_one :answer_key, class_name: "Orm::StudyRoomAnswerKey", inverse_of: :study_room_session
    has_many :grades, class_name: "Orm::StudyRoomGrade", inverse_of: :study_room_session

    scope :running_at, ->(at) { where("starts_at <= ? AND ends_at > ?", at, at) }
  end
end
