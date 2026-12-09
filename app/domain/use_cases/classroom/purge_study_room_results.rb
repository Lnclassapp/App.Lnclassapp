# 🧠 DOMAINE · Purge des rendus des séances d'années scolaires révolues
# Rôle : supprime copies, sujets figés, corrigés et notes des séances terminées avant le 1er septembre de l'année scolaire en cours ; sans acteur ni policy (job) : exemption de test/architecture/use_case_policies_test.rb
# ADR  : 0153 · décision du porteur du 2026-12-08 : conservation jusqu'à la fin de l'année scolaire
module UseCases
  module Classroom
    class PurgeStudyRoomResults
      # results : StudyRoomPurgeRepositoryPort ; clock : répond à `call` et rend l'heure courante.
      def initialize(results:, clock:)
        @results = results
        @clock = clock
      end

      # → success({ copies:, subjects:, answer_keys:, grades: })
      def call
        Shared::Result.success(@results.purge_before(cutoff: Entities::Classroom::StudyRoomRetention.cutoff(@clock.call)))
      end
    end
  end
end
