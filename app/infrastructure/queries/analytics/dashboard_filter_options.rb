# 🔌 INFRA · Queries::Analytics::DashboardFilterOptions
# Rôle : choix des filtres Établissement et Classe de l'écran AARRR de l'équipe, et leur résolution public_id → id (lecture seule)
# ADR  : XXXX (journal d'événements) · UDR : XXXX (tableau de bord AARRR)
module Queries
  module Analytics
    class DashboardFilterOptions
      Option = Data.define(:id, :public_id, :name)

      def schools
        Orm::School.where(status: "active").order(:name).pluck(:id, :public_id, :name).map { Option.new(*it) }
      end

      def school(public_id)
        Orm::School.where(status: "active", public_id:).pick(:id, :public_id, :name)&.then { Option.new(*it) }
      end

      # Les classes en cours d'un établissement.
      def classrooms(school_id:)
        Orm::Classroom.where(school_id:, status: "active").order(:name).pluck(:id, :public_id, :name).map { Option.new(*it) }
      end
    end
  end
end
