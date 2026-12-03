# 🧠 DOMAINE · Ports::Identity::KnownDeviceRepositoryPort
# Rôle : contrat des appareils reconnus : comptes retenus par le haché du jeton d'appareil, 3 au plus, 90 jours
# ADR  : XXXX appareil reconnu (§4.2, §4.6)
#
# Cas d'usage qui s'appuient sur ce port (signatures gelées par le Lot 0, écrites aux Lots A et B) :
#   Lot A  UseCases::Identity::RememberDeviceAccount.new(devices:, digest_key:, clock:)
#            #call(token: String | nil, user_id:) → Result(token) ; tire un jeton si nil, appelle #remember avec son haché
#          UseCases::Identity::ForgetDeviceAccount.new(devices:, digest_key:)
#            #call(token:, public_id:) → Result(remaining) ; #forget, l'appareil disparaît avec son dernier compte
#          ChangeOwnPin, ChangeOwnContact, ResetPinWithCode : appellent #revoke_all_for(user_id:) avec SessionRenewal
#          Identity::PurgeKnownDevicesJob : #purge_expired(at:) chaque jour
#   Lot B  UseCases::Identity::ListDeviceAccounts.new(devices:, digest_key:, clock:)
#            #call(token:) → Entities::Identity::KnownDevice | nil
#          UseCases::Identity::AuthenticateOnKnownDevice.new(devices:, authenticate:, digest_key:, clock:)
#            #call(token:, public_id:, pin:, ip:, user_agent:) → Result ; #contact_for puis Authenticate (verrou et débit inchangés) ;
#            un public_id étranger à l'appareil répond comme un code faux
module Ports
  module Identity
    module KnownDeviceRepositoryPort
      # Rattache le compte (ou renouvelle son last_used_at), supprime au-delà de Entities::Identity::KnownDevice::MAX_ACCOUNTS
      # le compte au last_used_at le plus ancien. previous_digest : le haché de l'ancien jeton ; s'il désigne un appareil, sa
      # ligne et ses comptes sont conservés et seul son haché devient token_digest (renouvellement, ADR §4.1) ; sinon (nil ou
      # inconnu) l'appareil est créé avec token_digest.
      # → true
      def remember(token_digest:, user_id:, at:, previous_digest: nil)
        raise NotImplementedError, "#{self.class} doit implémenter #remember"
      end

      # → Entities::Identity::KnownDevice | nil ; comptes inutilisés depuis RETENTION et comptes anonymisés ignorés,
      #   last_used_at décroissant ; nil si l'appareil est inconnu ou n'a plus de compte valide
      def find_by_token_digest(token_digest:, at:)
        raise NotImplementedError, "#{self.class} doit implémenter #find_by_token_digest"
      end

      # Le numéro (10 chiffres) d'un compte valide de CET appareil, pour l'authentification ; jamais pour l'affichage.
      # → String | nil (public_id inconnu, d'un autre appareil, périmé)
      def contact_for(token_digest:, public_id:, at:)
        raise NotImplementedError, "#{self.class} doit implémenter #contact_for"
      end

      # Supprime le compte de cet appareil seulement ; supprime l'appareil s'il n'en reste aucun.
      # → Integer (comptes restants sur l'appareil)
      def forget(token_digest:, public_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #forget"
      end

      # Toutes les lignes du compte, sur tous les appareils (changement de code, de numéro, récupération).
      # → Integer (lignes supprimées)
      def revoke_all_for(user_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #revoke_all_for"
      end

      # Supprime les comptes inutilisés depuis RETENTION, puis les appareils laissés vides.
      # → Integer (comptes supprimés)
      def purge_expired(at:)
        raise NotImplementedError, "#{self.class} doit implémenter #purge_expired"
      end
    end
  end
end
