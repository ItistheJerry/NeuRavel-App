"""NeuralRail backend API tests - auth, catalog, bookings, donations, rewards, AI chat."""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://stitch-build-preview.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

# Shared state across ordered tests
STATE = {}


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def auth_headers():
    return {"Authorization": f"Bearer {STATE['token']}", "Content-Type": "application/json"}


# ---- Health ----
def test_root(session):
    r = session.get(f"{API}/")
    assert r.status_code == 200
    assert r.json().get("status") == "online"


# ---- Auth ----
def test_register(session):
    rand = uuid.uuid4().hex[:8]
    payload = {
        "full_name": "Test User",
        "email": f"test+{rand}@neuralrail.io",
        "phone": "9876543210",
        "aadhar": "123456789012",
        "password": "test123",
    }
    r = session.post(f"{API}/auth/register", json=payload)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "token" in data and "user" in data
    assert data["user"]["aadhar_masked"] == "XXXX XXXX 9012"
    assert data["user"]["credits"] == 250
    assert data["user"]["tier"] == "SILVER"
    STATE["token"] = data["token"]
    STATE["email"] = payload["email"]
    STATE["password"] = payload["password"]
    STATE["user_id"] = data["user"]["id"]


def test_login(session):
    r = session.post(f"{API}/auth/login", json={"email": STATE["email"], "password": STATE["password"]})
    assert r.status_code == 200, r.text
    assert "token" in r.json()
    STATE["token"] = r.json()["token"]


def test_me(session):
    r = session.get(f"{API}/auth/me", headers=auth_headers())
    assert r.status_code == 200
    assert r.json()["email"] == STATE["email"]
    assert "credits" in r.json() and "tier" in r.json()


def test_login_invalid(session):
    r = session.post(f"{API}/auth/login", json={"email": STATE["email"], "password": "wrong"})
    assert r.status_code == 401


def test_me_no_token(session):
    r = session.get(f"{API}/auth/me")
    assert r.status_code == 401


# ---- Catalog ----
@pytest.mark.parametrize("mode", ["train", "flight", "cab", "lounge", "pass"])
def test_catalog(session, mode):
    r = session.get(f"{API}/catalog/{mode}")
    assert r.status_code == 200
    items = r.json()
    assert isinstance(items, list) and len(items) > 0
    assert items[0]["mode"] == mode
    if mode == "train":
        STATE["train_item_id"] = items[0]["id"]
        STATE["train_price"] = items[0]["price"]


def test_catalog_invalid_mode(session):
    r = session.get(f"{API}/catalog/bus")
    assert r.status_code == 400


def test_alerts(session):
    r = session.get(f"{API}/alerts")
    assert r.status_code == 200 and len(r.json()) >= 1


def test_arrivals(session):
    r = session.get(f"{API}/arrivals")
    assert r.status_code == 200 and len(r.json()) >= 1


# ---- Bookings ----
def test_create_booking_hold(session):
    payload = {"mode": "train", "item_id": STATE["train_item_id"], "passengers": 1}
    r = session.post(f"{API}/bookings", json=payload, headers=auth_headers())
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["status"] == "HOLD"
    assert b["hold_until"]
    assert b["credits_earned"] == int(STATE["train_price"] / 10)
    STATE["booking_id"] = b["id"]
    STATE["credits_earned"] = b["credits_earned"]


def test_list_bookings(session):
    r = session.get(f"{API}/bookings", headers=auth_headers())
    assert r.status_code == 200
    ids = [b["id"] for b in r.json()]
    assert STATE["booking_id"] in ids


def test_confirm_booking(session):
    r = session.post(f"{API}/bookings/{STATE['booking_id']}/confirm", headers=auth_headers())
    assert r.status_code == 200
    assert r.json()["status"] == "CONFIRMED"


def test_confirm_already_confirmed(session):
    r = session.post(f"{API}/bookings/{STATE['booking_id']}/confirm", headers=auth_headers())
    assert r.status_code == 400


def test_cancel_booking_refunds_50pct(session):
    # snapshot credits
    me_before = session.get(f"{API}/auth/me", headers=auth_headers()).json()
    r = session.post(f"{API}/bookings/{STATE['booking_id']}/cancel", headers=auth_headers())
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "CANCELLED"
    expected_refund = int(STATE["credits_earned"] / 2)
    assert body["refund_credits"] == expected_refund
    me_after = session.get(f"{API}/auth/me", headers=auth_headers()).json()
    # delta = -earned + refund
    assert me_after["credits"] == me_before["credits"] - STATE["credits_earned"] + expected_refund


def test_create_booking_invalid_item(session):
    r = session.post(f"{API}/bookings", json={"mode": "train", "item_id": "nonexistent", "passengers": 1}, headers=auth_headers())
    assert r.status_code == 404


# ---- Donations ----
def test_donate(session):
    r = session.post(f"{API}/donations", json={"amount": 10}, headers=auth_headers())
    assert r.status_code == 200
    assert r.json()["amount"] == 10


def test_donations_list(session):
    r = session.get(f"{API}/donations", headers=auth_headers())
    assert r.status_code == 200
    d = r.json()
    assert "my_donations" in d and "my_total" in d and "network_total" in d
    assert d["my_total"] >= 10


def test_donate_insufficient(session):
    r = session.post(f"{API}/donations", json={"amount": 999999}, headers=auth_headers())
    assert r.status_code == 400


# ---- Rewards ----
def test_rewards_list(session):
    r = session.get(f"{API}/rewards")
    assert r.status_code == 200 and len(r.json()) == 4


def test_redeem_insufficient(session):
    # ticket_discount needs 1200 credits, user likely has < 1200
    r = session.post(f"{API}/rewards/redeem/ticket_discount", headers=auth_headers())
    assert r.status_code == 400


def test_redeem_valid(session):
    # food_voucher costs 250
    r = session.post(f"{API}/rewards/redeem/food_voucher", headers=auth_headers())
    assert r.status_code == 200, r.text
    assert r.json()["credits_spent"] == 250
    assert r.json()["code"].startswith("NR-RWD-")


def test_redeem_unknown(session):
    r = session.post(f"{API}/rewards/redeem/bogus", headers=auth_headers())
    assert r.status_code == 404


# ---- AI chat streaming ----
def test_ai_chat_stream(session):
    sid = f"test-{uuid.uuid4().hex[:8]}"
    r = requests.post(
        f"{API}/ai/chat",
        json={"session_id": sid, "message": "Hi, say hello in one short sentence."},
        headers=auth_headers(),
        stream=True,
        timeout=60,
    )
    assert r.status_code == 200
    chunks = []
    for c in r.iter_content(chunk_size=None, decode_unicode=True):
        if c:
            chunks.append(c)
    full = "".join(chunks)
    assert len(full) > 0
    assert "[AI Error" not in full, f"AI error: {full}"
