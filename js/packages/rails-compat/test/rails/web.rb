# Un contrôleur protégé comme ceux du dépôt : protect_from_forgery est mis d'office par load_defaults, refus en 422.
require_relative "app"

class FormsController < ActionController::Base
  PAGE = <<~ERB
    <%= csrf_meta_tags %>
    <p id="notice"><%= notice %></p>
    <%= form_with(url: "/forms/", method: :post) { "" } %>
    <%= form_with(url: "/forms/%C3%A9%20a", method: :patch) { "" } %>
  ERB

  def show = render(inline: PAGE)

  def create
    flash[:notice] = "Écrit par <Rails>"
    render json: { accepted: true, actor: session[:actor] }
  end

  alias update create
end

Rails.application.routes.draw do
  get "/form", to: "forms#show"
  post "/forms", to: "forms#create"
  patch "/forms/:id", to: "forms#update"
end
