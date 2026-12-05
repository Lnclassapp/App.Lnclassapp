# 🌐 UI · Classroom::TeacherHomeHelper — petits formats de l'accueil enseignant
# Rôle : le sigle de la pastille d'une classe (« TD », « 2C », « 3e ») ; le nom entier reste dans la ligne
# UDR  : ux-compte-enseignant (accueil enseignant, Lot A)
module Classroom
  module TeacherHomeHelper
    # « Tle D 1 » → « TD », « 2nde C » → « 2C », « 3ème 1 » → « 3e » : l'initiale du niveau et la lettre de la série, sinon le nom court du niveau.
    def classroom_sigle(name, level_name)
      words = name.to_s.scan(/[[:alnum:]]+/)
      return "#{words[0][0]}#{words[1]}" if words.size > 1 && words[1].match?(/\A[[:alpha:]]\z/)

      Entities::Classroom::LevelShortName.for(level: level_name.to_s).first(3).presence || name.to_s.first(2)
    end
  end
end
