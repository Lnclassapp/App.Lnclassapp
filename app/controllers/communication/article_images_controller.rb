# 🌐 DELIVERY · Communication::ArticleImagesController
# Rôle : sert une image d'article, seul chemin d'une image du blog : cache public immuable si l'article est publié, sinon privé
# ADR  : 0047, 0049, 0074, attribution-premier-contact · UDR : 0066, 0067
module Communication
  class ArticleImagesController < ApplicationController
    allow_unauthenticated_access
    # Une image n'écrit jamais le cookie de session (nonce CSP compris) : une réponse publique et immuable ne doit pas
    # en porter, sans quoi un relais pourrait servir le même cookie à tous ses lecteurs.
    before_action { request.session_options[:skip] = true }
    # Pour la même raison, une image n'est pas une page d'arrivée : ni cookie d'origine lnc_origin, ni visit_landed.
    skip_before_action :establish_origin

    # L'adresse est versionnée par construction : une ligne ne change jamais de fichier (ADR-0074 §4.4). Directives de
    # l'ADR, dans l'ordre où Rails les écrit.
    PUBLIC_CACHE = "max-age=31536000, public, immutable"
    # Brouillon, archivé ou image pas encore rattachée, lus par qui gère le blog : ni navigateur ni relais ne gardent l'octet.
    PRIVATE_CACHE = "private, no-store"

    def show
      render_result read.call(actor: current_actor, public_id: params[:public_id]), success: ->(image) { serve(image) }
    end

    private

    # Image publiée : ETag = public_id (une adresse ne change jamais de fichier) ; un navigateur qui l'a déjà reçoit 304
    # sans que le bucket soit lu. Une image privée n'est gardée nulle part : elle est toujours relue.
    def serve(image)
      response.headers["Cache-Control"] = image.public ? PUBLIC_CACHE : PRIVATE_CACHE
      return if image.public && !stale?(etag: params[:public_id])

      data = image.data.call
      return missing_file if data.nil?

      send_data data, type: image.content_type, disposition: :inline, filename: "image"
    end

    # La ligne existe mais pas son fichier (donnée incohérente) : 404 plutôt qu'une image vide, et une trace pour l'exploitant.
    def missing_file
      Rails.logger.error("[Communication::ArticleImagesController] fichier absent public_id=#{params[:public_id]}")
      # Un 404 n'est jamais gardé (ni cache public, ni ETag) : une fois le fichier restauré, l'adresse doit servir l'image.
      response.headers["Cache-Control"] = PRIVATE_CACHE
      response.headers.delete("ETag")
      head :not_found
    end

    def read
      UseCases::Communication::ReadArticleImage.new(images: Repositories::Communication::ArticleImageStore.new,
                                                    policy: Policies::Communication::ReadArticlePolicy.new)
    end
  end
end
