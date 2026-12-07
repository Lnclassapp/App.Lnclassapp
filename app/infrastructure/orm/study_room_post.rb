# 🔌 INFRA · Orm::StudyRoomPost
# ADR : 0153
module Orm
  class StudyRoomPost < ApplicationRecord
    include HasPublicId

    belongs_to :classroom, class_name: "Orm::Classroom", optional: true
    belongs_to :private_study_room, class_name: "Orm::PrivateStudyRoom", optional: true
    belongs_to :author, class_name: "Orm::User", optional: true
    belongs_to :author_invitation, class_name: "Orm::PrivateStudyRoomInvitation", optional: true
    belongs_to :reply_to, class_name: "Orm::StudyRoomPost", optional: true
    belongs_to :study_room_session, class_name: "Orm::StudyRoomSession", optional: true
    belongs_to :hidden_by, class_name: "Orm::User", optional: true

    scope :visible, -> { where(hidden_at: nil) }

    def author_name
      return author_invitation.guest_name if author_invitation_id

      [ author.first_name, author.last_name ].join(" ")
    end
  end
end
