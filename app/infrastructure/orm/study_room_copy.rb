# 🔌 INFRA · Orm::StudyRoomCopy
# Rôle : la copie d'un participant, dernière version reçue avant l'échéance (`revision` croît à chaque sauvegarde), figée à la clôture
# ADR  : 0153
module Orm
  class StudyRoomCopy < ApplicationRecord
    belongs_to :study_room_session, class_name: "Orm::StudyRoomSession", inverse_of: :copies
    belongs_to :student, class_name: "Orm::User"
  end
end
