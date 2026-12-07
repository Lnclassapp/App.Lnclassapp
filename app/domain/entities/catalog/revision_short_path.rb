# 🧠 DOMAINE · Entities::Catalog::RevisionShortPath
# Rôle : adresse courte d'une campagne de fiche (lnclass.com/r1) : un segment en minuscules, lettres ASCII, chiffres et tirets
# ADR  : 0152 (adresse de publication)
module Entities
  module Catalog
    module RevisionShortPath
      MAX = 40
      FORMAT = /\A[a-z0-9](?:[a-z0-9]|-(?!-))*(?<!-)\z/
      AUTO = /\Ar(\d+)\z/
      # Premiers segments des routes de l'application (test de garde test/routing/revision_campaign_routes_test.rb), dossiers de
      # public/, puis des chemins gardés pour Lnclass. Avant d'ajouter une route à un nouveau premier segment, vérifier par une
      # requête qu'aucune adresse courte ne l'utilise déjà, puis l'ajouter ici.
      RESERVED = %w[
        abonnement account accounts aide analytics announcements assignments blog c cable classroom-codes classrooms
        conditions-utilisation conditions-vente confidentialite courses design drenas ecole exercise_sessions exercises i identity
        images invitations join known_device_accounts login manifest matieres mission niveaux offline_copies profile
        push_preference push_subscriptions r rails recede_historical_location refresh_historical_location
        resume_historical_location salle-de-revision school-admin school-staff-signup schools service-worker session sessions student
        student-signup students teacher teacher-signup teachers teams up
        android assets
        admin api app apps aide-en-ligne contact fiches lnclass static www
      ].to_set.freeze

      # Exigence du segment de la route à la racine : jamais un chemin réservé, quelle que soit la casse (lue aussi par recognize).
      ROUTE = /(?!(?:#{RESERVED.sort_by { -it.length }.map { Regexp.escape(it) }.join("|")})(?![A-Za-z0-9-]))[A-Za-z0-9-]{1,#{MAX}}/i

      # → l'adresse saisie, sans espaces ni barre de tête, en minuscules (« / Revision-Fractions » → « revision-fractions »)
      def self.normalize(raw) = raw.to_s.strip.delete_prefix("/").downcase

      # path normalisé → nil (valable) | :blank | :invalid | :reserved
      def self.error(path)
        return :blank if path.empty?
        return :invalid if path.length > MAX || !path.match?(FORMAT)

        :reserved if RESERVED.include?(path)
      end

      # La suite r1, r2… après le plus grand rN déjà pris.
      def self.next_auto(taken)
        "r#{taken.filter_map { it[AUTO, 1]&.to_i }.max.to_i + 1}"
      end
    end
  end
end
