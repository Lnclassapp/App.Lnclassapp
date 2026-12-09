# 🧠 DOMAINE · Ports::Classroom::StudyRoomResultsRepositoryPort
# Rôle : contrat de lecture et d'écriture des rendus d'une séance terminée (copies, corrigé manuel, juste ou faux par question et notes)
# ADR  : 0153
module Ports
  module Classroom
    module StudyRoomResultsRepositoryPort
      # L'état de la séance vu par `viewer` : fenêtre, participation, organisateur, sujet figé, corrigé publié, élève visé inscrit. nil si la séance n'existe pas.
      def state(session_id:, viewer:, target_student_id: nil)
        raise NotImplementedError, "#{self.class} doit implémenter #state"
      end

      # Comme `state`, sous le verrou de la séance : les écritures se décident au même instant que la clôture.
      def locked(session_id:, viewer:, target_student_id: nil, &)
        raise NotImplementedError, "#{self.class} doit implémenter #locked"
      end

      # Les questions, les copies des participants non retirés, la correction (corrections: true), le corrigé manuel et les notes de tous.
      def load(session_id:, corrections:)
        raise NotImplementedError, "#{self.class} doit implémenter #load"
      end

      def publish_key(session_id:, entries:, viewer:, at:)
        raise NotImplementedError, "#{self.class} doit implémenter #publish_key"
      end

      # mark : la somme des points sur 20 ; question_points : { "q1" => 6.5 } ; tous deux nil quand aucune marque n'est soumise : seule l'appréciation s'écrit, la note déjà donnée reste.
      def store_grade(session_id:, student_id:, mark:, question_points:, comment:, viewer:)
        raise NotImplementedError, "#{self.class} doit implémenter #store_grade"
      end
    end
  end
end
