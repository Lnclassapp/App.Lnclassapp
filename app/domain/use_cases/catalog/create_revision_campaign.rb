# 🧠 DOMAINE · UseCases::Catalog::CreateRevisionCampaign
# Rôle : l'équipe prépare une campagne : notion publiée, adresse courte (saisie, ou la prochaine rN) et groupe WhatsApp ; en préparation
# ADR  : 0152 · UDR : 0191
module UseCases
  module Catalog
    class CreateRevisionCampaign
      def initialize(campaigns:, policy:, clock:)
        @campaigns = campaigns
        @policy = policy
        @clock = clock
      end

      # dto : Dtos::Catalog::RevisionCampaignInput → Result(RevisionCampaign) | :forbidden | :invalid | :conflict
      def call(actor:, dto:)
        allowed = @policy.call(actor:)
        return allowed if allowed.failure?

        dto.validate
        errors = dto.errors.details.transform_values { |details| details.map { it[:error] } }
        essential_id = @campaigns.publishable_notion_id(slug: dto.notion.to_s)
        errors[:notion] = [ :unavailable ] if essential_id.nil?
        return Shared::Result.failure(:invalid, errors:) if errors.any?

        short_path = dto.short_path.presence || Entities::Catalog::RevisionShortPath.next_auto(@campaigns.auto_short_paths)
        @campaigns.create(essential_id:, short_path:, invite: dto.invite, author_id: actor.user_id, at: @clock.now)
      end
    end
  end
end
