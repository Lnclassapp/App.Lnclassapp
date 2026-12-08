# 🧠 DOMAINE · Entities::Classroom::StudyRoomViewer
# Rôle : qui lit les rendus d'une séance : un compte (élève ou professeur affecté) ou une invitation de professeur invité ; `grader` désigne un correcteur
# ADR  : 0153
module Entities
  module Classroom
    StudyRoomViewer = Data.define(:user_id, :invitation_id, :student, :grader)
  end
end
