# 🔌 INFRA · Repositories::Catalog::RevisionCampaignRepository
# Rôle : campagnes de fiche invitée et leurs groupes WhatsApp ; l'unicité de l'adresse courte est tenue par la base
# ADR  : 0152
module Repositories
  module Catalog
    class RevisionCampaignRepository
      include Ports::Catalog::RevisionCampaignRepositoryPort

      def find(public_id:) = map(Orm::RevisionCampaign.find_by(public_id: public_id.to_s))
      def find_by_short_path(short_path:) = map(Orm::RevisionCampaign.find_by(short_path:))

      def auto_short_paths = Orm::RevisionCampaign.where("short_path ~ '^r[0-9]+$'").pluck(:short_path)

      def publishable_notion_id(slug:)
        Orm::Essential.joins(:course).where(slug:, status: "published", courses: { status: "published" }).pick(:id)
      end

      def create(essential_id:, short_path:, invite:, author_id:, at:)
        taken_guard do
          campaign = Orm::RevisionCampaign.create!(essential_id:, short_path:, status: "draft", author_id:, created_at: at, updated_at: at)
          campaign.destinations.create!(url: invite, author_id:, created_at: at)
          campaign
        end
      end

      def update_short_path(id:, short_path:)
        taken_guard do
          campaign = Orm::RevisionCampaign.lock.find(id)
          if campaign.published_at
            next ::Shared::Result.failure(:conflict, errors: { short_path: [ :published ] })
          end

          campaign.update!(short_path:)
          campaign
        end
      end

      def change_status(id:, status:, published_at: nil)
        campaign = Orm::RevisionCampaign.transaction do
          record = Orm::RevisionCampaign.lock.find(id)
          record.update!(status:, published_at: record.published_at || published_at)
          record
        end
        map(campaign)
      end

      def add_destination(id:, invite:, author_id:, at:)
        Orm::RevisionCampaignDestination.create!(revision_campaign_id: id, url: invite, author_id:, created_at: at)
        map(Orm::RevisionCampaign.find(id))
      end

      private

      # Savepoint : une adresse déjà prise (index unique) devient un conflit sur le champ, sans casser la transaction de l'appelant.
      def taken_guard(&)
        result = Orm::RevisionCampaign.transaction(requires_new: true, &)
        return result if result.is_a?(::Shared::Result)

        ::Shared::Result.success(map(result))
      rescue ActiveRecord::RecordNotUnique => error
        raise unless error.message.include?("index_revision_campaigns_on_short_path")

        ::Shared::Result.failure(:conflict, errors: { short_path: [ :taken ] })
      end

      def map(record)
        return if record.nil?

        essential = record.essential
        course = essential&.course
        destination = Orm::RevisionCampaignDestination.where(revision_campaign_id: record.id).order(:id).last
        Entities::Catalog::RevisionCampaign.new(
          id: record.id, public_id: record.public_id, short_path: record.short_path, status: record.status,
          published_at: record.published_at, essential_id: record.essential_id, notion_name: essential&.name,
          course_name: course&.name, level_name: course&.level&.name, course_slug: course&.slug, notion_slug: essential&.slug,
          available: essential&.status == "published" && course.status == "published",
          destination_id: destination&.public_id, destination_url: destination&.url
        )
      end
    end
  end
end
