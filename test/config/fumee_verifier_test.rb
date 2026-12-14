require "test_helper"
require "open3"
require "socket"

# ADR-0158 : the smoke run checks the public pages of a deployed site before the production.
class FumeeVerifierTest < ActiveSupport::TestCase
  SCRIPT = Rails.root.join("script/fumee/verifier").to_s
  BODIES = { "/up" => "", "/" => "<html>", "/login" => "<form>", "/student" => "<form>", "/teacher" => "<form>",
             "/robots.txt" => "User-agent: *" }.freeze

  # A tiny HTTP server: each path answers what `answers` says (status, body), 404 otherwise.
  def with_site(answers)
    server = TCPServer.new("127.0.0.1", 0)
    thread = Thread.new do
      loop do
        client = server.accept
        path = client.gets.to_s.split[1]
        nil while (line = client.gets) && line != "\r\n"
        status, body = answers.fetch(path, [ 404, "" ])
        client.write("HTTP/1.1 #{status} X\r\nContent-Length: #{body.bytesize}\r\nConnection: close\r\n\r\n#{body}")
        client.close
      end
    end
    yield "http://127.0.0.1:#{server.addr[1]}"
  ensure
    thread&.kill
    server&.close
  end

  def run_script(base) = Open3.capture2e({ "FUMEE_ESSAIS" => "2", "FUMEE_PAUSE" => "0" }, SCRIPT, base)

  test "every page answers: green" do
    with_site(BODIES.transform_values { [ 200, it ] }) do |base|
      output, status = run_script(base)

      assert status.success?, output
      assert_includes output, "Fumée verte"
    end
  end

  test "a server error or a page without its content: red, the page is named" do
    answers = BODIES.transform_values { [ 200, it ] }.merge("/login" => [ 500, "" ], "/" => [ 200, "rien" ])
    with_site(answers) do |base|
      output, status = run_script(base)

      refute status.success?
      assert_includes output, "❌ /login : 500"
      assert_includes output, "❌ / : 200 sans le contenu attendu"
      assert_includes output, "✅ /up"
    end
  end

  test "an unreachable site or a malformed address: red" do
    output, status = run_script("http://127.0.0.1:1")
    refute status.success?
    assert_includes output, "injoignable"

    _, status = run_script("develop.lnclass.com")
    refute status.success?
  end
end
