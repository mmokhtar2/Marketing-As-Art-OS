"""T42: scripts/telegram_setup.py is hard to run wrongly. Telegram is mocked."""
import importlib.util
import pathlib

import pytest

SCRIPT = pathlib.Path(__file__).resolve().parents[2] / "scripts" / "telegram_setup.py"
GOOD = "123456789:AAExampleTokenForTests_only-0"
MARKER_SECRET = "whsec_marker_value_for_tests"


@pytest.fixture
def setup(monkeypatch):
    spec = importlib.util.spec_from_file_location("telegram_setup_t42", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    calls = []

    def fake_call(token, method, payload):
        calls.append((token, method, payload))
        if method == "getMe":
            return {"ok": True, "result": {"id": 4242, "username": "maa_tester"}}
        if method == "getWebhookInfo":
            return {"ok": True, "result": {"url": "https://backend.example/webhooks/telegram",
                                           "pending_update_count": 0}}
        return {"ok": True, "description": "done"}

    monkeypatch.setattr(mod, "call", fake_call)
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    monkeypatch.delenv("MAA_BACKEND_URL", raising=False)
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", MARKER_SECRET)
    mod.calls = calls
    return mod


def methods(mod):
    return [m for _, m, _ in mod.calls]


def test_an_unset_token_is_asked_for_at_a_hidden_prompt(setup, monkeypatch, capsys):
    prompts = []
    monkeypatch.setattr(setup.getpass, "getpass", lambda prompt="": prompts.append(prompt) or GOOD)
    rc = setup.main(["--backend-url", "https://backend.example"])
    assert rc == 0
    assert len(prompts) == 1 and "TELEGRAM_BOT_TOKEN" in prompts[0]
    assert setup.calls[0][0] == GOOD                       # the typed token is the one used
    assert GOOD not in capsys.readouterr().out


def test_a_set_token_is_not_prompted_for(setup, monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", GOOD)
    monkeypatch.setattr(setup.getpass, "getpass",
                        lambda prompt="": pytest.fail("must not prompt when the token is set"))
    assert setup.main(["--backend-url", "https://backend.example"]) == 0


@pytest.mark.parametrize("bad", ["", "YOUR_TOKEN_HERE", "123456789", "abc:def", "123:", "123:has space"])
def test_a_malformed_token_exits_2_without_a_network_call(setup, monkeypatch, capsys, bad):
    monkeypatch.setattr(setup.getpass, "getpass", lambda prompt="": bad)
    if bad:
        monkeypatch.setenv("TELEGRAM_BOT_TOKEN", bad)
    assert setup.main(["--backend-url", "https://backend.example"]) == 2
    assert setup.calls == []
    assert "Nothing was sent to Telegram" in capsys.readouterr().out


def test_success_prints_the_bot_username_and_id_and_the_server_reminder(setup, monkeypatch, capsys):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", GOOD)
    assert setup.main(["--backend-url", "https://backend.example"]) == 0
    out = capsys.readouterr().out
    assert "username=@maa_tester" in out and "id=4242" in out
    assert "TELEGRAM_BOT_TOKEN on the server" in out
    assert methods(setup) == ["setWebhook", "getMe", "setMyCommands", "getWebhookInfo"]
    assert methods(setup).index("getMe") > methods(setup).index("setWebhook")


def test_check_prints_getme_and_webhook_info_and_changes_nothing(setup, monkeypatch, capsys):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", GOOD)
    monkeypatch.delenv("TELEGRAM_WEBHOOK_SECRET", raising=False)   # --check needs no secret, no URL
    assert setup.main(["--check"]) == 0
    assert methods(setup) == ["getMe", "getWebhookInfo"]
    out = capsys.readouterr().out
    assert "username=@maa_tester" in out and "nothing was changed" in out


def test_neither_the_token_nor_the_secret_is_ever_printed(setup, monkeypatch, capsys):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", GOOD)
    setup.main(["--backend-url", "https://backend.example"])
    setup.main(["--check"])
    out = capsys.readouterr()
    for text in (out.out, out.err):
        assert GOOD not in text and GOOD.split(":")[1] not in text
        assert MARKER_SECRET not in text


def test_a_missing_secret_still_stops_before_any_change(setup, monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", GOOD)
    monkeypatch.delenv("TELEGRAM_WEBHOOK_SECRET", raising=False)
    assert setup.main(["--backend-url", "https://backend.example"]) == 2
    assert setup.calls == []
