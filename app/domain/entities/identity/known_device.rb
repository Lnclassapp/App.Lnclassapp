# 🧠 DOMAINE · Entities::Identity::KnownDevice
# Rôle : un appareil reconnu et ses comptes valides, le plus récemment utilisé d'abord ; ne porte jamais le jeton ni son haché
# ADR  : XXXX appareil reconnu (§4.2, §4.6)
module Entities
  module Identity
    class KnownDevice
      MAX_ACCOUNTS = 3
      RETENTION = 90.days

      attr_reader :id, :accounts

      def initialize(id:, accounts:)
        @id = id
        @accounts = accounts.freeze
      end

      def empty? = accounts.empty?
      def primary = accounts.first
      def others = accounts.drop(1)
    end
  end
end
