# 🧠 DOMAINE · Entities::Classroom::StudyRoomRetention
# Rôle : la conservation des copies et des sujets figés court jusqu'à la fin de l'année scolaire (septembre → août) de la séance
# ADR  : 0153 · décision du porteur du 2026-12-08
module Entities
  module Classroom
    module StudyRoomRetention
      # Le 1er septembre de l'année scolaire en cours : ce qui s'est terminé avant n'est plus conservé.
      def self.cutoff(now)
        now.change(year: now.month >= SchoolYear::START_MONTH ? now.year : now.year - 1, month: SchoolYear::START_MONTH, day: 1, hour: 0)
      end

      def self.expired?(ends_at, now) = ends_at < cutoff(now)
    end
  end
end
