from pathlib import Path

import pytest

import app as app_module

ROOT = Path(__file__).resolve().parent.parent
HTML = (ROOT / "karaoke.html").read_text(encoding="utf-8")
JS = (ROOT / "static" / "js" / "buscador.js").read_text(encoding="utf-8")


@pytest.fixture
def client():
    app_module.app.config.update(TESTING=True)
    return app_module.app.test_client()


def test_page_links_search_assets():
    assert "static/css/buscador.css" in HTML
    assert "static/js/buscador.js" in HTML
    assert 'id="bkQuery"' in HTML
    assert "window.__BENJA_API_BASE__=API_BASE_URL;" in HTML


def test_search_assets_are_served(client):
    for path in ("/static/css/buscador.css", "/static/js/buscador.js"):
        response = client.get(path)
        assert response.status_code == 200
        assert len(response.data) > 500


def test_search_js_never_uses_innerhtml():
    assert "innerHTML" not in JS