# 🧠 DOMAINE · Ports::Classroom::TeacherGuidanceReadPort
# Rôle : contrat de lecture de ce que l'accueil enseignant lui dit de faire : « À faire aujourd'hui » et la liste de démarrage ; lecture seule, en direct
# ADR  : 0026 · UDR : accueil-enseignant-a-faire-aujourd-hui (§3.2, §3.3)
module Ports
  module Classroom
    module TeacherGuidanceReadPort
      # Les gestes du jour de l'enseignant dans l'établissement courant, un par classe au plus, le plus urgent d'abord ; today : le jour d'Abidjan.
      # → Array<Entities::Classroom::TeacherToday::Gesture>
      def today(teacher_id:, school_id:, today:)
        raise NotImplementedError, "#{self.class} doit implémenter #today"
      end

      # Les faits des quatre étapes de démarrage de l'enseignant dans l'établissement courant.
      # → Entities::Classroom::TeacherGettingStarted::Facts
      def getting_started(teacher_id:, school_id:, today:)
        raise NotImplementedError, "#{self.class} doit implémenter #getting_started"
      end
    end
  end
end
