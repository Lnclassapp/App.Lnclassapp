# 🧪 TEST · Repositories::Analytics::UserNameRepository
# Rôle : prénoms par identifiant ; nil et inconnus absents ; liste vide sans requête
# ADR  : XXXX (temps passé et suivi des entretiens)
require "test_helper"

class Repositories::Analytics::UserNameRepositoryTest < ActiveSupport::TestCase
  test "first names by id, nil and unknown ids absent, an empty list asks nothing" do
    student = create_student(first_name: "Awa")

    assert_equal({ student.id => "Awa" }, Repositories::Analytics::UserNameRepository.new.first_names([ student.id, nil, 0 ]))
    assert_equal({}, Repositories::Analytics::UserNameRepository.new.first_names([ nil ]))
  end
end
