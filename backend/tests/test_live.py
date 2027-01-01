"""Live market reads: JavaScript-compatible primitives, the default urllib transport against a loopback fake exchange,
and its failure handling. No real network: the only server is bound to 127.0.0.1 inside the test."""
from __future__ import annotations

import json
import math
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

import pytest
from fastapi.testclient import TestClient

from paper_trail import live
from paper_trail.api import create_app
from paper_trail.records import RunStore

MINUTE = 60000


def iso_micro(ms: float) -> str:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f") + "Z"


class FakeMarket:
    """A deterministic public-exchange stand-in: candles and ticker that move with `now` (epoch ms).

    The candle endpoint behaves as the real one did on 2027-01-01: rows newest first, minutes without a trade left out,
    `start` and `end` honoured, the minute in progress included (with its price so far) when no bounds are given, and one
    body per URL served from a cache for 300 seconds. That cache is shared with everybody: other programs ask for the
    plain granularity, start and end while the last minute is still running, so that URL answers with an unfinished minute
    afterwards. A URL nobody else uses is answered by the exchange itself. In the first tenth of a second after a minute
    ended, an answer can still lack that minute."""

    def __init__(self, now: float | None = None) -> None:
        self.now = now
        self.fail: dict[str, dict] = {}  # path without query -> {"status": 500} / {"text": "..."} / {"sleep": seconds} / {"raw": bytes}
        self.empty: dict[str, set[int]] = {"BTC": set(), "LINK": set()}  # minutes without a trade
        self.last_minute: int | None = None  # no candle after this one, as if the exchange stopped publishing them
        self.cache_ms = 300_000
        self.cache: dict[str, tuple[float, dict]] = {}
        self.requests: list[str] = []
        self.headers: list[dict] = []
        self.ticker_age_ms = 800.0

    def clock(self) -> float:
        return float(self.now if self.now is not None else int(time.time() * 1000))

    @staticmethod
    def close(asset: str, bucket_minute: int) -> float:
        base, vol = (61000.0, 40.0) if asset == "BTC" else (19.2, 0.05)
        return round(base + vol * math.sin(bucket_minute / 9.0), 4)

    def candles(self, asset: str, query: dict[str, list[str]], now: float) -> list[list[float]]:
        current = int(now // MINUTE)
        first, last = current - 349, current
        if "start" in query and "end" in query:
            first, last = (int(live.date_parse(query[k][0]) // MINUTE) for k in ("start", "end"))
        rows = []
        for minute in range(min(last, current, self.last_minute or current), first - 1, -1):
            if minute in self.empty[asset] or (minute < current and now - (minute + 1) * MINUTE < 100):
                continue
            opened, part = self.close(asset, minute - 1), min(1.0, now / MINUTE - minute)
            close = self.close(asset, minute) if part == 1 else round(opened + (self.close(asset, minute) - opened) * part, 4)
            rows.append([minute * 60, min(close, opened) - 0.01, max(close, opened) + 0.01, opened, close, 2.5 * part])
        return rows

    def respond(self, target: str) -> dict:
        self.requests.append(target)
        path, _, query = target.partition("?")
        if path in self.fail:
            return self.fail[path]
        now = self.clock()
        for asset in ("BTC", "LINK"):
            if path == f"/products/{asset}-USD/candles":
                made, answer = self.cache.get(target, (-math.inf, {}))
                if now - made >= self.cache_ms:
                    asked, made = parse_qs(query), now
                    if sorted(asked) == ["end", "granularity", "start"]:
                        others = live.date_parse(asked["end"][0]) + MINUTE / 2  # halfway through the last minute asked for
                        made = others if others < now < others + self.cache_ms else now
                    answer = {"status": 200, "json": self.candles(asset, asked, made)}
                    self.cache[target] = (made, answer)
                return answer
            if path == f"/products/{asset}-USD/ticker":
                mid = self.close(asset, int(now // MINUTE) - 1)
                return {"status": 200, "json": {
                    "trade_id": 7, "price": str(mid), "size": "0.01", "time": iso_micro(now - self.ticker_age_ms),
                    "bid": str(round(mid * 0.9999, 6)), "ask": str(round(mid * 1.0001, 6)), "volume": "10"}}
        return {"status": 404, "json": {"message": "NotFound"}}

    def transport(self, url: str, timeout: float):
        r = self.respond(url[len(live.base_url()):])
        body = r["text"].encode() if "text" in r else json.dumps(r["json"]).encode()
        return r.get("status", 200), body


@pytest.fixture
def market(monkeypatch):
    """A fake market that replaces the default transport and clock (no sockets involved)."""
    fake = FakeMarket(now=1_709_985_600_000 + 17 * MINUTE + 4321)
    monkeypatch.setattr(live, "default_transport", fake.transport)
    monkeypatch.setattr(live, "default_clock", fake.clock)
    monkeypatch.delenv("PAPER_TRAIL_LIVE_BASE_URL", raising=False)
    return fake


# ---- JavaScript-compatible primitives (expected values were produced by V8) --------------------------------
@pytest.mark.parametrize("text,expected", [
    ("2024-03-09T12:00:00.123456Z", 1709985600123), ("2024-03-09T12:00:00.1Z", 1709985600100),
    ("2024-03-09T12:00:00Z", 1709985600000), ("2024-03-09T12:00Z", 1709985600000),
    ("2024-02-30T00:00:00Z", 1709251200000), ("2024-03-09T24:00:00Z", 1710028800000),
    ("2024-03-09T12:00:00+01:00", 1709982000000), ("2024-03-09", 1709942400000), ("2024-03", 1709251200000),
    ("2024", 1704067200000), ("2024-03-09T12:00:00.123456789012Z", 1709985600123),
    ("2024-03-09 12:00:00Z", 1709985600000), ("2024-03-09T12:00:00z", 1709985600000),
    ("2024-03-09T12:00:00+0100", 1709982000000), ("2024-03-09T12:00:00.9999Z", 1709985600999),
    ("", None), ("x", None), ("2024-03-09T25:00:00Z", None), ("2024-13-09T00:00:00Z", None),
    ("2024-03-09T12:00:60Z", None), ("2024-03-09T12:00:00.Z", None), ("2024-03-09T12:00:00,5Z", None), (None, None), (12, None)])
def test_date_parse_matches_v8_for_iso_timestamps(text, expected):
    result = live.date_parse(text)
    assert (math.isnan(result) if expected is None else result == expected), (text, result)


@pytest.mark.parametrize("value,expected", [
    ("61000.5", 61000.5), (" 7 ", 7.0), ("1e3", 1000.0), (".5", 0.5), ("5.", 5.0), ("0x10", 16.0), ("", 0.0), (None, 0.0),
    (True, 1.0), (12, 12.0), ("Infinity", math.inf), ("-Infinity", -math.inf)])
def test_js_number_matches_number_conversion(value, expected):
    assert live.js_number(value) == expected


@pytest.mark.parametrize("value", ["abc", "1_000", "nan", "inf", "1,5", "--1", "0x", {"a": 1}])
def test_js_number_is_nan_where_javascript_is(value):
    assert math.isnan(live.js_number(value))


def test_price_rejects_non_positive_and_non_finite():
    for bad in (0, -1, "0", "abc", None, "Infinity", float("nan")):
        with pytest.raises(live.LiveMarketError, match="^Invalid market price$"):
            live.price(bad)
    assert live.price("0.0001") == 0.0001


def test_trim_live_keeps_lookback_plus_one_observations():
    frame = {"history": {"BTC": list(range(20)), "LINK": list(range(3))}}
    trimmed = live.trim_live(frame, 7)
    assert trimmed["history"]["BTC"] == list(range(12, 20)) and trimmed["history"]["LINK"] == [0, 1, 2]


def test_base_url_comes_from_the_environment_at_call_time(monkeypatch):
    monkeypatch.delenv("PAPER_TRAIL_LIVE_BASE_URL", raising=False)
    assert live.base_url() == "https://api.exchange.coinbase.com"
    monkeypatch.setenv("PAPER_TRAIL_LIVE_BASE_URL", "http://127.0.0.1:9/")
    assert live.base_url() == "http://127.0.0.1:9"


def test_fetch_uses_only_public_read_only_get_paths(market):
    frame = live.fetch_live_market(420000)
    candles = "candles?granularity=60&start=2024-03-09T07%3A17%3A00.000Z&end=2024-03-09T12%3A16%3A00.000Z&client=paper-trail"  # the last 300 completed minutes
    assert sorted(market.requests) == sorted(f"/products/{a}-USD/{p}" for a in ("BTC", "LINK") for p in (candles, "ticker"))
    assert frame["time"] == market.now and frame["quotes"]["BTC"]["simulatedQuote"] is False
    assert frame["quotes"]["BTC"]["observedAt"] == market.now and frame["source"] == "Coinbase Exchange public REST"
    assert len(frame["history"]["BTC"]) == 300 and frame["history"]["BTC"][-1]["time"] % MINUTE == 0


def test_without_the_client_label_the_same_read_gets_another_programs_cached_unfinished_minute(market):
    minute = int(market.now // MINUTE) - 1
    final = {"time": (minute + 1) * MINUTE, "price": FakeMarket.close("BTC", minute)}
    assert live.fetch_live_market(420000)["history"]["BTC"][-1] == final

    def plain(url, timeout):
        assert url.endswith("&client=paper-trail") or url.endswith("/ticker")
        return market.transport(url.replace("&client=paper-trail", ""), timeout)

    last = live.fetch_live_market(420000, transport=plain)["history"]["BTC"][-1]
    assert last["time"] == final["time"] and last["price"] != final["price"]  # start and end alone do not avoid the shared cache


def test_a_minute_counts_as_finished_one_second_after_it_ended(market):
    """An earlier read could leave an answer without that minute in the shared cache, for everybody."""
    minute = int(market.now // MINUTE) - 1
    ended = (minute + 1) * MINUTE
    for offset, last in ((0, minute - 1), (60, minute - 1), (999, minute - 1), (1000, minute), (5400, minute), (59_999, minute)):
        market.now = ended + offset
        market.requests.clear()
        history = live.fetch_live_market(60000)["history"]["BTC"]
        assert history[-1] == {"time": (last + 1) * MINUTE, "price": FakeMarket.close("BTC", last)}, offset
        asked = {parse_qs(r.partition("?")[2])["end"][0] for r in market.requests if "/candles" in r}
        assert asked == {live.iso(last * MINUTE)}


def test_a_network_failure_names_the_address_without_its_query(market):
    """As market.js does: the long query would make the message hard to read."""
    def transport(url, timeout):
        if "/candles" in url:
            raise OSError("connection reset")
        return market.transport(url, timeout)

    with pytest.raises(live.LiveMarketError) as error:
        live.fetch_live_market(60000, transport=transport)
    assert str(error.value) == f"Market data unavailable ({live.base_url()}/products/BTC-USD/candles): connection reset"


def test_a_minute_that_ends_while_the_request_is_in_flight_is_not_used(market):
    """The body was made before the minute ended, so its last row may hold an unfinished price."""
    market.now = 1_709_985_600_000 + 17 * MINUTE + 59_900
    minute = int(market.now // MINUTE)
    rows = [[m * 60, 9, 21, 10, 20 if m == minute else 10, 1] for m in range(minute, minute - 20, -1)]

    def transport(url, timeout):
        market.now = (minute + 1) * MINUTE + 200
        return (200, json.dumps(rows).encode()) if "/candles" in url else market.transport(url, timeout)

    frame = live.fetch_live_market(60000, transport=transport)
    assert frame["time"] == (minute + 1) * MINUTE + 200
    assert frame["history"]["BTC"][-1] == {"time": minute * MINUTE, "price": 10}


@pytest.mark.parametrize("age,message", [
    (-20000, "BTC: last trade is 20 s in the future; this computer's clock is probably slow"),
    (-5001, "BTC: last trade is 5 s in the future; this computer's clock is probably slow"),
    (150400, "BTC: last trade is 150 s old; the market may be quiet or this computer's clock may be fast")])
def test_a_last_trade_far_from_this_computers_time_names_the_likely_cause(market, age, message):
    market.ticker_age_ms = age
    with pytest.raises(live.LiveMarketError) as error:
        live.fetch_live_market(60000)
    assert str(error.value) == message
    for allowed in (-5000, 120000):
        market.ticker_age_ms = allowed
        assert live.fetch_live_market(60000)["provenance"]["BTC"]["lastTradeAgeMs"] == allowed


# ---- the default urllib transport against a loopback fake exchange ------------------------------------------
@pytest.fixture
def exchange(monkeypatch):
    fake = FakeMarket()  # real clock: the server answers for "now"

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            fake.headers.append({k.lower(): v for k, v in self.headers.items()})
            r = fake.respond(self.path)
            if "sleep" in r:
                time.sleep(r["sleep"])
            if r.get("status") in (301, 302):
                self.send_response(r["status"])
                self.send_header("Location", "http://127.0.0.1:1/elsewhere")
                self.end_headers()
                return
            if "raw" in r:  # a reply that is not proper HTTP, then a closed connection
                self.wfile.write(r["raw"])
                self.close_connection = True
                return
            body = (r["text"] if "text" in r else json.dumps(r["json"])).encode()
            self.send_response(r.get("status", 200))
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    monkeypatch.setenv("PAPER_TRAIL_LIVE_BASE_URL", f"http://127.0.0.1:{server.server_address[1]}")
    monkeypatch.setenv("HTTP_PROXY", "http://127.0.0.1:9")  # loopback must bypass any configured proxy
    monkeypatch.setenv("http_proxy", "http://127.0.0.1:9")
    try:
        yield fake
    finally:
        server.shutdown()
        server.server_close()


def test_default_transport_reads_a_loopback_exchange_without_credentials(exchange):
    frame = live.fetch_live_market(60000)
    assert abs(frame["time"] - time.time() * 1000) < 5000 and set(frame["quotes"]) == {"BTC", "LINK"}
    assert len(exchange.requests) == 4
    for headers in exchange.headers:
        assert not {"authorization", "cookie", "cb-access-key", "cb-access-sign", "cb-access-passphrase"} & set(headers)
        assert headers["accept"] == "application/json"


def test_default_transport_failures_are_reported_with_the_url(exchange, monkeypatch):
    base = live.base_url()
    exchange.fail["/products/LINK-USD/ticker"] = {"status": 500, "json": {"message": "boom"}}
    with pytest.raises(live.LiveMarketError) as error:
        live.fetch_live_market(60000)
    assert str(error.value) == f"Market data unavailable ({base}/products/LINK-USD/ticker): Market source HTTP 500"
    exchange.fail["/products/LINK-USD/ticker"] = {"status": 302}  # redirects are not followed
    with pytest.raises(live.LiveMarketError, match="Market source HTTP 302"):
        live.fetch_live_market(60000)
    exchange.fail["/products/LINK-USD/ticker"] = {"text": "<html>"}
    with pytest.raises(live.LiveMarketError, match=r"ticker\): Invalid JSON response$"):
        live.fetch_live_market(60000)
    for raw in (b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n40\r\n[1, 2", b"not an HTTP reply\r\n\r\n"):  # cut short, malformed
        for path in ("/products/LINK-USD/ticker", "/products/BTC-USD/candles"):
            exchange.fail = {path: {"raw": raw}}
            with pytest.raises(live.LiveMarketError, match=rf"^Market data unavailable \({base}{path}\): Incomplete or invalid HTTP response$"):
                live.fetch_live_market(60000)
    exchange.fail.clear()
    exchange.fail["/products/LINK-USD/ticker"] = {"sleep": 1.5, "json": {}}
    monkeypatch.setattr(live, "TIMEOUT_SECONDS", 0.3)
    with pytest.raises(live.LiveMarketError, match="Market data unavailable") as slow:
        live.fetch_live_market(60000)
    assert "timed out" in str(slow.value)
    exchange.fail.clear()
    monkeypatch.setenv("PAPER_TRAIL_LIVE_BASE_URL", "http://127.0.0.1:1")  # connection refused
    with pytest.raises(live.LiveMarketError, match="Market data unavailable"):
        live.fetch_live_market(60000)


def test_a_live_session_runs_against_the_loopback_exchange_and_http_500_is_a_502(exchange, tmp_path):
    store = RunStore(tmp_path / "runs")
    client = TestClient(create_app(store=store, web_dir=tmp_path / "no-web"))
    body = {"settings": {"config": {"mode": "live", "horizonMs": 60000, "durationMs": 3600000}}}
    exchange.fail["/products/BTC-USD/candles"] = {"status": 500, "json": {"message": "down"}}
    refused = client.post("/v1/sessions", json=body)
    assert refused.status_code == 502 and refused.json()["error"]["code"] == "live_unavailable"
    assert "Market source HTTP 500" in refused.json()["error"]["message"] and store._owners == {}  # nothing was claimed
    exchange.fail.clear()
    created = client.post("/v1/sessions", json=body)
    assert created.status_code == 201
    state = created.json()
    assert state["kind"] == "live" and state["frameCount"] == 1 and state["cursor"] == 0 and state["status"] == "active"
    time.sleep(0.01)
    ticked = client.post(f"/v1/sessions/{state['id']}/tick", json={"expectedVersion": 1})
    assert ticked.status_code == 200 and ticked.json()["state"]["version"] == 2 and ticked.json()["framesIngested"] == 1
    after = ticked.json()["state"]
    assert after["frameCount"] == 2 and after["currentFrame"]["time"] > state["currentFrame"]["time"]
    exchange.fail["/products/LINK-USD/ticker"] = {"status": 500, "json": {"message": "down"}}
    failed = client.post(f"/v1/sessions/{state['id']}/tick", json={"expectedVersion": 2})
    assert failed.status_code == 502 and failed.json()["error"]["code"] == "live_unavailable"
    failed_order = client.post(f"/v1/sessions/{state['id']}/orders", json={"asset": "BTC", "side": "buy", "dollars": 50, "expectedVersion": 2})
    assert failed_order.status_code == 502
    assert client.get(f"/v1/sessions/{state['id']}").json() == after  # state and version unchanged
    exchange.fail.clear()
    time.sleep(0.01)
    traded = client.post(f"/v1/sessions/{state['id']}/orders", json={"asset": "BTC", "side": "buy", "dollars": 50, "expectedVersion": 2})
    assert traded.status_code == 200 and traded.json()["state"]["manualTradeCount"] == 1 and traded.json()["state"]["version"] == 3
