# 🔌 INFRA · Orm::StudyRoomAnswerKey
# Rôle : le corrigé manuel d'une séance, publié une fois (`entries` : texte par clé de question) par un compte ou une invitation de professeur invité
# ADR  : 0153
module Orm
  class StudyRoomAnswerKey < ApplicationRecord
    belongs_to :study_room_session, class_name: "Orm::StudyRoomSession", inverse_of: :answer_key
    belongs_to :published_by, class_name: "Orm::User", optional: true
    belongs_to :published_by_invitation, class_name: "Orm::PrivateStudyRoomInvitation", optional: true
  end
end
