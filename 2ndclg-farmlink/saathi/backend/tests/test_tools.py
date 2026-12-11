import pytest
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from saathi.backend.tools.navigation import navigate_to_page, fill_field, open_modal
from saathi.backend.tools.marketplace import search_marketplace


def test_navigate_to_page_valid():
    result = navigate_to_page("marketplace", "session-1")
    assert result["success"] is True
    assert result["ui_action"]["type"] == "navigate"
    assert result["ui_action"]["target"] == "marketplace"


def test_navigate_to_page_invalid():
    result = navigate_to_page("../../admin", "session-1")
    assert result["success"] is False
    assert result["ui_action"] is None


def test_fill_field_allowed():
    result = fill_field("crop", "tomato", "session-1")
    assert result["success"] is True
    assert result["ui_action"]["field"] == "crop"
    assert result["ui_action"]["value"] == "tomato"


def test_fill_field_blocked():
    result = fill_field("password", "secret", "session-1")
    assert result["success"] is False


def test_open_modal_allowed():
    result = open_modal("product-detail", "session-1")
    assert result["success"] is True
    assert result["ui_action"]["type"] == "open_modal"


def test_open_modal_blocked():
    result = open_modal("../../evil", "session-1")
    assert result["success"] is False
