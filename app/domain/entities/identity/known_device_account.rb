# 🧠 DOMAINE · Entities::Identity::KnownDeviceAccount
# Rôle : un compte retenu sur un appareil : prénom et numéro masqué seulement, sous un public_id opaque ; ni numéro entier, ni rôle
# ADR  : XXXX appareil reconnu (§4.2, §4.4)
module Entities
  module Identity
    KnownDeviceAccount = Data.define(:public_id, :user_id, :first_name, :masked_contact, :last_used_at) do
      def initial = first_name.to_s.strip[0].to_s.upcase
    end
  end
end
