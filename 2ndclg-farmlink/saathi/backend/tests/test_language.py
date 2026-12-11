import pytest
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from saathi.backend.pipeline.language import detect_language, get_language_name, should_respond_in


@pytest.mark.parametrize("text,expected", [
    ("मुझे टमाटर के खरीदार दिखाओ", "hi-IN"),
    ("मला टोमॅटोचे खरेदीदार दाखवा", "mr-IN"),
    ("Show me tomato buyers", "en-IN"),
    ("Mere paas 500 kilo tomato hai, buyer dhundho", "hi-IN"),
    ("500 kilo tomato list kar do", "hi-IN"),
    ("आज टमाटर का भाव क्या है?", "hi-IN"),
    ("माझ्याकडे पाचशे किलो कांदा आहे", "mr-IN"),
])
def test_detect_language(text, expected):
    assert detect_language(text) == expected


def test_get_language_name():
    assert get_language_name("hi-IN") == "hindi"
    assert get_language_name("mr-IN") == "marathi"
    assert get_language_name("en-IN") == "english"
    assert get_language_name("unknown") == "english"


def test_should_respond_in():
    assert should_respond_in("hi-IN") == "hi-IN"
    assert should_respond_in("mr-IN") == "mr-IN"
    assert should_respond_in("en-IN") == "en-IN"
    assert should_respond_in("fr-FR") == "en-IN"
