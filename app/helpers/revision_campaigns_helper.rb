# 🌐 UI · RevisionCampaignsHelper — l'adresse courte d'une campagne de fiche invitée, lue et copiée
# Rôle : « lnclass.com/r1 » à l'écran (hôte de la requête), l'URL complète pour « Copier le lien de la fiche » ; ton du badge d'état
# ADR  : 0152 · UDR : 0191
module RevisionCampaignsHelper
  STATUS_TONES = { "draft" => :neutral, "active" => :success, "closed" => :warning }.freeze

  def revision_short_address(short_path) = "#{request.host}/#{short_path}"
  def revision_short_url(short_path) = "#{request.base_url}/#{short_path}"
end
