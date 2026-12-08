require "test_helper"

# rails-dom-testing 2.3 passes `assert_select("body", …, count: 0)` (also `, 0` and `, false`) without reading the
# page (HTMLSelector#selecting_no_body?): such an assertion proves nothing and hid a real leak (PR #815).
# Check the absence of a text with `assert_no_match(/…/, document_root_element.text)`, or another selector.
class VacuousAssertionsTest < ActiveSupport::TestCase
  BODY_ABSENCE = /assert_select[\s(]+["']body["']\s*(?:,[^\n]*\bcount:\s*0\b|,\s*(?:0|false)\s*(?:[,)]|$))/

  test "no assert_select on body expecting zero matches" do
    offenders = (Rails.root.glob("test/**/*.rb") - [ Pathname(__FILE__) ]).flat_map do |path|
      path.each_line.with_index(1).filter_map do |line, number|
        "#{path.relative_path_from(Rails.root)}:#{number}" if line.match?(BODY_ABSENCE)
      end
    end

    assert_empty offenders
  end

  test "the pattern catches every vacuous form" do
    [ %(assert_select 'body', text: /x/, count: 0), %(assert_select "body", 0), %(assert_select("body", false)) ]
      .each { assert_match BODY_ABSENCE, it }
    [ %(assert_select "body", text: /x/), %(assert_select "#body", 0), %(assert_select "body", count: 10) ]
      .each { assert_no_match BODY_ABSENCE, it }
  end
end
