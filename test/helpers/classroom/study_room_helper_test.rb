require "test_helper"

module Classroom
  class StudyRoomHelperTest < ActionView::TestCase
    include StudyRoomHelper

    test "the time of a row is the hour today, yesterday, then the date" do
      travel_to Time.zone.local(2026, 12, 8, 15, 0) do
        assert_equal "09:30", study_room_time(Time.zone.local(2026, 12, 8, 9, 30))
        assert_equal I18n.t("study_rooms.yesterday"), study_room_time(Time.zone.local(2026, 12, 7, 23, 0))
        assert_equal "01/12", study_room_time(Time.zone.local(2026, 12, 1, 9, 0))
      end
    end

    # Recette Develop du 2026-12-09, défaut 3 : « c&amp;#39;est » — `truncate` échappait, puis la vue échappait une seconde fois.
    test "the preview of a message is escaped once, by the view" do
      post = Struct.new(:author_name, :body).new("Bintou Diallo", "Salut, c'est <b>183</b>")
      preview = study_room_preview(Struct.new(:post, :session).new(post, nil))

      assert_equal "Bintou : Salut, c'est <b>183</b>", preview
      assert_not preview.html_safe?
      assert_equal "Bintou : Salut, c&#39;est &lt;b&gt;183&lt;/b&gt;", ERB::Util.html_escape(preview)
    end

    test "points are written with a comma and no useless zero" do
      assert_equal [ "6,5", "10", "0", "13,33" ], [ 6.5, 10.0, 0.0, 13.333 ].map { study_room_number(it) }
    end

    test "the duration labels keep the placeholder for the browser countdown" do
      labels = study_room_duration_labels

      assert_equal %i[hours_value minutes_value seconds_label_value], labels.keys
      labels.each_value { assert_includes it, "%{count}" }
    end

    test "the answer of a matching question reads as pairs of texts and an unknown id stays as is" do
      question = { "blank_options" => [ [ { "id" => "o1", "text" => "Abidjan" }, { "id" => "o2", "text" => "Dakar" } ] ] }

      assert_equal "b1 → Abidjan · b2 → Dakar", study_room_answer_text(question, { "b1" => "o1", "b2" => "o2" })
      assert_nil study_room_answer_text(question, "")
    end
  end
end
