#!/usr/bin/env python3
"""Seed a coherent demo dataset into the configured Supabase project.

Creates demo farmer/buyer accounts (plus an unverified second farmer for
the admin KYC queue) with listings, orders at every stage, a dispatched
delivery with GPS pings for the live tracker, escrow transactions, an
open dispute, supply pools, forward bookings with escrow, price insights,
credit scores and notifications. Also removes leftover `tmp-*` test
accounts from earlier manual testing.

Idempotent: re-running first deletes the previous demo dataset (matched
by demo emails), then recreates it.

Usage (repo root):  backend\\venv\\Scripts\\python.exe scripts\\seed_demo_data.py
Credentials printed at the end; rotate/change them before any real use.
"""
import os
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
os.chdir(os.path.join(os.path.dirname(__file__), "..", "backend"))

from app.core.config import get_settings  # noqa: E402
from supabase import create_client  # noqa: E402

NOW = datetime.now(timezone.utc)
DEMO_ACCOUNTS = [
    ("demo.farmer@agrimart.in", "DemoFarmer123!", "farmer", "Ramesh Gowda (Demo)"),
    ("demo.farmer2@agrimart.in", "DemoFarmer123!", "farmer", "Lakshmi Devi (Demo)"),
    ("demo.buyer@agrimart.in", "DemoBuyer123!", "buyer", "Metro Retail Mart (Demo)"),
]


def ins(client, table, row):
    result = client.table(table).insert(row).select().execute()
    return result.data[0]


def delete_rows(client, table, column, values):
    if not values:
        return
    client.table(table).delete().in_(column, list(values)).execute()


def main() -> int:
    settings = get_settings()
    client = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_KEY)

    # --- cleanup: previous demo seed + tmp-* test accounts -----------------
    auth_users = client.auth.admin.list_users()
    auth_users = getattr(auth_users, "users", auth_users) or []
    demo_ids = []
    temp_ids = []
    for user in auth_users:
        email = getattr(user, "email", "") or ""
        if email in {e for e, *_ in DEMO_ACCOUNTS}:
            demo_ids.append(user.id)
        elif email.startswith("tmp-") and email.endswith("@agrimart.in"):
            temp_ids.append(user.id)

    def purge_user_data(user_ids):
        if not user_ids:
            return
        orders = client.table("orders").select("id").in_("farmer_id", user_ids).execute().data or []
        orders += client.table("orders").select("id").in_("buyer_id", user_ids).execute().data or []
        order_ids = [o["id"] for o in orders]
        listings = client.table("produce_listings").select("id").in_("farmer_id", user_ids).execute().data or []
        listing_ids = [l["id"] for l in listings]
        bookings = client.table("forward_bookings").select("id").in_("buyer_id", user_ids).execute().data or []
        bookings += client.table("forward_bookings").select("id").in_("farmer_id", user_ids).execute().data or []
        booking_ids = [b["id"] for b in bookings]
        transports = []
        if order_ids:
            transports = client.table("transports").select("id").in_("order_id", order_ids).execute().data or []
        delete_rows(client, "disputes", "order_id", order_ids)
        delete_rows(client, "transport_locations", "transport_id", [t["id"] for t in transports])
        delete_rows(client, "transports", "order_id", order_ids)
        delete_rows(client, "transactions", "order_id", order_ids)
        delete_rows(client, "pooled_contributions", "listing_id", listing_ids)
        delete_rows(client, "forward_booking_escrow", "booking_id", booking_ids)
        delete_rows(client, "forward_bookings", "buyer_id", user_ids)
        delete_rows(client, "forward_bookings", "farmer_id", user_ids)
        delete_rows(client, "orders", "farmer_id", user_ids)
        delete_rows(client, "orders", "buyer_id", user_ids)
        delete_rows(client, "pool_members", "farmer_id", user_ids)
        delete_rows(client, "pooled_listings", "created_by", user_ids)
        delete_rows(client, "produce_listings", "farmer_id", user_ids)
        delete_rows(client, "listing_messages", "farmer_id", user_ids)
        delete_rows(client, "listing_messages", "buyer_id", user_ids)
        delete_rows(client, "notifications", "recipient", user_ids)
        delete_rows(client, "credit_scores", "user_id", user_ids)
        delete_rows(client, "kyc_documents", "user_id", user_ids)
        try:
            delete_rows(client, "price_alerts", "user_id", user_ids)
        except Exception:
            pass  # migration not applied yet
        delete_rows(client, "farmers", "farmer_id", user_ids)
        delete_rows(client, "buyers", "buyer_id", user_ids)
        delete_rows(client, "users", "id", user_ids)

    purge_user_data(demo_ids)
    purge_user_data(temp_ids)
    # Orphan farmer profiles from deleted test accounts (name-based sweep).
    try:
        client.table("farmers").delete().ilike("full_name", "Temp%").execute()
    except Exception:
        pass
    for user_id in demo_ids + temp_ids:
        try:
            client.auth.admin.delete_user(user_id)
        except Exception:
            pass

    # --- demo accounts -------------------------------------------------------
    users = {}
    for email, password, role, full_name in DEMO_ACCOUNTS:
        created = client.auth.admin.create_user({
            "email": email, "password": password, "email_confirm": True,
            "user_metadata": {"role": role, "full_name": full_name},
        })
        user_id = created.user.id
        client.table("users").upsert(
            {"id": user_id, "email": email, "phone": None, "role": role}, on_conflict="id"
        ).execute()
        users[email] = user_id

    farmer1 = users["demo.farmer@agrimart.in"]
    farmer2 = users["demo.farmer2@agrimart.in"]
    buyer = users["demo.buyer@agrimart.in"]

    # Upsert (not insert): a DB trigger may auto-create the profile row
    # when the users row is inserted, which would collide with insert.
    client.table("farmers").upsert({
        "farmer_id": farmer1, "full_name": "Ramesh Gowda (Demo)", "district": "Kolar",
        "land_size": 12, "is_verified": True, "trust_score": 92, "phone": "+919845022190",
    }, on_conflict="farmer_id").execute()
    client.table("farmers").upsert({
        "farmer_id": farmer2, "full_name": "Lakshmi Devi (Demo)", "district": "Mandya",
        "land_size": 4, "is_verified": False, "trust_score": 61, "phone": "+919900044812",
    }, on_conflict="farmer_id").execute()
    client.table("buyers").upsert({
        "buyer_id": buyer, "full_name": "Metro Retail Mart (Demo)", "buyer_type": "Wholesaler",
        "biz_name": "Metro Retail Mart Pvt Ltd", "gstin": "29ABCDE1234F1Z5",
        "address": "Bengaluru Urban, Karnataka", "is_verified": True, "trust_score": 88,
    }, on_conflict="buyer_id").execute()

    # --- listings ------------------------------------------------------------
    def listing(farmer, crop, qty, price, district, grade="A", pooling=False, threshold=None, active=True, reserved=0):
        return ins(client, "produce_listings", {
            "farmer_id": farmer, "crop_type": crop, "qty_avail": qty, "qty_reserved": reserved,
            "price": price, "district": district, "ai_grade": grade,
            "pooling_enabled": pooling, "pooling_threshold": threshold, "is_active": active,
        })

    l_tomato = listing(farmer1, "Tomato", 450, 24, "Kolar", pooling=True, threshold=100, reserved=120)
    l_onion = listing(farmer1, "Onion", 800, 29, "Kolar", reserved=200)
    l_potato = listing(farmer1, "Potato", 600, 21, "Mandya")
    l_rice = listing(farmer1, "Rice", 1500, 44, "Mandya", pooling=True, threshold=1000)
    l_wheat = listing(farmer1, "Wheat", 900, 27, "Bangalore Urban")
    l_banana = listing(farmer1, "Banana", 300, 38, "Kolar", active=False)
    l_ragi = listing(farmer2, "Ragi", 300, 36, "Mysore")
    l_chilli = listing(farmer2, "Chilli", 120, 85, "Kolar", grade="B")

    # --- orders + escrow + transport -----------------------------------------
    def order(listing_row, status, qty, created_days_ago, farmer=farmer1, buyer_id=None):
        return ins(client, "orders", {
            "buyer_id": buyer_id or buyer, "farmer_id": farmer, "listing_id": listing_row["id"],
            "qty": qty,
            "total_amt": qty * listing_row["price"],
            "status": status, "is_pooled": bool(listing_row.get("pooling_enabled")),
            "created_at": (NOW - timedelta(days=created_days_ago)).isoformat(),
            "updated_at": NOW.isoformat(),
        })

    def txn(order_row, status):
        # A DB trigger auto-creates the escrow row on order insert
        # (unique order_id), so update that row instead of inserting.
        existing = client.table("transactions").select("*").eq("order_id", order_row["id"]).limit(1).execute().data
        fields = {
            "amount": order_row["total_amt"], "currency": "INR", "status": status,
            "updated_at": NOW.isoformat(),
            "paid_at": order_row["created_at"] if status != "Locked" else None,
        }
        if existing:
            return client.table("transactions").update(fields).eq("id", existing[0]["id"]).select().execute().data[0]
        return ins(client, "transactions", {"order_id": order_row["id"], "created_at": order_row["created_at"], **fields})

    o_completed = order(l_tomato, "Completed", 120, 6)
    txn(o_completed, "Released")
    o_dispatched = order(l_onion, "Dispatched", 200, 0.2)
    txn(o_dispatched, "Locked")
    o_accepted = order(l_rice, "Accepted", 500, 1)
    txn(o_accepted, "Locked")
    o_pending = order(l_potato, "Pending", 100, 0.08)
    o_disputed = order(l_tomato, "Disputed", 50, 3)
    txn(o_disputed, "Locked")
    o_completed2 = order(l_wheat, "Completed", 200, 10)
    txn(o_completed2, "Released")

    # Live delivery for the dispatched onion order: Kolar -> Bengaluru pings.
    transport = ins(client, "transports", {
        "order_id": o_dispatched["id"], "driver": "Manjunath R", "driver_phone": "+919845011122",
        "plate_num": "KA-07-AG-4192", "dispatch": (NOW - timedelta(hours=2)).isoformat(),
        "origin": "Kolar Mandi", "destination": "Bengaluru Urban",
        "current_lat": 13.02, "current_lng": 77.85, "last_location_at": NOW.isoformat(),
    })
    route = [(13.1362, 78.1291), (13.10, 78.02), (13.05, 77.9), (13.02, 77.85), (12.99, 77.72), (12.9716, 77.5946)]
    for idx, (lat, lng) in enumerate(route[:-1]):
        ins(client, "transport_locations", {
            "transport_id": transport["id"], "lat": lat, "lng": lng,
            "speed_kmh": 38 + idx * 2, "source": "driver_app", "recorded_by": farmer1,
            "recorded_at": (NOW - timedelta(minutes=(len(route) - 2 - idx) * 24)).isoformat(),
        })
    ins(client, "transport_locations", {
        "transport_id": transport["id"], "lat": route[-2][0], "lng": route[-2][1],
        "speed_kmh": 44, "source": "driver_app", "recorded_by": farmer1,
        "recorded_at": NOW.isoformat(),
    })

    # --- dispute ---------------------------------------------------------------
    ins(client, "disputes", {
        "order_id": o_disputed["id"], "raised_by": buyer,
        "reason": "20% of tomatoes arrived bruised — quality mismatch against Grade A promise.",
        "evidence_urls": ["https://example.com/crate-inspection.jpg"],
        "status": "Open", "created_at": (NOW - timedelta(days=2)).isoformat(),
    })

    # --- pools -----------------------------------------------------------------
    pool = ins(client, "pooled_listings", {
        "crop_type": "Onion", "quantity": 500, "unit": "kg", "target_price": 29,
        "status": "open", "created_by": farmer1,
    })
    ins(client, "pool_members", {"pool_id": pool["id"], "farmer_id": farmer1, "committed_quantity": 300})
    ins(client, "pool_members", {"pool_id": pool["id"], "farmer_id": farmer2, "committed_quantity": 200})
    ins(client, "pooled_contributions", {"listing_id": l_tomato["id"], "buyer_id": buyer, "quantity": 120})
    ins(client, "pooled_contributions", {"listing_id": l_rice["id"], "buyer_id": buyer, "quantity": 250})

    # --- forward bookings + escrow --------------------------------------------
    def booking(crop, qty, price, status, farmer=None, days_ago=2):
        return ins(client, "forward_bookings", {
            "buyer_id": buyer, "farmer_id": farmer, "crop_type": crop, "quantity": qty,
            "unit": "kg", "price_per_unit": price, "listing_id": None, "status": status,
            "created_at": (NOW - timedelta(days=days_ago)).isoformat(),
            "updated_at": NOW.isoformat(),
        })

    booking("Ragi", 400, 36, "requested", farmer=farmer2, days_ago=1)
    fb_accepted = booking("Tomato", 300, 25, "accepted", farmer=farmer1, days_ago=3)
    ins(client, "forward_booking_escrow", {"booking_id": fb_accepted["id"], "amount": 7500, "status": "Locked"})
    fb_done = booking("Onion", 200, 28, "fulfilled", farmer=farmer1, days_ago=8)
    ins(client, "forward_booking_escrow", {"booking_id": fb_done["id"], "amount": 5600, "status": "Released"})

    # --- second live delivery (Rice, Mandya -> Bengaluru) ----------------------
    o_dispatched2 = order(l_rice, "Dispatched", 250, 0.3)
    txn(o_dispatched2, "Locked")
    route2 = [(12.5218, 76.8951), (12.70, 77.15), (12.85, 77.40)]
    transport2 = ins(client, "transports", {
        "order_id": o_dispatched2["id"], "driver": "Suresh P", "driver_phone": "+919900044812",
        "plate_num": "KA-05-MN-2210", "dispatch": (NOW - timedelta(hours=5)).isoformat(),
        "origin": "Mandya", "destination": "Bengaluru Urban",
        "current_lat": route2[-1][0], "current_lng": route2[-1][1], "last_location_at": NOW.isoformat(),
    })
    for idx, (lat, lng) in enumerate(route2):
        ins(client, "transport_locations", {
            "transport_id": transport2["id"], "lat": lat, "lng": lng,
            "speed_kmh": 35 + idx * 3, "source": "driver_app", "recorded_by": farmer1,
            "recorded_at": (NOW - timedelta(minutes=(len(route2) - 1 - idx) * 40)).isoformat(),
        })

    # --- resolved dispute + cancelled order -------------------------------------
    ins(client, "disputes", {
        "order_id": o_completed["id"], "raised_by": buyer,
        "reason": "Delivery arrived a day late; produce quality was fine on inspection.",
        "evidence_urls": [], "status": "Resolved", "resolution": "Released to Farmer",
        "resolved_at": (NOW - timedelta(days=2)).isoformat(),
        "created_at": (NOW - timedelta(days=4)).isoformat(),
    })
    order(l_potato, "Cancelled", 50, 1)

    # --- listings for the existing verified real farmer (Abhay Hosagadde) -------
    try:
        real_farmer = client.table("farmers").select("farmer_id").eq("full_name", "Abhay Hosagadde").limit(1).execute().data
        if real_farmer:
            listing(real_farmer[0]["farmer_id"], "Tomato", 200, 26, "Bangalore Urban")
            listing(real_farmer[0]["farmer_id"], "Onion", 400, 30, "Bangalore Urban", reserved=40)
    except Exception:
        pass

    # --- buyer <-> farmer messages on the Tomato listing ----------------------
    # The DB trigger resolves sender identity from auth.uid(), so messages
    # must be inserted through each sender's own signed-in client (the
    # service role has no auth.uid() and is rejected by design).
    sender_clients = {}
    for email, password, uid in [
        ("demo.buyer@agrimart.in", "DemoBuyer123!", buyer),
        ("demo.farmer@agrimart.in", "DemoFarmer123!", farmer1),
    ]:
        sender_client = create_client(settings.SUPABASE_URL, settings.SUPABASE_ANON_KEY)
        sender_client.auth.sign_in_with_password({"email": email, "password": password})
        sender_clients[uid] = sender_client
    for sender, body in [
        (buyer, "Hi, is this Grade A tomato available for 120 kg today?"),
        (farmer1, "Yes, freshly harvested Grade A. I can dispatch today itself."),
        (buyer, "Great, I have placed the order already. Please pack firm crates."),
    ]:
        sender_clients[sender].table("listing_messages").insert({
            "listing_id": l_tomato["id"], "buyer_id": buyer, "body": body,
        }).execute()

    # --- second pool (Rice) + extra contribution --------------------------------
    pool2 = ins(client, "pooled_listings", {
        "crop_type": "Rice", "quantity": 1000, "unit": "kg", "target_price": 44,
        "status": "open", "created_by": farmer1,
    })
    ins(client, "pool_members", {"pool_id": pool2["id"], "farmer_id": farmer1, "committed_quantity": 600})
    ins(client, "pool_members", {"pool_id": pool2["id"], "farmer_id": farmer2, "committed_quantity": 400})
    ins(client, "pooled_contributions", {"listing_id": l_onion["id"], "buyer_id": buyer, "quantity": 100})

    # --- more forward bookings: rejected + open unassigned -----------------------
    booking("Groundnut", 500, 55, "requested", farmer=None, days_ago=0)
    fb_rejected = booking("Ragi", 250, 34, "rejected", farmer=farmer2, days_ago=4)

    # --- farmer2 thin-file credit + buyer KYC + extra notifications -------------
    ins(client, "credit_scores", {
        "user_id": farmer2, "role": "farmer", "score": 545, "grade": "THIN",
        "credit_limit_inr": 15000, "reason_codes": ["THIN_FILE", "KYC_NOT_VERIFIED"],
        "factors": {
            "trust_score": 61, "completed_orders": 0, "cancelled_orders": 0,
            "disputed_orders": 0, "total_volume_inr": 0, "account_age_days": 12,
            "failed_payments": 0, "is_verified": False,
            "points": {"trust": 30, "completions": 0, "volume": 0, "account_age": 5,
                       "verified": 0, "cancellations": 0, "disputes": 0, "failed_payments": 0},
        },
        "computed_at": NOW.isoformat(),
        "expires_at": (NOW + timedelta(days=90)).isoformat(),
    })
    ins(client, "kyc_documents", {
        "user_id": buyer, "document_type": "gstin",
        "reference": "29ABCDE1234F1Z5", "status": "pending",
        "created_at": (NOW - timedelta(hours=6)).isoformat(),
    })

    # --- price insights cache ---------------------------------------------------
    insights = [
        ("Tomato", "Kolar", 24, 20, 29), ("Onion", "Kolar", 29, 25, 34),
        ("Potato", "Mandya", 21, 18, 25), ("Rice", "Mandya", 44, 39, 50),
        ("Wheat", "Bangalore Urban", 27, 24, 31), ("Tomato", "Bangalore Urban", 26, 22, 31),
    ]
    for crop, district, median, low, high in insights:
        try:
            client.table("price_insights_cache").delete().eq("crop_type", crop).eq("district", district).execute()
        except Exception:
            pass
        ins(client, "price_insights_cache", {
            "crop_type": crop, "district": district, "median_price": median,
            "min_price": low, "max_price": high, "computed_at": NOW.isoformat(),
        })

    # --- credit scores ----------------------------------------------------------
    def credit(user_id, role, score, grade, limit_inr, trust, completed, volume):
        ins(client, "credit_scores", {
            "user_id": user_id, "role": role, "score": score, "grade": grade,
            "credit_limit_inr": limit_inr, "reason_codes": [],
            "factors": {
                "trust_score": trust, "completed_orders": completed, "cancelled_orders": 0,
                "disputed_orders": 1 if role == "farmer" else 0, "total_volume_inr": volume,
                "account_age_days": 210, "failed_payments": 0, "is_verified": True,
                "points": {"trust": trust, "completions": 120, "volume": 80, "account_age": 60,
                           "verified": 40, "cancellations": 0, "disputes": -10, "failed_payments": 0},
            },
            "computed_at": NOW.isoformat(),
            "expires_at": (NOW + timedelta(days=90)).isoformat(),
        })

    credit(farmer1, "farmer", 762, "A", 250000, 92, 14, 46800)
    credit(buyer, "buyer", 705, "B", 100000, 88, 9, 31500)

    # --- KYC documents ------------------------------------------------------------
    ins(client, "kyc_documents", {
        "user_id": farmer1, "document_type": "farmer_credentials",
        "reference": "land:pahani|survey:104/2|acres:12|id:aadhaar-4821|crop:Tomato|season:kharif|qty_kg:8000|tier:large|yield_kg_per_acre:666.7",
        "status": "verified", "review_reason": "Demo seed — verified",
        "reviewed_by": farmer1, "reviewed_at": NOW.isoformat(),
        "created_at": (NOW - timedelta(days=20)).isoformat(),
    })
    ins(client, "kyc_documents", {
        "user_id": farmer2, "document_type": "farmer_credentials",
        "reference": "land:khata|survey:77/1|acres:4|id:pan-9F2K|crop:Ragi|season:kharif|qty_kg:3000|tier:medium|yield_kg_per_acre:750",
        "status": "pending", "created_at": (NOW - timedelta(days=1)).isoformat(),
    })

    # --- notifications --------------------------------------------------------------
    def notify(recipient, title, body, link, read=False, days_ago=0):
        ins(client, "notifications", {
            "recipient": recipient, "title": title, "body": body, "type": "order",
            "link": link, "read": read, "created_at": (NOW - timedelta(days=days_ago)).isoformat(),
        })

    notify(farmer1, "Order dispatched", f"Onion order {str(o_dispatched['id'])[:8]} is in transit.", "/farmer/track-delivery")
    notify(farmer1, "Escrow released", "₹2,880 released for your completed Tomato order.", "/farmer/wallet", read=True, days_ago=5)
    notify(buyer, "Delivery in transit", "Your Onion shipment is on the way — track it live.", "/buyer/track-delivery")
    notify(buyer, "Dispute opened", "Your dispute on the Tomato order is under review.", "/buyer/orders/track/" + o_disputed["id"], days_ago=2)
    notify(farmer2, "KYC documents received", "Your farm credentials are in the verification queue.", "/farmer/profile")
    notify(buyer, "Pool contribution confirmed", "Your Rice pool contribution of 250 kg has been recorded.", "/buyer/market", read=True, days_ago=2)

    # --- price alert (only if migration applied) -------------------------------------
    try:
        ins(client, "price_alerts", {
            "user_id": buyer, "crop_type": "Tomato", "district": "Kolar",
            "target_price": 22, "is_active": True,
        })
        print("price alert seeded (table exists)")
    except Exception:
        print("price_alerts table not present yet — run migration 20270117000003 to enable durable alerts")

    print("\nDemo seed complete.")
    print("  Farmer (verified)   demo.farmer@agrimart.in / DemoFarmer123!")
    print("  Farmer2 (unverified) demo.farmer2@agrimart.in / DemoFarmer123!")
    print("  Buyer               demo.buyer@agrimart.in / DemoBuyer123!")
    print("  Inventory: 8 demo listings (+2 for the existing verified farmer) · Orders: 8 across all statuses")
    print("  Live deliveries: Onion (Kolar->Bengaluru) + Rice (Mandya->Bengaluru) with GPS pings")
    print("  Also: open + resolved disputes, 2 pools, 5 forward bookings, messages thread, price insights, credit scores, KYC queue (2 pending)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
