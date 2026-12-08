# 🧠 DOMAINE · Entities::Classroom::StudyRoomResults
# Rôle : ce qu'un lecteur voit d'une séance terminée : questions, corrigé (automatique, manuel ou à venir), copies qu'il a le droit de lire, droits d'écriture
# ADR  : 0153
module Entities
  module Classroom
    StudyRoomResults = Data.define(:questions, :key, :copies, :can_read_copies, :can_grade, :can_publish)
  end
end
