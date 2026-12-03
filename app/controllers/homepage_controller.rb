# 🌐 DELIVERY · HomepageController
# Rôle : sert la page d'accueil publique et ses matières publiées ; une personne connectée est envoyée vers son accueil (l'ouverture de l'app est datée par RecordsAppOpen)
# ADR  : 0001, 0050, 0082, 0084, 0086, 0099, XXXX journal d'événements (app_opened) · UDR : 0059, 0113 (§3.9)
class HomepageController < ApplicationController
  allow_unauthenticated_access

  def index
    return redirect_signed_in if authenticated?

    # UDR-0113 §3.9 : la bande « Matières » mène aux pages matière, pour un visiteur seulement.
    @public_materials = Queries::Catalog::HomepageMaterialsQuery.new.call
  end

  private

  # L'ouverture de l'app (« /?source=app ») est datée par RecordsAppOpen, avant ce renvoi.
  def redirect_signed_in = redirect_to_home
end
