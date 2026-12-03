# 🔌 INFRA · Queries::Catalog::RevisionCampaignsQuery
# Rôle : liste des campagnes de fiche invitée de l'équipe (adresse, notion, état), et les notions publiées qu'on peut choisir
# ADR  : 0152 · UDR : 0191 (configuration de la campagne côté équipe)
module Queries
  module Catalog
    class RevisionCampaignsQuery
      Row = Data.define(:public_id, :short_path, :status, :notion_name, :course_name, :level_name)
      NotionGroup = Data.define(:label, :options)

      # Les plus récentes d'abord ; une campagne dont la notion a été supprimée garde sa ligne, sans notion.
      def call
        Orm::RevisionCampaign.left_joins(essential: { course: :level }).order(id: :desc)
                             .pluck("revision_campaigns.public_id", :short_path, "revision_campaigns.status", "essentials.name",
                                    "courses.name", "levels.name")
                             .map { Row.new(*it) }
      end

      # Notions publiées d'une leçon publiée, groupées par leçon (« Niveau · Leçon »), dans l'ordre du programme. → [NotionGroup]
      def notion_options
        Orm::Essential.joins(course: :level).where(status: "published", courses: { status: "published" })
                      .order("levels.position", "courses.name", "essentials.position")
                      .pluck("levels.name", "courses.name", "essentials.name", "essentials.slug")
                      .group_by { |level, course, _, _| "#{level} · #{course}" }
                      .map { |label, rows| NotionGroup.new(label:, options: rows.map { |*, name, slug| [ name, slug ] }) }
      end
    end
  end
end
