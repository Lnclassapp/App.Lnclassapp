# 🔌 INFRA · Orm::StudyRoomSubject
# Rôle : le sujet figé d'une séance au démarrage ; `questions` seul se rend, `corrections` ne quitte jamais cette couche avant la clôture
# ADR  : 0153
module Orm
  class StudyRoomSubject < ApplicationRecord
    belongs_to :study_room_session, class_name: "Orm::StudyRoomSession", inverse_of: :subject
  end
end
