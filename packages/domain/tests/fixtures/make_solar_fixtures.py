"""Regenerates solar-fixtures.json from NREL's Solar Position Algorithm (SPA).

Optional helper, not part of the build. Needs Python 3 and pvlib:
    pip install pvlib
    python packages/domain/tests/fixtures/make_solar_fixtures.py
"""
import json
from pathlib import Path

import pandas as pd
import pvlib

CASES = [
    # name, latitude, longitude, UTC time
    ("Manhattan KS, June solstice noon", 39.1836, -96.5717, "2026-06-21T18:30:00Z"),
    ("Manhattan KS, June solstice morning", 39.1836, -96.5717, "2026-06-21T13:00:00Z"),
    ("Manhattan KS, December solstice noon", 39.1836, -96.5717, "2026-12-21T18:30:00Z"),
    ("Olathe KS, March equinox afternoon", 38.8814, -94.8191, "2026-03-20T21:00:00Z"),
    ("Olathe KS, September evening", 38.8814, -94.8191, "2026-09-15T23:30:00Z"),
    ("Seattle WA, July morning", 47.6062, -122.3321, "2026-07-04T16:00:00Z"),
    ("Miami FL, May noon", 25.7617, -80.1918, "2026-05-10T17:30:00Z"),
    ("Honolulu HI, June noon (sun to the north)", 21.3069, -157.8583, "2026-06-21T22:30:00Z"),
    ("Anchorage AK, June late evening", 61.2181, -149.9003, "2026-06-21T07:00:00Z"),
    ("Phoenix AZ, October afternoon", 33.4484, -112.0740, "2026-10-01T22:00:00Z"),
]

out = []
for name, lat, lon, iso in CASES:
    t = pd.DatetimeIndex([pd.Timestamp(iso)])
    p = pvlib.solarposition.spa_python(t, lat, lon, altitude=0, temperature=12)
    out.append({
        "name": name,
        "lat": lat,
        "lon": lon,
        "utc": iso,
        "elevationDeg": round(float(p["apparent_elevation"].iloc[0]), 3),
        "azimuthDeg": round(float(p["azimuth"].iloc[0]), 3),
    })

doc = {
    "source": f"NREL Solar Position Algorithm (Reda and Andreas 2004) via pvlib {pvlib.__version__}, spa_python, altitude 0 m, 12 C",
    "cases": out,
}
Path(__file__).with_name("solar-fixtures.json").write_text(json.dumps(doc, indent=2) + "\n")
print(f"wrote {len(out)} cases")
