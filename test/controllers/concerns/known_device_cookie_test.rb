require "test_helper"

# ADR-XXXX §4.1 et §6 : le jeton d'appareil vit dans un cookie signé, httponly, sans valeur lisible ; la base ne garde que son haché.
class KnownDeviceCookieTest < ActionController::TestCase
  class Probe < ActionController::Base
    include KnownDeviceCookie

    def show = render(plain: "token=#{known_device_token}")
    def create = (remember_known_device_token(params[:token]); head(:no_content))
    def destroy = (clear_known_device_token; head(:no_content))
    def digest = render(plain: known_device_digest.to_s)
  end

  tests Probe

  setup do
    @routes = ActionDispatch::Routing::RouteSet.new.tap do |set|
      set.draw do
        get "show", to: "known_device_cookie_test/probe#show"
        post "create", to: "known_device_cookie_test/probe#create"
        delete "destroy", to: "known_device_cookie_test/probe#destroy"
        get "digest", to: "known_device_cookie_test/probe#digest"
      end
    end
  end

  test "without cookie there is no token and no digest" do
    get :show
    assert_equal "token=", response.body
    get :digest
    assert_equal "", response.body
  end

  test "the cookie is signed, httponly, same-site lax and lasts a year" do
    post :create, params: { token: "secret-token" }

    header = response.headers["Set-Cookie"]
    assert_match(/device_token=/, header)
    assert_no_match(/secret-token/, header)
    assert_match(/httponly/i, header)
    assert_match(/samesite=lax/i, header)
    assert_in_delta 1.year.from_now.to_i, Time.httpdate(header[/expires=([^;]+)/i, 1]).to_i, 120
  end

  test "a cookie we signed is read back, and its digest is the HMAC of the token" do
    post :create, params: { token: "secret-token" }
    cookies[:device_token] = response.cookies["device_token"]

    get :show
    assert_equal "token=secret-token", response.body
    get :digest
    key = Rails.application.key_generator.generate_key("lnclass-secrets")
    assert_equal Entities::Identity::SecretDigest.hmac("secret-token", key:), response.body
  end

  test "a forged cookie is read as no token" do
    cookies[:device_token] = "forged-value"

    get :show
    assert_equal "token=", response.body
  end

  test "clearing deletes the cookie" do
    cookies[:device_token] = "x"
    delete :destroy

    assert_match(/device_token=;/, response.headers["Set-Cookie"])
  end
end
