# 🧠 DOMAINE · Entities::Classroom::StudyRoomResults
# Rôle : ce qu'un lecteur voit d'une séance terminée : questions et barème, corrigé (automatique, manuel ou à venir), copies lisibles, classement des notes sur 20, droits d'écriture
# ADR  : 0153
module Entities
  module Classroom
    StudyRoomResults = Data.define(:questions, :scale, :key, :copies, :ranking, :can_read_copies, :can_rank, :can_grade, :can_publish)
  end
end
