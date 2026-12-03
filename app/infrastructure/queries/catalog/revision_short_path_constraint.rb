# 🔌 INFRA · Queries::Catalog::RevisionShortPathConstraint
# Rôle : contrainte de la dernière route (lnclass.com/<adresse>) : elle ne répond que pour une campagne publiée ; une campagne en
#        préparation ou fermée donne la même page introuvable qu'un chemin inconnu
# ADR  : 0152 (adresse de publication : une route de l'application gagne toujours, un chemin inconnu reste introuvable)
module Queries
  module Catalog
    class RevisionShortPathConstraint
      def matches?(request)
        path = Entities::Catalog::RevisionShortPath.normalize(request.path_parameters[:short_path])
        path.match?(Entities::Catalog::RevisionShortPath::FORMAT) && Orm::RevisionCampaign.exists?(short_path: path, status: "active")
      end
    end
  end
end
