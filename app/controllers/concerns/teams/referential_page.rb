# 🌐 DELIVERY · Teams::ReferentialPage — les lectures de la page « Référentiel » de l'équipe
# Rôle : partagées par la page et par l'ajout de vacances, qui la ré-affiche en 422 avec ses erreurs
# ADR  : 0034, XXXX (événements d'usage v2) §4.3.5
module Teams
  module ReferentialPage
    extend ActiveSupport::Concern

    private

    # La lecture de l'ancienne section de l'accueil, sans cache : un compteur suit la dernière création. La tuile des
    # illustrations d'annonce reçoit son compte de la bibliothèque (UDR-0075 §3.6) ; les vacances, de la plus récente à la plus ancienne.
    def load_referential
      @home = Queries::Catalog::TeamHomeQuery.new.call
      @illustrations_count = Queries::Communication::IllustrationLibraryQuery.new.count
      @holidays = Repositories::School::SchoolHolidayRepository.new.all
    end
  end
end
