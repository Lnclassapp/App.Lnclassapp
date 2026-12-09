# 🧠 DOMAINE · Entities::Classroom::StudyRoomAnswerKey
# Rôle : le corrigé d'une séance ; kind : :automatic, :manual ou :pending ; entries : { clé de question => { "text", "explanation" } }
# ADR  : 0153
module Entities
  module Classroom
    StudyRoomAnswerKey = Data.define(:kind, :entries)
  end
end
