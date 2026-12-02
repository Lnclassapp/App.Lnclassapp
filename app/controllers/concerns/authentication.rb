# 🌐 DELIVERY · Authentication — session serveur, cookie signé, garde du second facteur et des rôles
# Rôle : résout la session à chaque requête ; un compte team non vérifié n'a pas d'acteur et ne voit que le second facteur
# ADR  : 0028, 0031, 0050, 0065, XXXX appareil reconnu (§4.3)
module Authentication
  extend ActiveSupport::Concern
  include KnownDeviceCookie

  COOKIE = :session_token
  # ADR-0049 : une nouvelle session tire un nouveau nonce CSP ; la page d'arrivée recharge donc le document entier.
  RELOAD_FLASH = :reload_document
  # Après une déconnexion, la page d'arrivée chargée en entier (pas la 303, ni la visite Turbo qu'elle recharge) demande au
  # navigateur de vider son cache HTTP : posé sur la 303, Chrome retenait la redirection (ADR-0133 §4.2, retouche du 2026-11-27).
  CLEAR_CACHE_FLASH = :clear_site_cache
  # Symbole de HomeDestination → route de l'accueil (UDR-0006, routes gelées du Lot 0a).
  HOME_ROUTES = {
    student_home: :student_home_path, teacher_home: :teacher_home_path, teacher_classrooms: :teacher_classrooms_path,
    team_home: :team_home_path, school_admin_classrooms: :school_admin_classrooms_path, pending_account: :pending_account_path
  }.freeze

  included do
    before_action :require_authentication
    before_action :require_verified_second_factor
    helper_method :current_actor, :authenticated?
    after_action :clear_site_cache_after_sign_out
  end

  class_methods do
    def allow_unauthenticated_access(**options)
      skip_before_action :require_authentication, :require_verified_second_factor, **options
    end

    # Écrans du second facteur et déconnexion : une session suffit, l'acteur n'est pas exigé.
    def allow_unverified_second_factor(**options)
      skip_before_action :require_verified_second_factor, **options
    end

    # Un rôle hors liste reçoit 403 (ADR-0028) : l'autorisation fine reste l'affaire des policies.
    def allow_roles(*roles, **options)
      before_action(**options) { render_forbidden unless roles.include?(current_actor.role) }
    end
  end

  private

  def current_session = resolution.session
  def current_actor = resolution.actor
  def authenticated? = !current_session.nil?

  # Session absente, falsifiée ou expirée : une résolution anonyme, sans session ni acteur.
  def resolution
    @resolution ||= resolve_session.call(token: cookies.signed[COOKIE]).then do |result|
      result.success? ? result.value : UseCases::Identity::ResolveSession::Resolved.new(actor: nil, session: nil)
    end
  end

  def require_authentication
    redirect_to main_app.new_session_path unless authenticated?
  end

  def require_verified_second_factor
    redirect_to second_factor_path if current_actor.nil?
  end

  def second_factor_path
    return main_app.new_identity_second_factor_path if current_session.second_factor_confirmed

    main_app.new_identity_second_factor_enrollment_path
  end

  # Nouvel identifiant de session Rails et nouveau cookie à chaque connexion (ADR-0050).
  # remember: false pour un renouvellement après changement de code ou de numéro : les lignes de l'appareil viennent d'être révoquées.
  def start_session(token, remember: true)
    reset_session
    flash[RELOAD_FLASH] = true
    cookies.signed.permanent[COOKIE] = { value: token, httponly: true, same_site: :lax, secure: !Rails.env.local? }
    @resolution = nil
    remember_device_account if remember
  end

  # Session complète seulement (ADR appareil reconnu §4.3) : un compte team sans second facteur vérifié n'a pas d'acteur, il est
  # retenu par SecondFactorsController une fois le code validé.
  def remember_device_account
    @resolution = nil
    return unless authenticated? && current_actor

    result = remember_device.call(token: known_device_token, user_id: current_session.user_id)
    remember_known_device_token(result.value)
  end

  def terminate_session
    sign_out.call(token: cookies.signed[COOKIE])
    cookies.delete(COOKIE)
    reset_session
    flash[RELOAD_FLASH] = true
    flash[CLEAR_CACHE_FLASH] = true
  end

  # Le document entier qui suit la déconnexion (rechargé par Turbo, ou atteint sans JavaScript) : Clear-Site-Data "cache".
  # Jamais "storage" : il désinscrirait le programme d'arrière-plan et effacerait les files d'autres comptes.
  def clear_site_cache_after_sign_out
    return unless flash[CLEAR_CACHE_FLASH] && request.get? && request.headers["X-Turbo-Request-Id"].blank? && response.successful?

    response.set_header("Clear-Site-Data", '"cache"')
    flash.discard(CLEAR_CACHE_FLASH)
  end

  def redirect_to_home(**options)
    return redirect_to(second_factor_path, **options) if current_actor.nil?

    destination = Queries::Identity::HomeDestinationQuery.new.call(actor: current_actor)
    redirect_to main_app.public_send(HOME_ROUTES.fetch(destination)), **options
  end

  def remember_device
    UseCases::Identity::RememberDeviceAccount.new(devices: Repositories::Identity::KnownDeviceRepository.new,
                                                  digest_key: secret_digest_key, clock: Time.zone)
  end

  def resolve_session
    UseCases::Identity::ResolveSession.new(
      sessions: Repositories::Identity::SessionRepository.new, users: Repositories::Identity::UserRepository.new,
      policy: Policies::Identity::SessionPolicy.new, digest_key: secret_digest_key, clock: Time.zone
    )
  end

  def sign_out
    UseCases::Identity::SignOut.new(sessions: Repositories::Identity::SessionRepository.new,
                                    push_subscriptions: Repositories::Communication::PushSubscriptionRepository.new,
                                    policy: Policies::Identity::SessionPolicy.new, digest_key: secret_digest_key)
  end
end
