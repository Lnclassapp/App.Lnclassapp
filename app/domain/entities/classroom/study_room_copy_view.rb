# 🧠 DOMAINE · Entities::Classroom::StudyRoomCopyView
# Rôle : une copie telle que le lecteur a le droit de la voir ; verdicts et points seulement pour l'élève lui-même et les correcteurs ; mark et comment : la note, jamais celle d'un autre élève
# ADR  : 0153
module Entities
  module Classroom
    StudyRoomCopyView = Data.define(:student_public_id, :name, :own, :answers, :verdicts, :score, :mark, :comment)
  end
end
