import re
from datetime import datetime, time, timedelta

from app import db, seed
from app.timeutil import IST
from tests.conftest import rows


def _at_night(monkeypatch) -> datetime:
    # 23:30 in Ranchi: every station is closed, and the demo rides must still be created
    night = datetime.combine(datetime.now(IST).date(), time(23, 30), IST)
    monkeypatch.setattr(seed, "utcnow", lambda: night)
    return night


def test_seed_runs_on_an_empty_database(client, monkeypatch):
    _at_night(monkeypatch)
    with db.tx() as conn:
        counts = seed.run(conn, days=3, customers=4)
    assert len(seed.STATIONS) == 14
    assert counts["stations"] == len(seed.STATIONS) and counts["bookings"] > 5
    assert rows("SELECT count(*) AS n FROM bike")[0]["n"] == len(seed.STATIONS) * sum(t["per_station"] for t in seed.BIKE_TYPES)
    assert rows("SELECT count(*) AS n FROM app_user WHERE role = 'staff'")[0]["n"] == len(seed.STATIONS)
    assert rows("SELECT count(*) AS n FROM user_daily_stats")[0]["n"] > 0
    for email, role in (("admin@saalbikes.test", "admin"), ("staff.ranchi-lake@saalbikes.test", "staff"), ("asha@example.com", "customer")):
        r = client.post("/api/v1/auth/login", json={"email": email, "password": seed.PASSWORDS[role]})
        assert r.status_code == 200 and r.json()["user"]["role"] == role
    assert rows("SELECT count(*) AS n FROM job")[0]["n"] == 0  # history sends no emails


def test_seed_fleet_is_scooters_and_motorbikes_with_plates(client, monkeypatch):
    night = _at_night(monkeypatch)
    with db.tx() as conn:
        seed.run(conn, days=3, customers=4)
    bikes = rows("""SELECT k.registration_no, k.colour, k.model_year, k.odometer_km, t.category, t.make
                    FROM bike k JOIN bike_type t ON t.id = k.bike_type_id""")
    assert all(re.fullmatch(r"JH 01 [A-Z]{2} \d{4}", b["registration_no"]) for b in bikes)
    assert len({b["registration_no"] for b in bikes}) == len(bikes)
    assert {b["category"] for b in bikes} == {"scooter", "electric", "motorcycle", "cruiser"}
    assert all(b["make"] and b["colour"] and 2019 <= b["model_year"] <= 2026 for b in bikes)
    assert all(500 <= b["odometer_km"] <= 60000 for b in bikes)  # a rental fleet has miles on it
    assert rows("SELECT count(*) AS n FROM booking WHERE status = 'picked_up'")[0]["n"] >= 1
    soon = rows("SELECT count(*) AS n FROM booking WHERE status = 'confirmed' AND lower(during) BETWEEN %s AND %s",
                (night, night + timedelta(hours=24)))[0]["n"]
    assert soon >= 1
