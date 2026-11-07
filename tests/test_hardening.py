import pytest

import app as app_module


@pytest.fixture
def client():
    cfg = app_module.app.config
    cfg.update(TESTING=True, RATE_LIMIT_ENABLED=True, LYRICS_CACHE_ENABLED=True)
    app_module.reset_runtime_state()
    yield app_module.app.test_client()
    app_module.reset_runtime_state()
    cfg.pop("RATE_LIMIT_ENABLED", None)
    cfg.pop("LYRICS_CACHE_ENABLED", None)


def test_security_headers(client):
    r = client.get("/api/health")
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert r.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert "microphone=(self)" in r.headers["Permissions-Policy"]
    assert r.headers["Cache-Control"] == "no-store"


def test_static_files_are_cacheable(client):
    r = client.head("/static/video/fondo-karaoke.mp4")
    assert r.status_code == 200
    assert r.headers["Cache-Control"] == "public, max-age=86400"


def test_status_does_not_expose_local_paths(client, monkeypatch):
    monkeypatch.setattr(
        app_module, "demucs_executable", lambda: r"C:\secret\demucs-infer.exe"
    )
    data = client.get("/api/status").get_json()
    assert "demucs_path" not in data["audio_processing"]
    assert "secret" not in str(data)
    assert data["audio_processing"]["demucs_executable_found"] is True


def test_lyrics_cache_avoids_second_provider_call(client, monkeypatch):
    calls = []

    def fake(track, artist=""):
        calls.append((track, artist))
        return {"results": [{"track": track, "synced": True, "lyrics": "x"}]}

    monkeypatch.setattr(app_module, "lrclib_search", fake)
    first = client.get("/api/lyrics/search?track=Song&artist=Band")
    second = client.get("/api/lyrics/search?track=song&artist=band")
    assert first.status_code == second.status_code == 200
    assert len(calls) == 1
    assert second.get_json()["source"] == "LRCLIB"


def test_lyrics_rate_limit(client, monkeypatch):
    monkeypatch.setattr(
        app_module, "lrclib_search", lambda track, artist="": {"results": []}
    )
    for i in range(app_module.RATE_LIMIT_MAX):
        assert client.get(f"/api/lyrics/search?track=t{i}").status_code == 200
    blocked = client.get("/api/lyrics/search?track=otra")
    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) >= 1
    assert blocked.get_json()["error"] == "rate_limited"