"""Demo data: stations, fleet, prices, staff and months of fake ride history, made through the real service functions.

Run with `python -m app.seed` on an empty database. Every user is fake; passwords are printed at the end.
"""

import math
import random
from datetime import datetime, time, timedelta

from app import db
from app.analytics import rollups
from app.catalog import service as catalog
from app.auth.security import hash_password
from app.bookings import service as bookings
from app.bookings.states import get_booking, transition
from app.errors import Problem
from app.payments import service as payments
from app.timeutil import IST, utcnow

STATIONS = [  # name, address, lat, lng, opens, closes
    ("Morabadi Ground", "Morabadi Ground, east gate", 23.3975, 85.3290, "06:00", "21:00"),
    ("Ranchi Lake", "Bada Talab west bank", 23.3717, 85.3209, "06:00", "21:00"),
    ("Kanke Dam", "Kanke Dam park gate, Kanke Road", 23.4172, 85.3105, "06:00", "19:00"),
    ("Firayalal Chowk", "Main Road, near Albert Ekka Chowk", 23.3631, 85.3236, "07:00", "21:00"),
    ("Ranchi Junction", "Ranchi railway station, Station Road", 23.3512, 85.3334, "05:00", "23:00"),
    ("Lalpur", "Lalpur Chowk, Circular Road", 23.3780, 85.3330, "06:00", "21:00"),
    ("Harmu", "Harmu Housing Colony market", 23.3640, 85.3020, "06:00", "21:00"),
    ("Doranda", "Doranda, near the Hinoo turning", 23.3420, 85.3220, "06:00", "21:00"),
    ("Birsa Munda Airport", "Airport Road, arrivals car park", 23.3143, 85.3217, "05:00", "23:00"),
    ("Bariatu", "Bariatu Road, opposite RIMS", 23.3858, 85.3437, "06:00", "21:00"),
    ("Kanta Toli", "Kanta Toli Chowk, near the bus stand", 23.3628, 85.3458, "06:00", "21:00"),
    ("Booty More", "Booty More, Ranchi-Patna Road", 23.4013, 85.3590, "06:00", "21:00"),
    ("Ratu Road", "Ratu Road, near Kathal More turning", 23.3842, 85.3170, "06:00", "21:00"),
    ("Argora", "Argora Chowk", 23.3486, 85.2976, "06:00", "21:00"),
]
# Model figures are approximate rental-desk numbers, not manufacturer specifications.
BIKE_TYPES = [
    {"slug": "activa-6g", "make": "Honda", "name": "Honda Activa 6G", "category": "scooter", "per_station": 2,
     "hourly_paise": 5000, "daily_cap_paise": 45000, "late_fee_per_hour_paise": 8000,
     "description": "India's everyday gearless scooter. Easy to ride, light in traffic, room for a bag under the seat.",
     "specs": {"engine": "110 cc, gearless", "fuel_tank": "about 5 L", "mileage": "about 50 km per litre",
               "licence": "two-wheeler (MCWG or MC without gear)", "helmets": "1 included, 2nd on request"},
     "colours": ["White", "Matte Grey", "Red", "Blue"]},
    {"slug": "jupiter-125", "make": "TVS", "name": "TVS Jupiter 125", "category": "scooter", "per_station": 1,
     "hourly_paise": 5500, "daily_cap_paise": 50000, "late_fee_per_hour_paise": 9000,
     "description": "A roomy 125 cc scooter with a big boot and a comfortable seat for two.",
     "specs": {"engine": "125 cc, gearless", "fuel_tank": "about 5 L", "mileage": "about 48 km per litre",
               "licence": "two-wheeler (MCWG or MC without gear)", "helmets": "1 included, 2nd on request"},
     "colours": ["Titanium Grey", "Blue", "Black"]},
    {"slug": "ather-450x", "make": "Ather", "name": "Ather 450X", "category": "electric", "per_station": 1,
     "hourly_paise": 7000, "daily_cap_paise": 65000, "late_fee_per_hour_paise": 11000,
     "description": "Quick, quiet electric scooter with a touchscreen dashboard and navigation.",
     "specs": {"motor": "electric, gearless", "range": "about 90 to 100 km per charge in the city",
               "charging": "about 5 hours on a home charger", "licence": "two-wheeler (MCWG or MC without gear)",
               "helmets": "1 included, 2nd on request"},
     "colours": ["Space Grey", "White", "Green"]},
    {"slug": "splendor-plus", "make": "Hero", "name": "Hero Splendor Plus", "category": "motorcycle", "per_station": 2,
     "hourly_paise": 4500, "daily_cap_paise": 40000, "late_fee_per_hour_paise": 7000,
     "description": "The reliable 100 cc commuter motorcycle: simple, light and very easy on fuel.",
     "specs": {"engine": "100 cc, 4-speed manual", "fuel_tank": "about 9 L", "mileage": "about 60 km per litre",
               "licence": "motorcycle with gear (MCWG)", "helmets": "1 included, 2nd on request"},
     "colours": ["Black and Red", "Black and Silver", "Blue"]},
    {"slug": "pulsar-150", "make": "Bajaj", "name": "Bajaj Pulsar 150", "category": "motorcycle", "per_station": 1,
     "hourly_paise": 6500, "daily_cap_paise": 60000, "late_fee_per_hour_paise": 10000,
     "description": "A sporty 150 cc motorcycle with enough power for highway rides out of Ranchi.",
     "specs": {"engine": "150 cc, 5-speed manual", "fuel_tank": "about 15 L", "mileage": "about 45 km per litre",
               "licence": "motorcycle with gear (MCWG)", "helmets": "1 included, 2nd on request"},
     "colours": ["Black", "Red", "Blue"]},
    {"slug": "classic-350", "make": "Royal Enfield", "name": "Royal Enfield Classic 350", "category": "cruiser",
     "per_station": 1, "hourly_paise": 12000, "daily_cap_paise": 110000, "late_fee_per_hour_paise": 18000,
     "description": "The classic 350 cc cruiser: relaxed, heavy and made for long rides to Patratu and the waterfalls.",
     "specs": {"engine": "350 cc, 5-speed manual", "fuel_tank": "about 13 L", "mileage": "about 35 km per litre",
               "weight": "about 195 kg", "licence": "motorcycle with gear (MCWG), age 21 or over",
               "helmets": "1 included, 2nd on request"},
     "colours": ["Black", "Maroon", "Gunmetal Grey", "Green"]},
]
PLATE_LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ"  # no I or O: they read as 1 and 0
NAMES = ("Aarav Oraon,Ananya Munda,Rohan Tirkey,Priya Kumari,Vikram Singh,Sneha Lakra,Arjun Mahto,Kavya Sinha,"
         "Rahul Ekka,Neha Kujur,Aditya Sahu,Pooja Toppo,Karan Gupta,Ritika Minz,Sahil Kerketta,Isha Verma,"
         "Manish Bara,Divya Horo,Nikhil Pandey,Shreya Xalxo,Amit Barla,Tanya Soren,Deepak Hembrom,Riya Mishra").split(",")
PASSWORDS = {"admin": "admin12345", "staff": "staff12345", "customer": "rider12345"}


def _user(conn, email: str, name: str, role: str, station_id: int | None = None, consent: bool = True) -> int:
    return conn.execute(
        """INSERT INTO app_user (email, password_hash, full_name, role, staff_station_id, tracking_consent, email_verified_at)
           VALUES (%s, %s, %s, %s, %s, %s, now()) RETURNING id""",
        (email, hash_password(PASSWORDS[role]), name, role, station_id, consent),
    ).fetchone()["id"]


def _pay(conn, payment: dict, at: datetime) -> None:
    """Pays the way Razorpay would: an order, then a captured webhook event."""
    order = payments.attach_order(conn, payment["id"], f"order_seed_{payment['id']}")
    body = {"event": "payment.captured", "payload": {"payment": {"entity": {"id": f"pay_seed_{payment['id']}", "order_id": order}}}}
    payments.handle_event(conn, f"evt_seed_{payment['id']}", "payment.captured", body, at)


def _ride(conn, rng, user_id: int, station: dict, type_id: int, day, demo: bool) -> None:
    opens, closes = station["opens_at"].hour, station["closes_at"].hour
    hours = rng.choice([1, 1, 2, 2, 2, 3, 4])
    hour = rng.randint(max(opens, 7), closes - hours)
    start = datetime.combine(day, time(hour, rng.choice([0, 0, 30])), IST)
    end = start + timedelta(hours=hours)
    booked_at = start - timedelta(hours=rng.randint(1, 60))
    try:
        b = bookings.create_booking(conn, user_id, station["id"], type_id, start, end, booked_at)
    except Problem:
        return  # no bike free, or unpaid dues: skip, as a real customer would
    roll = rng.random()
    if roll < 0.06 and not demo:
        transition(conn, b["id"], "expired", reason="hold ran out", now=booked_at + timedelta(minutes=16))
        payments.void_unpaid(conn, b["id"])
        return
    _pay(conn, payments.rental_payment(conn, b, booked_at), booked_at + timedelta(minutes=2))
    b = get_booking(conn, b["id"])
    if roll < 0.13:
        bookings.cancel_booking(conn, b, user_id, start - timedelta(hours=rng.choice([30, 8, 1])), "changed plans")
    elif roll < 0.17 and not demo:
        transition(conn, b["id"], "no_show", reason="not picked up", now=start + timedelta(minutes=61))
    else:
        out = bookings.pickup(conn, b, None, start + timedelta(minutes=rng.randint(-10, 10)))
        late = rng.choice([-25, -15, -5, 0, 5, 10]) if rng.random() < 0.9 else rng.randint(30, 100)
        result = bookings.return_bike(conn, out, None, end + timedelta(minutes=late))
        if result["late_fee_paise"] and (demo or rng.random() < 0.9):
            due = conn.execute("SELECT * FROM payment WHERE booking_id = %s AND status = 'due'", (b["id"],)).fetchone()
            _pay(conn, due, result["booking"]["returned_at"] + timedelta(hours=rng.randint(2, 30)))


def plate(rng, taken: set[str]) -> str:
    """A Ranchi RTO number like 'JH 01 AB 1234', unique within `taken`."""
    while True:
        no = f"JH 01 {rng.choice(PLATE_LETTERS)}{rng.choice(PLATE_LETTERS)} {rng.randint(1, 9999):04d}"
        if no not in taken:
            taken.add(no)
            return no


def _next_slot(station: dict, now: datetime, hours: int) -> datetime:
    """The next half-hour start after now + 30 minutes at which a ride of `hours` fits in the opening hours."""
    start = (now.astimezone(IST) + timedelta(minutes=30)).replace(second=0, microsecond=0)
    start += timedelta(minutes=-start.minute % 30)  # round up to :00 or :30
    opens, closes = station["opens_at"], station["closes_at"]
    if start.time() < opens:
        start = datetime.combine(start.date(), opens, IST)
    if (start + timedelta(hours=hours)).time() > closes or start.time() > closes:
        start = datetime.combine(start.date() + timedelta(days=1), opens, IST)
    return start


def demo_now(conn, rng, now: datetime, stations: list[dict], type_ids: list[int], people: list[int]) -> None:
    """Rides out right now and pickups due within a day, so the live map and the desk are never empty.

    Out-now rides are placed directly, like the simulator, because the booking API rightly refuses times outside opening
    hours and a demo seeded at night still needs riders on the road. Upcoming pickups go through the real booking API."""
    consent = {r["id"] for r in conn.execute("SELECT id FROM app_user WHERE tracking_consent").fetchall()}
    riders = rng.sample(people[1:], min(8, len(people) - 1))
    for i, user in enumerate(riders):
        station, type_id = rng.choice(stations), rng.choice(type_ids)
        if i == 0:  # one rider is late back
            start, end = now - timedelta(hours=3), now - timedelta(minutes=25)
        else:
            start = now - timedelta(minutes=rng.randint(10, 100))
            end = now + timedelta(minutes=rng.choice([30, 45, 60, 90, 120, 180]))
        bikes = catalog.free_bikes(conn, station["id"], type_id, start, end, start)
        if not bikes:
            continue
        snapshot, booked_at = catalog.price(conn, type_id, start, end), start - timedelta(hours=rng.randint(1, 20))
        b = conn.execute(
            """INSERT INTO booking (code, user_id, bike_id, station_id, during, status, hold_expires_at, price_snapshot,
                                    quoted_paise, created_at)
               VALUES (%s, %s, %s, %s, tstzrange(%s, %s), 'pending_payment', %s, %s, %s, %s) RETURNING id""",
            (bookings._new_code(), user, bikes[0], station["id"], start, end, booked_at + timedelta(minutes=15),
             snapshot, snapshot["total_paise"], booked_at),
        ).fetchone()
        _pay(conn, payments.rental_payment(conn, get_booking(conn, b["id"]), booked_at), booked_at + timedelta(minutes=2))
        transition(conn, b["id"], "picked_up", reason="handed over", now=start, picked_up_at=start)
        if user in consent:  # only riders who allow tracking have a position
            a, km = rng.uniform(0, 6.283), rng.uniform(0.6, 3.5)
            conn.execute(
                """INSERT INTO ride_point (booking_id, recorded_at, location, accuracy_m, speed_mps)
                   VALUES (%s, %s, ST_MakePoint(%s, %s)::geography, %s, %s)""",
                (b["id"], now - timedelta(seconds=rng.randint(5, 90)),
                 station["lng"] + km / 102 * math.cos(a), station["lat"] + km / 111 * math.sin(a),
                 rng.uniform(4, 12), rng.uniform(4, 14)),
            )
    made = 0
    for _ in range(40):  # some customers hold unpaid dues and cannot book: try others, as a real day would
        if made == 10:
            break
        station, hours = rng.choice(stations), rng.choice([1, 2, 2, 3, 4])
        start = _next_slot(station, now, hours)
        try:
            b = bookings.create_booking(conn, rng.choice(people), station["id"], rng.choice(type_ids), start,
                                        start + timedelta(hours=hours), now)
        except Problem:
            continue
        _pay(conn, payments.rental_payment(conn, b, now), now)
        made += 1


def run(conn, days: int = 120, customers: int = 24, seed: int = 7) -> dict:
    rng = random.Random(seed)
    if conn.execute("SELECT 1 FROM station LIMIT 1").fetchone():
        raise SystemExit("The database already has stations; seed only an empty database.")
    stations = []
    for name, address, lat, lng, opens, closes in STATIONS:
        stations.append(conn.execute(
            """INSERT INTO station (name, address, location, opens_at, closes_at, capacity)
               VALUES (%s, %s, ST_MakePoint(%s, %s)::geography, %s, %s, 20)
               RETURNING id, name, opens_at, closes_at, %s::float AS lat, %s::float AS lng""",
            (name, address, lng, lat, opens, closes, lat, lng),
        ).fetchone())
    type_ids, plates = [], set()
    for t in BIKE_TYPES:
        type_id = conn.execute(
            """INSERT INTO bike_type (slug, make, name, category, description, specs)
               VALUES (%s, %s, %s, %s, %s, %s) RETURNING id""",
            (t["slug"], t["make"], t["name"], t["category"], t["description"], t["specs"]),
        ).fetchone()["id"]
        type_ids.append(type_id)
        conn.execute(
            """INSERT INTO pricing_plan (bike_type_id, hourly_paise, daily_cap_paise, late_fee_per_hour_paise, valid_during)
               VALUES (%s, %s, %s, %s, tstzrange('2025-01-01', NULL))""",
            (type_id, t["hourly_paise"], t["daily_cap_paise"], t["late_fee_per_hour_paise"]),
        )
        for s in stations:
            for n in range(t["per_station"]):
                code = f"{s['name'][:3].upper()}{s['id']}-{t['slug'][:3].upper()}{n + 1:02d}"  # the id keeps Ranchi Lake and Ranchi Junction apart
                year = rng.randint(2020, 2025)
                km = round((2026 - year) * rng.uniform(4000, 9000) + rng.uniform(500, 1500), 1)  # older vehicles have done more
                conn.execute(
                    """INSERT INTO bike (code, bike_type_id, home_station_id, registration_no, colour, model_year, odometer_km)
                       VALUES (%s, %s, %s, %s, %s, %s, %s)""",
                    (code, type_id, s["id"], plate(rng, plates), rng.choice(t["colours"]), year, km),
                )
    conn.execute(
        """INSERT INTO price_modifier (name, pct, days_of_week, starts_at, ends_at) VALUES
           ('Weekend', 20, '{6,7}', '00:00', '23:59:59'), ('Weekday evening', 10, '{1,2,3,4,5}', '17:00', '20:00')"""
    )

    _user(conn, "admin@saalbikes.test", "Meera Admin", "admin")
    for s in stations:
        _user(conn, f"staff.{s['name'].lower().replace(' ', '-')}@saalbikes.test", f"{s['name']} Desk", "staff", s["id"])
    demo = _user(conn, "asha@example.com", "Asha Kumari", "customer")
    people = [demo] + [_user(conn, f"{n.split()[0].lower()}@example.com", n, "customer", consent=rng.random() < 0.7)
                       for n in NAMES[:customers]]

    today = utcnow().astimezone(IST).date()
    for back in range(days, 0, -1):
        day = today - timedelta(days=back)
        for _ in range(rng.randint(8, 16)):
            user = demo if rng.random() < 0.08 else rng.choice(people[1:])
            _ride(conn, rng, user, rng.choice(stations), rng.choice(type_ids), day, user == demo)

    # Asha's upcoming confirmed booking, for "If I cancel Friday's booking, how much do I get back?"
    friday = today + timedelta(days=(4 - today.weekday()) % 7 or 7)
    start = datetime.combine(friday, time(9, 0), IST)
    b = bookings.create_booking(conn, demo, stations[0]["id"], type_ids[0], start, start + timedelta(hours=3), utcnow())
    _pay(conn, payments.rental_payment(conn, b, utcnow()), utcnow())
    demo_now(conn, rng, utcnow(), stations, type_ids, people)

    # History is final: no emails for it, refunds already processed, no jobs waiting.
    conn.execute("UPDATE outbox_event SET dispatched_at = now()")
    conn.execute("UPDATE refund SET status = 'succeeded', processed_at = created_at, razorpay_refund_id = 'rfnd_seed_' || id")
    conn.execute("DELETE FROM job")
    _fake_paths(conn, rng)
    rollups.rebuild(conn)
    conn.execute("REFRESH MATERIALIZED VIEW station_hourly_demand")
    return {"stations": len(stations), "customers": len(people),
            "bookings": conn.execute("SELECT count(*) AS n FROM booking").fetchone()["n"]}


def _fake_paths(conn, rng) -> None:
    """A route summary for past rides of customers who allow tracking: out from the station and back."""
    rides = conn.execute(
        """SELECT b.id FROM booking b JOIN app_user u ON u.id = b.user_id
           WHERE b.status = 'returned' AND u.tracking_consent"""
    ).fetchall()
    for r in rides:
        km, bearing = rng.uniform(0.8, 6.0), rng.uniform(0, 360)
        conn.execute(
            """WITH s AS (SELECT st.location AS home, b.picked_up_at, b.returned_at FROM booking b
                          JOIN station st ON st.id = b.station_id WHERE b.id = %(id)s),
                    line AS (SELECT ST_MakeLine(ARRAY[home::geometry, ST_Project(home, %(m)s, radians(%(deg)s))::geometry,
                                                      ST_Project(home, %(m)s, radians(%(deg)s + 50))::geometry, home::geometry]) AS g,
                                    picked_up_at, returned_at FROM s)
               INSERT INTO ride_path (booking_id, path, replay_path, distance_m, point_count, gap_count, started_at, ended_at)
               SELECT %(id)s, g::geography, g, ST_Length(g::geography)::int, 4, 0, picked_up_at, returned_at FROM line""",
            {"id": r["id"], "m": km * 500, "deg": bearing},
        )


def main() -> None:
    db.open_pool()
    with db.tx() as conn:
        counts = run(conn)
    db.close_pool()
    print(f"Seeded {counts}. Logins: admin@saalbikes.test / {PASSWORDS['admin']}, "
          f"staff.morabadi-ground@saalbikes.test / {PASSWORDS['staff']}, asha@example.com / {PASSWORDS['customer']}")


if __name__ == "__main__":
    main()
