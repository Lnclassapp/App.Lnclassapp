# 🧠 DOMAINE · Ports::Classroom::StudyRoomPurgeRepositoryPort
# Rôle : contrat de suppression des copies, sujets figés, corrigés et notes des séances terminées avant une date
# ADR  : 0153
module Ports
  module Classroom
    module StudyRoomPurgeRepositoryPort
      # → { copies:, subjects:, answer_keys:, grades: } : le nombre de lignes supprimées. Les séances elles-mêmes restent.
      def purge_before(cutoff:)
        raise NotImplementedError, "#{self.class} doit implémenter #purge_before"
      end
    end
  end
end
