from app.clients.ml_client import rule_fair_price


def test_grade_premiums_monotonic():
    prices = {grade: rule_fair_price(3000, grade)["fair_price_qtl"] for grade in ("C", "B", "A", "A+")}
    assert prices["A+"] > prices["A"] > prices["B"] > prices["C"]


def test_msp_floor():
    result = rule_fair_price(2200, "C", msp=2400)
    assert result["fair_price_qtl"] >= 2400


def test_no_msp_for_tomato():
    result = rule_fair_price(3000, "A")
    assert result["parts"]["msp"] is None
    assert result["fair_price_qtl"] > 3000
