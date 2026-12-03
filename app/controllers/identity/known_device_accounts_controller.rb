# 🌐 DELIVERY · Identity::KnownDeviceAccountsController
# Rôle : « Oublier cet appareil » : retire de CET appareil le compte affiché seul ; le cookie part avec le dernier compte ; 303 vers la page d'entrée
# ADR  : XXXX appareil reconnu (§4.6) · UDR : XXXX écran appareil reconnu (§3.2)
module Identity
  class KnownDeviceAccountsController < ApplicationController
    allow_unauthenticated_access only: :destroy

    # Un public_id qui n'est pas de cet appareil ne retire rien (le repository ne cherche que parmi ses comptes) ; la réponse est la même.
    def destroy
      remaining = forget.call(token: known_device_token, public_id: params[:public_id].to_s).value
      clear_known_device_token if remaining.zero?
      redirect_to main_app.new_session_path, notice: t(".forgotten"), status: :see_other
    end

    private

    def forget
      UseCases::Identity::ForgetDeviceAccount.new(devices: Repositories::Identity::KnownDeviceRepository.new, digest_key: secret_digest_key)
    end
  end
end
