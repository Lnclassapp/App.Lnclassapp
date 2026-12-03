# 🔌 INFRA · Repositories::Identity::KnownDeviceRepository
# Rôle : appareils reconnus, adressés par le haché de leur jeton ; 3 comptes au plus, éviction du moins récent, 90 jours
# ADR  : XXXX appareil reconnu (§4.2, §4.6)
module Repositories
  module Identity
    class KnownDeviceRepository
      include Ports::Identity::KnownDeviceRepositoryPort

      def remember(token_digest:, user_id:, at:, previous_digest: nil)
        Orm::Identity::KnownDevice.transaction do
          device = renew_or_create(token_digest, previous_digest, at)
          account = device.accounts.find_or_initialize_by(user_id:)
          account.last_used_at = at
          account.created_at ||= at
          account.save!
          evict_beyond_limit(device)
        end
        true
      end

      def find_by_token_digest(token_digest:, at:)
        device = Orm::Identity::KnownDevice.find_by(token_digest:)
        return if device.nil?

        rows = valid_accounts(device, at).order(last_used_at: :desc, id: :desc)
                                         .pluck("known_device_accounts.public_id", :user_id, "users.first_name", "users.contact", :last_used_at)
        return if rows.empty?

        accounts = rows.map do |public_id, user_id, first_name, contact, last_used_at|
          Entities::Identity::KnownDeviceAccount.new(public_id:, user_id:, first_name:, last_used_at:,
                                                     masked_contact: Entities::Identity::MaskedContact.of(contact))
        end
        Entities::Identity::KnownDevice.new(id: device.id, accounts:)
      end

      def contact_for(token_digest:, public_id:, at:)
        device = Orm::Identity::KnownDevice.find_by(token_digest:)
        return if device.nil?

        valid_accounts(device, at).where(public_id:).pick("users.contact")
      end

      def forget(token_digest:, public_id:)
        device = Orm::Identity::KnownDevice.find_by(token_digest:)
        return 0 if device.nil?

        device.accounts.where(public_id:).delete_all
        remaining = device.accounts.count
        device.destroy! if remaining.zero?
        remaining
      end

      def revoke_all_for(user_id:)
        Orm::Identity::KnownDeviceAccount.where(user_id:).delete_all.tap { delete_empty_devices }
      end

      def purge_expired(at:)
        Orm::Identity::KnownDeviceAccount.where(last_used_at: ...(at - Entities::Identity::KnownDevice::RETENTION)).delete_all
                                         .tap { delete_empty_devices }
      end

      private

      def renew_or_create(token_digest, previous_digest, at)
        device = Orm::Identity::KnownDevice.lock.find_by(token_digest: previous_digest) if previous_digest
        return Orm::Identity::KnownDevice.create_or_find_by!(token_digest:) { it.created_at = at } if device.nil?

        device.update!(token_digest:)
        device
      end

      def valid_accounts(device, at)
        device.accounts.joins(:user)
              .where(last_used_at: (at - Entities::Identity::KnownDevice::RETENTION)..)
              .where(users: { anonymized_at: nil }).where.not(users: { contact: nil })
      end

      def evict_beyond_limit(device)
        keep = device.accounts.order(last_used_at: :desc, id: :desc).limit(Entities::Identity::KnownDevice::MAX_ACCOUNTS).pluck(:id)
        device.accounts.where.not(id: keep).delete_all
      end

      def delete_empty_devices
        Orm::Identity::KnownDevice.where.not(id: Orm::Identity::KnownDeviceAccount.select(:known_device_id)).delete_all
      end
    end
  end
end
