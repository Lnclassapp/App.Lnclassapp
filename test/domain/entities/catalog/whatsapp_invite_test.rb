require "test_helper"

# Chantier mp-fiches-invitees, lot 0 (ADR-0152 « destination WhatsApp », CA-08) : une invitation HTTPS vers
# chat.whatsapp.com seulement, remise sous sa forme canonique ; toute autre valeur est refusée.
module Entities
  module Catalog
    class WhatsappInviteTest < ActiveSupport::TestCase
      CODE = "AbCdEfGhIjKlMnOpQr1234".freeze

      test "keeps an HTTPS invitation to chat.whatsapp.com, in its canonical form" do
        assert_equal "https://chat.whatsapp.com/#{CODE}", WhatsappInvite.normalize(" https://chat.whatsapp.com/#{CODE} ")
        assert_equal "https://chat.whatsapp.com/#{CODE}", WhatsappInvite.normalize("https://CHAT.whatsapp.com/#{CODE}?mode=r_c")
      end

      test "refuses any other address" do
        [ "http://chat.whatsapp.com/#{CODE}", "https://chat.whatsapp.com.evil.com/#{CODE}", "https://evil.com/chat.whatsapp.com/#{CODE}",
          "https://wa.me/2250700000000", "https://user@chat.whatsapp.com/#{CODE}", "https://chat.whatsapp.com:8443/#{CODE}",
          "https://chat.whatsapp.com/", "https://chat.whatsapp.com/ab", "https://chat.whatsapp.com/#{CODE}/extra",
          "javascript:alert(1)", "chat.whatsapp.com/#{CODE}", "https://chat.whatsapp.com/[invalid]", "https://chat.whatsapp.com/a b",
          "https:/#{CODE}", "https:#{CODE}", "", nil ].each do |value|
          assert_nil WhatsappInvite.normalize(value), value.inspect
        end
      end
    end
  end
end
