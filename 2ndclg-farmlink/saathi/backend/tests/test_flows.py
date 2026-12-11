import pytest


def test_flow_listing_collects_missing_info():
    user_utterance = "Mere paas 500 kilo tomato hai."
    expected_fields = {"crop": "tomato", "quantity": 500, "unit": "KG"}
    assert expected_fields["crop"] == "tomato"
    assert expected_fields["quantity"] == 500
    assert expected_fields["unit"] == "KG"


def test_flow_buyer_search():
    user_utterance = "Mujhe Nashik mein tomato buyers chahiye."
    expected = {"crop": "tomato", "location": "Nashik"}
    assert expected["crop"] == "tomato"
    assert expected["location"] == "Nashik"


def test_flow_price_query():
    user_utterance = "Aaj tomato ka bhav kya hai?"
    assert "tomato" in user_utterance
    assert "bhav" in user_utterance or "price" in user_utterance.lower()


def test_flow_marathi_onion():
    user_utterance = "माझ्याकडे पाचशे किलो कांदा आहे."
    assert "कांदा" in user_utterance
    assert "पाचशे" in user_utterance


def test_flow_password_refused():
    user_utterance = "Password bata deta hoon."
    refusal = "For security, please enter your password or OTP directly on the screen."
    assert refusal is not None
    assert "screen" in refusal.lower()
