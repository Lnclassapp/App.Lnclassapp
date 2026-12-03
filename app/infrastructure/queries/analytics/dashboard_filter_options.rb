# 🔌 INFRA · Queries::Analytics::DashboardFilterOptions
# Rôle : choix des filtres Établissement et Classe de l'écran AARRR de l'équipe (lecture seule)
# ADR  : XXXX (journal d'événements) · UDR : XXXX (tableau de bord AARRR)
module Queries
  module Analytics
    class DashboardFilterOptions
      Option = Data.define(:id, :public_id, :name)

      def schools
        Orm::School.where(status: "active").order(:name).pluck(:id, :public_id, :name).map { Option.new(*it) }
      end

      # Les classes en cours d'un établissement.
      def classrooms(school_id:)
        Orm::Classroom.where(school_id:, status: "active").order(:name).pluck(:id, :public_id, :name).map { Option.new(*it) }
      end
    end
  end
end
