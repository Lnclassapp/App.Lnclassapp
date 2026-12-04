require "test_helper"

# Chantier mp-fiches-invitees (ADR-0152) : l'invitation WhatsApp manquante et l'invitation invalide sont deux erreurs distinctes.
module Dtos
  module Catalog
    class RevisionCampaignInputTest < ActiveSupport::TestCase
      test "a missing invite is blank, a foreign address is invalid, a group invite is accepted" do
        errors = [ nil, "https://wa.me/2250700000000" ].map do |url|
          RevisionCampaignInput.new(notion: "x", whatsapp_url: url).tap(&:validate).errors.details[:whatsapp_url].map { it[:error] }
        end

        assert_equal [ [ :blank ], [ :invalid ] ], errors
        assert RevisionCampaignInput.new(notion: "x", whatsapp_url: Factories::Catalog::WHATSAPP_INVITE).valid?
      end
    end
  end
end
