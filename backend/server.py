from fastapi import FastAPI, APIRouter, HTTPException, Depends, status
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import uuid
import asyncio
from pathlib import Path
from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import List, Optional, Literal
from datetime import datetime, timedelta, timezone
from passlib.context import CryptContext
from jose import jwt, JWTError
from emergentintegrations.llm.chat import LlmChat, UserMessage, TextDelta, StreamDone
import httpx

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# Config
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
JWT_SECRET = os.environ.get("JWT_SECRET", "change-me")
JWT_ALGORITHM = os.environ.get("JWT_ALGORITHM", "HS256")
JWT_EXPIRES_MINUTES = int(os.environ.get("JWT_EXPIRES_MINUTES", "10080"))
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")
EMERGENT_PUSH_KEY = os.environ.get("EMERGENT_PUSH_KEY", "placeholder")
PUSH_BASE_URL = "https://integrations.emergentagent.com"
_push_client = httpx.AsyncClient(
    base_url=PUSH_BASE_URL,
    headers={"X-Push-Key": EMERGENT_PUSH_KEY},
    timeout=10.0,
)

# Mongo
client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

# Crypto
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer_scheme = HTTPBearer(auto_error=False)

app = FastAPI(title="NeuRavel API")
api = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
log = logging.getLogger("neuralrail")


# ---------- Models ----------
def now_iso():
    return datetime.now(timezone.utc).isoformat()


class RegisterIn(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(..., min_length=10, max_length=15)
    aadhar: str = Field(..., min_length=12, max_length=12)
    password: str = Field(..., min_length=6)

    @field_validator("aadhar")
    @classmethod
    def aadhar_digits(cls, v):
        if not v.isdigit() or len(v) != 12:
            raise ValueError("Aadhar must be 12 digits")
        return v

    @field_validator("phone")
    @classmethod
    def phone_digits(cls, v):
        v2 = v.replace("+", "").replace(" ", "").replace("-", "")
        if not v2.isdigit():
            raise ValueError("Phone must be digits")
        return v


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserPublic(BaseModel):
    id: str
    full_name: str
    email: EmailStr
    phone: str
    aadhar_masked: str
    credits: int
    tier: str
    created_at: str


class BookingCreate(BaseModel):
    mode: Literal["train", "flight", "cab", "lounge", "pass"]
    item_id: str
    passengers: int = 1
    note: Optional[str] = None


class DonationIn(BaseModel):
    amount: int = Field(..., ge=1, le=10000)


class ChatIn(BaseModel):
    session_id: str
    message: str


class RegisterPushBody(BaseModel):
    user_id: str
    platform: str
    device_token: str


async def send_push(recipients: list, data: dict, idempotency_key: str | None = None) -> None:
    if not recipients:
        return
    if len(recipients) > 100:
        raise ValueError("max 100 recipients per /trigger call; chunk before sending")
    if "title" not in data or "message" not in data:
        raise ValueError("data must include title and message")
    payload: dict = {"recipients": recipients, "data": data}
    if idempotency_key:
        payload["$idempotency_key"] = idempotency_key
    resp = await _push_client.post("/api/v1/push/trigger", json=payload)
    if resp.status_code == 401:
        raise HTTPException(500, "EMERGENT_PUSH_KEY missing or invalid")
    if resp.status_code >= 500:
        raise HTTPException(502, "Push provider unavailable")
    resp.raise_for_status()


def mask_aadhar(a: str) -> str:
    return "XXXX XXXX " + a[-4:]


def calc_tier(credits: int) -> str:
    if credits >= 3000:
        return "DIAMOND"
    if credits >= 1500:
        return "PLATINUM"
    if credits >= 500:
        return "GOLD"
    return "SILVER"


def user_public(u: dict) -> dict:
    return {
        "id": u["id"],
        "full_name": u["full_name"],
        "email": u["email"],
        "phone": u["phone"],
        "aadhar_masked": mask_aadhar(u["aadhar"]),
        "credits": u.get("credits", 0),
        "tier": calc_tier(u.get("credits", 0)),
        "created_at": u["created_at"],
    }


def create_token(uid: str) -> str:
    payload = {
        "sub": uid,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=JWT_EXPIRES_MINUTES),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
    if not credentials:
        raise HTTPException(status_code=401, detail="Missing token")
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        uid = payload.get("sub")
        if not uid:
            raise HTTPException(status_code=401, detail="Invalid token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")
    u = await db.users.find_one({"id": uid}, {"_id": 0})
    if not u:
        raise HTTPException(status_code=401, detail="User not found")
    return u


# ---------- Auth ----------
@api.post("/auth/register")
async def register(body: RegisterIn):
    existing = await db.users.find_one({"email": body.email}, {"_id": 0})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    uid = str(uuid.uuid4())
    user = {
        "id": uid,
        "full_name": body.full_name,
        "email": body.email,
        "phone": body.phone,
        "aadhar": body.aadhar,
        "hashed_password": pwd_context.hash(body.password),
        "credits": 250,  # signup bonus
        "created_at": now_iso(),
    }
    await db.users.insert_one(user)
    user.pop("_id", None)
    token = create_token(uid)
    return {"token": token, "user": user_public(user)}


@api.post("/auth/login")
async def login(body: LoginIn):
    u = await db.users.find_one({"email": body.email}, {"_id": 0})
    if not u or not pwd_context.verify(body.password, u["hashed_password"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_token(u["id"])
    return {"token": token, "user": user_public(u)}


@api.get("/auth/me")
async def me(user=Depends(get_current_user)):
    return user_public(user)


# ---------- Catalog (seeded inventory) ----------
@api.get("/catalog/{mode}")
async def catalog(mode: str):
    if mode not in ("train", "flight", "cab", "lounge", "pass"):
        raise HTTPException(status_code=400, detail="Invalid mode")
    items = await db.catalog.find({"mode": mode}, {"_id": 0}).to_list(200)
    return items


@api.get("/alerts")
async def alerts():
    items = await db.alerts.find({}, {"_id": 0}).sort("created_at", -1).to_list(20)
    return items


@api.get("/arrivals")
async def arrivals():
    items = await db.arrivals.find({}, {"_id": 0}).to_list(20)
    return items


# ---------- Bookings ----------
@api.post("/bookings")
async def create_booking(body: BookingCreate, user=Depends(get_current_user)):
    item = await db.catalog.find_one({"id": body.item_id, "mode": body.mode}, {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Item not in catalog")
    base = float(item.get("price", 0))
    total = base * max(1, body.passengers)
    # Credits: 1 per 10 currency spent
    earned = int(total / 10)
    bid = str(uuid.uuid4())
    hold_until = (datetime.now(timezone.utc) + timedelta(minutes=30)).isoformat()
    booking = {
        "id": bid,
        "user_id": user["id"],
        "mode": body.mode,
        "item_id": body.item_id,
        "item_snapshot": {
            "name": item.get("name"),
            "origin": item.get("origin"),
            "destination": item.get("destination"),
            "depart_at": item.get("depart_at"),
            "duration": item.get("duration"),
        },
        "passengers": body.passengers,
        "amount": total,
        "credits_earned": earned,
        "status": "HOLD",  # HOLD -> CONFIRMED -> CANCELLED / EXPIRED
        "hold_until": hold_until,
        "qr_code": f"NR-{bid[:8].upper()}",
        "created_at": now_iso(),
        "note": body.note,
    }
    await db.bookings.insert_one(booking)
    booking.pop("_id", None)
    # Award credits on creation
    await db.users.update_one({"id": user["id"]}, {"$inc": {"credits": earned}})
    return booking


@api.post("/bookings/{booking_id}/confirm")
async def confirm_booking(booking_id: str, user=Depends(get_current_user)):
    b = await db.bookings.find_one({"id": booking_id, "user_id": user["id"]}, {"_id": 0})
    if not b:
        raise HTTPException(status_code=404, detail="Booking not found")
    if b["status"] != "HOLD":
        raise HTTPException(status_code=400, detail=f"Cannot confirm a {b['status']} booking")
    await db.bookings.update_one({"id": booking_id}, {"$set": {"status": "CONFIRMED", "confirmed_at": now_iso()}})
    b["status"] = "CONFIRMED"
    return b


@api.post("/bookings/{booking_id}/cancel")
async def cancel_booking(booking_id: str, user=Depends(get_current_user)):
    b = await db.bookings.find_one({"id": booking_id, "user_id": user["id"]}, {"_id": 0})
    if not b:
        raise HTTPException(status_code=404, detail="Booking not found")
    if b["status"] not in ("HOLD", "CONFIRMED"):
        raise HTTPException(status_code=400, detail="Cannot cancel")
    # Half refund of credits earned
    refund_credits = int(b.get("credits_earned", 0) / 2)
    await db.bookings.update_one({"id": booking_id}, {"$set": {"status": "CANCELLED", "cancelled_at": now_iso(), "refund_credits": refund_credits}})
    # Deduct earned, add refund
    delta = -b.get("credits_earned", 0) + refund_credits
    await db.users.update_one({"id": user["id"]}, {"$inc": {"credits": delta}})
    b["status"] = "CANCELLED"
    b["refund_credits"] = refund_credits
    return b


@api.get("/bookings")
async def list_bookings(user=Depends(get_current_user)):
    items = await db.bookings.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)
    return items


@api.get("/bookings/active")
async def active_pass(user=Depends(get_current_user)):
    b = await db.bookings.find_one(
        {"user_id": user["id"], "mode": "pass", "status": {"$in": ["HOLD", "CONFIRMED"]}},
        {"_id": 0},
        sort=[("created_at", -1)],
    )
    return b or {}


# ---------- Donations ----------
@api.post("/donations")
async def donate(body: DonationIn, user=Depends(get_current_user)):
    if user.get("credits", 0) < body.amount:
        raise HTTPException(status_code=400, detail="Not enough credits")
    did = str(uuid.uuid4())
    record = {
        "id": did,
        "user_id": user["id"],
        "amount": body.amount,
        "campaign": "STATION_HYGIENE",
        "created_at": now_iso(),
    }
    await db.donations.insert_one(record)
    await db.users.update_one({"id": user["id"]}, {"$inc": {"credits": -body.amount}})
    record.pop("_id", None)
    return record


@api.get("/donations")
async def list_donations(user=Depends(get_current_user)):
    items = await db.donations.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)
    total = sum(d["amount"] for d in items)
    network = await db.donations.aggregate([{"$group": {"_id": None, "total": {"$sum": "$amount"}}}]).to_list(1)
    network_total = network[0]["total"] if network else 0
    return {"my_donations": items, "my_total": total, "network_total": network_total, "network_goal": 100000}


# ---------- Rewards ----------
@api.get("/rewards")
async def rewards():
    return [
        {"id": "lounge_4h", "name": "Lounge Access (4h)", "credits": 500, "icon": "coffee", "desc": "Premium lounge with Wi-Fi"},
        {"id": "food_voucher", "name": "Food Voucher ₹150", "credits": 250, "icon": "shopping-bag", "desc": "Use at platform dining"},
        {"id": "priority_seat", "name": "Priority Seating", "credits": 800, "icon": "user-check", "desc": "Window seat guaranteed"},
        {"id": "ticket_discount", "name": "20% Ticket Discount", "credits": 1200, "icon": "tag", "desc": "Next inter-city journey"},
    ]


@api.post("/rewards/redeem/{reward_id}")
async def redeem_reward(reward_id: str, user=Depends(get_current_user)):
    rmap = {
        "lounge_4h": 500,
        "food_voucher": 250,
        "priority_seat": 800,
        "ticket_discount": 1200,
    }
    if reward_id not in rmap:
        raise HTTPException(status_code=404, detail="Reward not found")
    cost = rmap[reward_id]
    if user.get("credits", 0) < cost:
        raise HTTPException(status_code=400, detail="Not enough credits")
    rid = str(uuid.uuid4())
    rec = {
        "id": rid,
        "user_id": user["id"],
        "reward_id": reward_id,
        "credits_spent": cost,
        "code": f"NR-RWD-{rid[:6].upper()}",
        "created_at": now_iso(),
    }
    await db.redemptions.insert_one(rec)
    await db.users.update_one({"id": user["id"]}, {"$inc": {"credits": -cost}})
    rec.pop("_id", None)
    return rec


# ---------- AI Assistant (Claude streaming) ----------
@api.post("/ai/chat")
async def ai_chat(body: ChatIn, user=Depends(get_current_user)):
    # persist user message
    await db.chat_messages.insert_one({
        "id": str(uuid.uuid4()),
        "session_id": body.session_id,
        "user_id": user["id"],
        "role": "user",
        "content": body.message,
        "created_at": now_iso(),
    })

    # Fetch catalog snippet so the agent knows real IDs to propose
    catalog_items = await db.catalog.find({}, {"_id": 0, "id": 1, "mode": 1, "name": 1, "origin": 1, "destination": 1, "depart_at": 1, "price": 1}).to_list(50)
    catalog_lines = "\n".join(
        f"- {c['mode']}|{c['id']}|{c['name']} {c.get('origin','')}->{c.get('destination','')} {c.get('depart_at','')} ₹{c.get('price',0)}"
        for c in catalog_items
    )
    sys = (
        "You are NeuRavel Agent, an AGENTIC booking AI for Indian Railways, flights, cabs, lounges, passes and rewards.\n"
        f"USER: {user['full_name']} ({user['email']}). Credits: {user.get('credits',0)}, Tier: {calc_tier(user.get('credits',0))}.\n\n"
        "AVAILABLE CATALOG (mode|id|name route time price):\n" + catalog_lines + "\n\n"
        "BEHAVIOR:\n"
        "1. Be concise, use short bullet points.\n"
        "2. When the user asks to BOOK, CANCEL, DONATE, or REDEEM, you MUST propose an action by emitting an inline tag:\n"
        '   [[ACTION:{"type":"book","mode":"train|flight|cab|lounge|pass","item_id":"<id from catalog>","name":"<friendly name>","price":<int>}]]\n'
        '   [[ACTION:{"type":"donate","amount":<int credits>}]]\n'
        '   [[ACTION:{"type":"redeem","reward_id":"lounge_4h|food_voucher|priority_seat|ticket_discount","name":"..."}]]\n'
        "3. Always propose - NEVER claim you have already done the action. The user confirms in the UI.\n"
        "4. Recommend by best timing/price using the catalog. Mention credit reward (1 CR per ₹10).\n"
        "5. Wrap each action tag inline in your reply where it makes sense; the UI will render it as a Confirm card."
    )
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=body.session_id,
        system_message=sys,
    ).with_model("anthropic", "claude-sonnet-4-6")

    async def gen():
        full = ""
        try:
            async for ev in chat.stream_message(UserMessage(text=body.message)):
                if isinstance(ev, TextDelta):
                    full += ev.content
                    yield ev.content
                elif isinstance(ev, StreamDone):
                    break
        except Exception as e:
            log.exception("AI stream error")
            yield f"\n[AI Error: {str(e)[:120]}]"
        # persist final assistant message
        await db.chat_messages.insert_one({
            "id": str(uuid.uuid4()),
            "session_id": body.session_id,
            "user_id": user["id"],
            "role": "assistant",
            "content": full,
            "created_at": now_iso(),
        })

    return StreamingResponse(
        gen(),
        media_type="text/plain; charset=utf-8",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@api.get("/ai/history/{session_id}")
async def ai_history(session_id: str, user=Depends(get_current_user)):
    msgs = await db.chat_messages.find(
        {"session_id": session_id, "user_id": user["id"]}, {"_id": 0}
    ).sort("created_at", 1).to_list(200)
    return msgs


# ---------- Smart Suggestions (pattern learning) ----------
@api.get("/suggestions")
async def suggestions(user=Depends(get_current_user)):
    """Analyze past bookings + time-of-day patterns to surface 3 suggestions."""
    past = await db.bookings.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)
    catalog_items = await db.catalog.find({}, {"_id": 0}).to_list(200)

    out: list[dict] = []
    seen_items = set()

    # 1. Most-booked mode → suggest top item of that mode
    mode_counts: dict[str, int] = {}
    for b in past:
        mode_counts[b["mode"]] = mode_counts.get(b["mode"], 0) + 1
    if mode_counts:
        top_mode = max(mode_counts, key=mode_counts.get)
        cands = [c for c in catalog_items if c["mode"] == top_mode]
        if cands:
            top = min(cands, key=lambda c: c.get("price", 999999))
            seen_items.add(top["id"])
            out.append({
                "kind": "frequent_mode",
                "title": f"You ride {top_mode}s often",
                "subtitle": f"Cheapest {top_mode}: {top['name']} · ₹{top.get('price',0)}",
                "item": top,
            })

    # 2. Time-of-day pattern: most common booking hour
    hours = [int(b["created_at"][11:13]) for b in past if len(b.get("created_at", "")) >= 13]
    if hours:
        from collections import Counter
        common_hour = Counter(hours).most_common(1)[0][0]
        out.append({
            "kind": "time_pattern",
            "title": "Your peak booking hour",
            "subtitle": f"You typically book around {common_hour:02d}:00 — set a reminder.",
            "item": None,
        })

    # 3. Credit-eligible reward upgrade
    credits = user.get("credits", 0)
    if credits >= 250 and credits < 500:
        out.append({"kind": "reward_ready", "title": "Food voucher unlocked", "subtitle": f"You have {credits} CR — redeem a 250 CR food voucher.", "item": {"reward_id": "food_voucher"}})
    elif credits >= 500:
        out.append({"kind": "reward_ready", "title": "Lounge access unlocked", "subtitle": f"You have {credits} CR — redeem 4h lounge for 500 CR.", "item": {"reward_id": "lounge_4h"}})

    # 4. Fallback for new users: cheapest train
    if not out:
        cheap = min((c for c in catalog_items if c["mode"] == "train"), key=lambda c: c.get("price", 999999), default=None)
        if cheap:
            out.append({
                "kind": "newcomer",
                "title": "Start with a popular route",
                "subtitle": f"{cheap['name']} · ₹{cheap.get('price',0)}",
                "item": cheap,
            })

    return out[:3]


# ---------- Push Notifications ----------
@api.post("/register-push", status_code=201)
async def register_push(body: RegisterPushBody):
    resp = await _push_client.post("/api/v1/push/users/register", json=body.model_dump())
    if resp.status_code == 401:
        raise HTTPException(500, "EMERGENT_PUSH_KEY missing or invalid")
    if resp.status_code >= 500:
        raise HTTPException(502, "Push provider unavailable")
    resp.raise_for_status()
    return {"status": "registered"}


# ---------- Health ----------
@api.get("/")
async def root():
    return {"name": "NeuRavel API", "status": "online"}


# ---------- Seeder ----------
async def seed():
    if await db.catalog.count_documents({}) > 0:
        return
    log.info("Seeding catalog & alerts...")
    trains = [
        {"mode": "train", "name": "Rajdhani Express", "code": "12301", "origin": "New Delhi", "destination": "Howrah", "depart_at": "16:55", "duration": "17h", "price": 1450, "platform": "P-04", "class": "AC 2-Tier"},
        {"mode": "train", "name": "Shatabdi Express", "code": "12002", "origin": "New Delhi", "destination": "Bhopal", "depart_at": "06:00", "duration": "8h", "price": 980, "platform": "P-01", "class": "Chair Car"},
        {"mode": "train", "name": "Vande Bharat", "code": "22436", "origin": "New Delhi", "destination": "Varanasi", "depart_at": "06:00", "duration": "8h 5m", "price": 1755, "platform": "P-02", "class": "Executive"},
        {"mode": "train", "name": "Duronto Express", "code": "12259", "origin": "Sealdah", "destination": "New Delhi", "depart_at": "20:05", "duration": "17h 25m", "price": 1320, "platform": "P-07", "class": "AC 3-Tier"},
    ]
    flights = [
        {"mode": "flight", "name": "IndiGo 6E-2034", "origin": "DEL", "destination": "BOM", "depart_at": "08:25", "duration": "2h 10m", "price": 4250, "aircraft": "A320neo"},
        {"mode": "flight", "name": "Air India AI-805", "origin": "DEL", "destination": "BLR", "depart_at": "12:00", "duration": "2h 45m", "price": 5800, "aircraft": "B787"},
        {"mode": "flight", "name": "Vistara UK-995", "origin": "BOM", "destination": "GOI", "depart_at": "10:30", "duration": "1h 5m", "price": 3450, "aircraft": "A320"},
    ]
    cabs = [
        {"mode": "cab", "name": "NeuroCab Sedan", "origin": "Hub Terminal", "destination": "Anywhere ≤25km", "depart_at": "NOW", "duration": "30m", "price": 380, "vehicle": "Honda City"},
        {"mode": "cab", "name": "NeuroCab Premium SUV", "origin": "Hub Terminal", "destination": "Anywhere ≤25km", "depart_at": "NOW", "duration": "30m", "price": 620, "vehicle": "Innova"},
        {"mode": "cab", "name": "NeuroCab Auto", "origin": "Hub Terminal", "destination": "Anywhere ≤8km", "depart_at": "NOW", "duration": "20m", "price": 120, "vehicle": "Bajaj RE"},
    ]
    lounges = [
        {"mode": "lounge", "name": "Zenith Pod-Alpha", "tier_label": "PREMIUM", "origin": "Neo-Tokyo Terminal", "destination": "Floor 2 / North Wing", "depart_at": "30 MIN", "duration": "30m", "price": 450, "occupancy": 60, "perks": ["6G Wi-Fi", "Oxygen Therapy", "Noise Cancelled"]},
        {"mode": "lounge", "name": "Nova Executive Suite", "tier_label": "ULTRA", "origin": "Neo-Tokyo Terminal", "destination": "Floor 3 / East Wing", "depart_at": "30 MIN", "duration": "30m", "price": 1200, "occupancy": 15, "perks": ["Bar Service", "Console", "Team Room"]},
        {"mode": "lounge", "name": "Core Hub Bench", "tier_label": "STANDARD", "origin": "Hub Central", "destination": "Floor 1", "depart_at": "30 MIN", "duration": "30m", "price": 120, "occupancy": 85, "perks": ["Power Outlet", "Seating"]},
    ]
    passes = [
        {"mode": "pass", "name": "Daily Commuter Pass", "origin": "All Zones", "destination": "24h validity", "depart_at": "TODAY", "duration": "24h", "price": 250},
        {"mode": "pass", "name": "Monthly Unlimited", "origin": "All Zones A-D", "destination": "30 days validity", "depart_at": "MONTHLY", "duration": "30d", "price": 2400},
        {"mode": "pass", "name": "Weekly Rapid", "origin": "Zone A-B", "destination": "7 days validity", "depart_at": "WEEKLY", "duration": "7d", "price": 750},
    ]
    all_items = []
    for arr in (trains, flights, cabs, lounges, passes):
        for it in arr:
            it["id"] = str(uuid.uuid4())
            all_items.append(it)
    await db.catalog.insert_many(all_items)

    await db.alerts.insert_many([
        {"id": str(uuid.uuid4()), "kind": "info", "title": "Train 12301 - 5 min delay", "body": "Congestion at Sector 7 Transfer Point", "created_at": now_iso()},
        {"id": str(uuid.uuid4()), "kind": "success", "title": "Platform 4 Gate Restored", "body": "All ticket types now accepted at Alpha Station", "created_at": now_iso()},
        {"id": str(uuid.uuid4()), "kind": "warning", "title": "Line B: 5 min delay", "body": "Signal issue - resolution in progress", "created_at": now_iso()},
    ])
    await db.arrivals.insert_many([
        {"id": "a1", "line": "RED 4", "destination": "Central Plaza", "arrival": "12:04", "status": "ON TIME"},
        {"id": "a2", "line": "BLU 1", "destination": "Airport Express", "arrival": "12:08", "status": "DELAYED"},
        {"id": "a3", "line": "EXP 7", "destination": "Suburban North", "arrival": "12:15", "status": "ON TIME"},
        {"id": "a4", "line": "GRN 2", "destination": "Green Valley", "arrival": "12:22", "status": "CANCELED"},
        {"id": "a5", "line": "VDB 22", "destination": "Varanasi Jn", "arrival": "12:35", "status": "ON TIME"},
    ])
    log.info("Seed complete: %d catalog items", len(all_items))


@app.on_event("startup")
async def startup():
    await db.users.create_index("email", unique=True)
    await db.proposals.create_index("user_id")
    await db.proposals.create_index("dedup_key")
    await seed()
    asyncio.create_task(_proposal_loop())


# ---------- Background Polling Agent ----------
PROPOSAL_INTERVAL_SEC = 90
PROPOSAL_TTL_MIN = 30


async def _generate_proposals_for_user(user: dict) -> int:
    uid = user["id"]
    past = await db.bookings.find({"user_id": uid}, {"_id": 0}).sort("created_at", -1).to_list(50)
    if not past:
        return 0
    catalog_items = await db.catalog.find({}, {"_id": 0}).to_list(200)
    proposals: list[dict] = []

    train_bookings = [b for b in past if b["mode"] == "train"]
    if train_bookings:
        last = train_bookings[0]["item_snapshot"]
        cands = [c for c in catalog_items if c["mode"] == "train" and c.get("destination") == last.get("destination")]
        if cands:
            it = cands[0]
            surge = int(it["price"] * 1.3)
            proposals.append({
                "id": str(uuid.uuid4()),
                "user_id": uid,
                "kind": "tatkal_window",
                "title": f"⚡ Tatkal window open: {it['name']}",
                "subtitle": f"{it.get('origin')} → {it.get('destination')} · 4h window · ₹{surge} (surge)",
                "action": {"type": "book", "mode": "train", "item_id": it["id"], "name": it["name"], "price": surge},
                "dedup_key": f"{uid}|tatkal|{it['id']}",
                "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=PROPOSAL_TTL_MIN)).isoformat(),
                "created_at": now_iso(),
            })

    if len(train_bookings) >= 1:
        lounges = [c for c in catalog_items if c["mode"] == "lounge"]
        if lounges:
            it = min(lounges, key=lambda c: c.get("price", 999999))
            proposals.append({
                "id": str(uuid.uuid4()),
                "user_id": uid,
                "kind": "lounge_upgrade",
                "title": "☕ Recharge before your next train",
                "subtitle": f"{it['name']} · ₹{it['price']} · 30m",
                "action": {"type": "book", "mode": "lounge", "item_id": it["id"], "name": it["name"], "price": it["price"]},
                "dedup_key": f"{uid}|lounge|{it['id']}",
                "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=PROPOSAL_TTL_MIN)).isoformat(),
                "created_at": now_iso(),
            })

    flight_bookings = [b for b in past if b["mode"] == "flight"]
    if flight_bookings:
        flights = [c for c in catalog_items if c["mode"] == "flight"]
        if flights:
            it = min(flights, key=lambda c: c.get("price", 999999))
            proposals.append({
                "id": str(uuid.uuid4()),
                "user_id": uid,
                "kind": "off_peak_flight",
                "title": "✈️ Off-peak flight deal",
                "subtitle": f"{it['name']} · {it.get('origin')}→{it.get('destination')} · ₹{it['price']}",
                "action": {"type": "book", "mode": "flight", "item_id": it["id"], "name": it["name"], "price": it["price"]},
                "dedup_key": f"{uid}|flight_deal|{it['id']}",
                "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=PROPOSAL_TTL_MIN)).isoformat(),
                "created_at": now_iso(),
            })

    inserted = 0
    for p in proposals:
        exists = await db.proposals.find_one({"dedup_key": p["dedup_key"]}, {"_id": 0})
        if not exists:
            await db.proposals.insert_one(p)
            inserted += 1
            # Fire push notification (non-blocking)
            try:
                await send_push(
                    recipients=[uid],
                    data={
                        "title": p["title"],
                        "message": p["subtitle"],
                        "action_url": "/(tabs)",
                    },
                    idempotency_key=p["dedup_key"],
                )
            except Exception as e:
                log.warning("Push notification failed (non-blocking): %s", e)
    return inserted


async def _proposal_loop():
    log.info("Proposal agent: started (interval=%ss)", PROPOSAL_INTERVAL_SEC)
    await asyncio.sleep(5)
    while True:
        try:
            users = await db.users.find({}, {"_id": 0}).to_list(1000)
            total = 0
            for u in users:
                total += await _generate_proposals_for_user(u)
            now = datetime.now(timezone.utc).isoformat()
            await db.proposals.delete_many({"expires_at": {"$lt": now}, "status": {"$ne": "accepted"}})
            if total:
                log.info("Proposal agent: created %d new proposals", total)
        except Exception:
            log.exception("Proposal agent loop error")
        await asyncio.sleep(PROPOSAL_INTERVAL_SEC)


@api.get("/proposals")
async def list_proposals(user=Depends(get_current_user)):
    now = datetime.now(timezone.utc).isoformat()
    items = await db.proposals.find(
        {"user_id": user["id"], "expires_at": {"$gte": now}, "status": {"$ne": "dismissed"}},
        {"_id": 0},
    ).sort("created_at", -1).to_list(20)
    return items


@api.post("/proposals/seed")
async def proposals_seed(user=Depends(get_current_user)):
    n = await _generate_proposals_for_user(user)
    return {"created": n}


@api.post("/proposals/{pid}/dismiss")
async def dismiss_proposal(pid: str, user=Depends(get_current_user)):
    r = await db.proposals.update_one(
        {"id": pid, "user_id": user["id"]},
        {"$set": {"status": "dismissed", "dismissed_at": now_iso()}},
    )
    if r.matched_count == 0:
        raise HTTPException(status_code=404, detail="Proposal not found")
    return {"ok": True}


@api.post("/proposals/{pid}/accept")
async def accept_proposal(pid: str, user=Depends(get_current_user)):
    p = await db.proposals.find_one({"id": pid, "user_id": user["id"]}, {"_id": 0})
    if not p:
        raise HTTPException(status_code=404, detail="Proposal not found")
    act = p.get("action", {})
    if act.get("type") != "book" or not act.get("item_id") or not act.get("mode"):
        raise HTTPException(status_code=400, detail="Unsupported proposal action")
    item = await db.catalog.find_one({"id": act["item_id"], "mode": act["mode"]}, {"_id": 0})
    if not item:
        raise HTTPException(status_code=404, detail="Item not in catalog")
    base = float(item.get("price", 0))
    earned = int(base / 10)
    bid = str(uuid.uuid4())
    booking = {
        "id": bid,
        "user_id": user["id"],
        "mode": act["mode"],
        "item_id": act["item_id"],
        "item_snapshot": {
            "name": item.get("name"),
            "origin": item.get("origin"),
            "destination": item.get("destination"),
            "depart_at": item.get("depart_at"),
            "duration": item.get("duration"),
        },
        "passengers": 1,
        "amount": base,
        "credits_earned": earned,
        "status": "CONFIRMED",
        "hold_until": (datetime.now(timezone.utc) + timedelta(minutes=30)).isoformat(),
        "qr_code": f"NR-{bid[:8].upper()}",
        "confirmed_at": now_iso(),
        "created_at": now_iso(),
        "source": "agent_proposal",
    }
    await db.bookings.insert_one(booking)
    await db.users.update_one({"id": user["id"]}, {"$inc": {"credits": earned}})
    await db.proposals.update_one({"id": p["id"]}, {"$set": {"status": "accepted", "accepted_at": now_iso()}})
    booking.pop("_id", None)
    return {"ok": True, "booking": booking}


@app.on_event("shutdown")
async def shutdown():
    client.close()


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
