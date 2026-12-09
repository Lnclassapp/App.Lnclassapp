# 🧠 DOMAINE · Entities::Classroom::StudyRoomCopyView
# Rôle : une copie telle que le lecteur a le droit de la voir ; verdicts, points par question et appréciation seulement pour l'élève lui-même et les correcteurs ; mark : la note sur 20, que le classement montre à tous
# ADR  : 0153
module Entities
  module Classroom
    StudyRoomCopyView = Data.define(:student_public_id, :name, :own, :answers, :verdicts, :points, :mark, :comment)
  end
end
