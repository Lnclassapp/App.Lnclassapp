# 🌐 DELIVERY · ShareHelper
# Rôle : liens de partage vers WhatsApp (wa.me) et l'application SMS, avec un message prêt ; liens sortants, aucun script tiers
# ADR  : 0049, 0063, ADR-XXXX-evenements-d-usage-v2 · UDR : 0050
module ShareHelper
  def whatsapp_share_url(text) = "https://wa.me/?text=#{ERB::Util.url_encode(text)}"
  # Bouton qui POSTE vers une route serveur « enregistrer puis rediriger » (303 vers WhatsApp) : le serveur écrit le fait d'usage et
  # compose seul la destination. S'ouvre dans un nouvel onglet ; Turbo ne s'en mêle pas (la réponse est un autre site).
  def ui_outbound_button(label, path, **button)
    form_with(url: path, method: :post, class: "contents", data: { turbo: false }, html: { target: "_blank", rel: "noopener" }) do
      ui_button(label, type: :submit, **button)
    end
  end

  def sms_share_url(text) = "sms:?body=#{ERB::Util.url_encode(text)}"
end
