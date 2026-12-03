# 🌐 DELIVERY · KnownDeviceEntry — l'écran « Bonjour <prénom> » d'un appareil reconnu, partagé par /login, /student et /teacher
# Rôle : charge les comptes retenus (jeton inconnu ou sans compte valide : cookie effacé, écran numéro), choisit le compte affiché (?account=), connecte par le code seul via AuthenticateOnKnownDevice ; réponses en no-store
# ADR  : 0050, XXXX appareil reconnu (§4.5, §4.8) · UDR : XXXX écran appareil reconnu (§3.1 à §3.3)
module KnownDeviceEntry
  extend ActiveSupport::Concern
  include KnownDeviceCookie

  private

  # La page qui montre un prénom sort des caches du navigateur et de Turbo (ADR §4.8).
  def secret_response? = super || @stage == :known

  # → l'appareil (Entities::Identity::KnownDevice) ou nil ; efface le cookie qui ne mène à aucun compte valide, sans erreur.
  def known_device
    return @known_device if defined?(@known_device)

    token = known_device_token
    @known_device = token && list_device_accounts.call(token:).value
    clear_known_device_token if @known_device.nil? && cookies[KnownDeviceCookie::DEVICE_COOKIE].present?
    @known_device
  end

  # GET : true si l'écran reconnu s'affiche (@stage, @known_account, @known_others, @form posés). skip : le numéro est déjà choisi
  # (?fresh=1, entrée gardée, lien de classe).
  def show_known_stage(skip: false)
    device = skip ? nil : known_device
    return false if device.nil?

    @stage = :known
    @form = Dtos::Identity::NumberEntryInput.new
    select_known_account(device, params[:account])
    keep_response_out_of_caches
    true
  end

  def select_known_account(device, public_id)
    @known_account = device.accounts.find { it.public_id == public_id.to_s } || device.primary
    @known_others = device.accounts - [ @known_account ]
  end

  def known_device_posted?
    sent = params[:session]
    sent.is_a?(ActionController::Parameters) && sent.key?(:device_account)
  end

  # POST : le code seul, le compte désigné par son public_id. Même verrou par compte, même plafond de codes faux par adresse.
  def sign_in_on_known_device
    device = known_device
    return redirect_to(entry_path, status: :see_other) if device.nil?

    sent = params.expect(session: %i[device_account pin])
    @stage = :known
    @form = Dtos::Identity::NumberEntryInput.new
    select_known_account(device, sent[:device_account])
    keep_response_out_of_caches
    return refuse_known_too_many unless claim_pin_attempt

    result = authenticate_on_known_device.call(token: known_device_token, public_id: sent[:device_account].to_s, pin: sent[:pin].to_s,
                                               ip: request.remote_ip, user_agent: request.user_agent, client: lnclass_app&.to_s || "web")
    release_pin_attempt unless result.failure? && result.errors == UseCases::Identity::Authenticate::INVALID
    return known_wrong_app(result) if result.code == :conflict
    return render_known_failure(result) if result.failure?

    start_session(result.value.token)
    redirect_to_home notice: t("identity.sessions.create.signed_in"), status: :see_other
  end

  def render_known_failure(result)
    if result.errors == UseCases::Identity::Authenticate::INVALID
      @form.errors.add(:pin, t("identity.sessions.known_account.wrong_pin"))
      return render :new, status: :unprocessable_entity
    end

    render_form(:new, result)
  end

  # 429 (plafond par adresse) : l'écran reconnu, le compte désigné affiché, sous « Trop de tentatives ».
  def refuse_known_too_many
    device = known_device
    return redirect_to(entry_path, status: :see_other) if device.nil?

    @stage = :known
    @form = Dtos::Identity::NumberEntryInput.new
    select_known_account(device, params.dig(:session, :device_account))
    keep_response_out_of_caches
    @form.errors.add(:base, t("errors.codes.rate_limited"))
    render :new, status: :too_many_requests
  end

  def list_device_accounts
    UseCases::Identity::ListDeviceAccounts.new(devices: Repositories::Identity::KnownDeviceRepository.new, digest_key: secret_digest_key,
                                               clock: Time.zone)
  end

  def authenticate_on_known_device
    UseCases::Identity::AuthenticateOnKnownDevice.new(
      devices: Repositories::Identity::KnownDeviceRepository.new, authenticate: UseCases::Identity::Authenticate.new(**authentication_dependencies),
      digest_key: secret_digest_key, clock: Time.zone
    )
  end

  def authentication_dependencies
    { users: Repositories::Identity::UserRepository.new, login_attempts: Repositories::Identity::LoginAttemptRepository.new,
      sessions: Repositories::Identity::SessionRepository.new, audit_log: Repositories::Identity::AuditLogRepository.new,
      digest_key: secret_digest_key, clock: Time.zone }
  end
end
