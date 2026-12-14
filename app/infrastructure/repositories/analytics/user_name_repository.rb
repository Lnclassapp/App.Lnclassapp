# 🔌 INFRA · Repositories::Analytics::UserNameRepository
# Rôle : les prénoms de quelques comptes (le lecteur et le dernier modificateur du suivi) pour la fiche d'une personne
# ADR  : XXXX (temps passé et suivi des entretiens) · lecture seule
module Repositories
  module Analytics
    class UserNameRepository
      # → { id => prénom } ; les identifiants nil ou inconnus sont absents
      def first_names(ids)
        ids = ids.compact.uniq
        return {} if ids.empty?

        Orm::User.where(id: ids).pluck(:id, :first_name).to_h
      end
    end
  end
end
