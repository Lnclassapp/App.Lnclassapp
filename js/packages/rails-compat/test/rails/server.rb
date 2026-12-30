# Le contrôleur de web.rb derrière Puma, pour la preuve en direct (test/live/run.ts).
require_relative "web"
require "puma"
require "puma/server"

server = Puma::Server.new(Rails.application)
port = server.add_tcp_listener("127.0.0.1", 0).addr[1]
server.run
puts "port #{port}"
$stdout.flush
$stdin.read # s'arrête quand le script de test ferme l'entrée
server.stop(true)
