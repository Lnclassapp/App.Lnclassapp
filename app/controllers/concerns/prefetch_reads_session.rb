# 🌐 DELIVERY · PrefetchReadsSession — un préchargement (Turbo au survol, règles de spéculation) lit la session, ne la réécrit jamais
# Rôle : sa réponse ne porte pas le cookie de session ; sinon, arrivée pendant une redirection, elle remplace le cookie qui porte le flash
# ADR  : — · chantier toast-bienvenue-classe-intermittent · UDR : 0006
module PrefetchReadsSession
  extend ActiveSupport::Concern

  # Turbo envoie X-Sec-Purpose (Sec-* est réservé au navigateur) ; Chrome, Sec-Purpose ; d'anciens navigateurs, Purpose.
  PURPOSE_HEADERS = %w[X-Sec-Purpose Sec-Purpose Purpose].freeze

  included do
    # En premier : un filtre qui redirige (connexion exigée, accueil selon le rôle) arrête la chaîne avant les suivants.
    prepend_before_action :keep_session_cookie, if: :prefetch_request?
  end

  private

  # GET seulement : un préchargement n'est jamais un envoi, et l'en-tête ne doit pas pouvoir taire un reset_session.
  def prefetch_request? = request.get? && PURPOSE_HEADERS.any? { request.headers[it].to_s.include?("prefetch") }

  # Le flash lu par la page préchargée (et toute écriture de session) reste sans effet : la session du navigateur est
  # celle de la dernière vraie requête.
  def keep_session_cookie
    request.session_options[:skip] = true
  end
end
