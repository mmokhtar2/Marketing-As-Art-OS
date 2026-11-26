"""Read a routing job into a problem, or say what is missing.

dataset rows
  {"type": "depot", "id", "lat"?, "lon"?, "window"?: [open, close]}
  {"type": "vehicle", "id", "capacity", "start_depot"?, "end_depot"?, "shift"?: [start, end], "max_distance"?,
   "cost_per_distance"?: 1, "fixed_cost"?: 0}
  {"type": "stop", "id", "lat"?, "lon"?, "demand"?: 0, "service_time"?: 0, "window"?: [earliest, latest],
   "optional"?: false, "drop_penalty"?}            # a stop with a penalty may be left out at that price
params
  matrix?     {"ids": [...], "distance": [[...]], "time"?: [[...]]}; without it, straight lines from lat and lon
  speed_kmh?  turns distance into minutes when the matrix has no times        detour_factor?: 1
  allow_drop?, drop_penalty?, time_limit_s?, solution_limit?, seed?
Times are whole minutes. A window limits when service starts. Each vehicle makes one trip.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Optional

import numpy as np

from ordi.core.errors import InputError
from ordi.core.schema import JobContext

MAX_STOPS, MAX_VEHICLES, MAX_DEPOTS = 500, 100, 20
MAX_TIME = 10**6                 # minutes
MAX_DISTANCE = 10**5
MAX_COST_PER_DISTANCE = 1000
MAX_MONEY = 10**9
MAX_QUANTITY = 10**9
DEFAULT_SPEED_KMH = 40.0
EARTH_RADIUS_KM = 6371.0088
SCALE = 1000                     # distances, quantities and money are used to three decimals


@dataclass
class Vehicle:
    id: str
    capacity: float
    start: str
    end: str
    shift: tuple[int, int]
    max_distance: Optional[float]
    cost_per_distance: float
    fixed_cost: float


@dataclass
class Stop:
    id: str
    demand: float
    service: int
    window: tuple[int, int]
    penalty: Optional[float]     # None: the stop must be served


@dataclass
class Problem:
    depots: dict[str, tuple[int, int]]                 # id -> opening window
    vehicles: list[Vehicle]
    stops: list[Stop]
    ids: list[str]                                     # depots first, then stops
    distance: np.ndarray                               # thousandths of a distance unit, whole numbers
    time: np.ndarray                                   # minutes, whole numbers
    unit: str
    notes: list[str] = field(default_factory=list)     # assumptions worth stating
    defaults: bool = False

    def node(self, name: str) -> int:
        return self.ids.index(name)

    def trip(self, vehicle: Vehicle) -> tuple[int, int]:
        """When the vehicle leaves and the latest it may be back."""
        leave = max(vehicle.shift[0], self.depots[vehicle.start][0])
        back = min(vehicle.shift[1], self.depots[vehicle.end][1])
        return leave, back

    def usable(self, vehicle: Vehicle) -> bool:
        """Can the vehicle make even an empty trip inside its hours and distance?"""
        leave, back = self.trip(vehicle)
        a, b = self.node(vehicle.start), self.node(vehicle.end)
        direct = 0 if a == b else int(self.time[a, b])
        far = 0 if a == b else int(self.distance[a, b])
        return (leave <= self.depots[vehicle.start][1] and leave + direct <= back
                and (vehicle.max_distance is None or far <= round(vehicle.max_distance * SCALE)))


@dataclass
class Parsed:
    problem: Optional[Problem]
    counts: dict[str, int]
    missing: list[str]


def _number(value: Any, where: str, maximum: float, minimum: float = 0.0) -> float:
    if (isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value)
            or not minimum <= value <= maximum):
        raise InputError(f"{where} must be a number from {minimum:g} to {maximum:g}")
    return float(value)


def _window(value: Any, where: str) -> tuple[int, int]:
    if value is None:
        return 0, MAX_TIME
    if (not isinstance(value, (list, tuple)) or len(value) != 2
            or not all(isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= MAX_TIME for v in value)
            or value[0] > value[1]):
        raise InputError(f"{where} must be [earliest, latest] in whole minutes, earliest first")
    return value[0], value[1]


def _split(rows: list[dict]) -> dict[str, list[dict]]:
    kinds: dict[str, list[dict]] = {"depot": [], "vehicle": [], "stop": []}
    seen: set[str] = set()
    for row in rows:
        kind = row.get("type") if isinstance(row, dict) else None
        if kind not in kinds:
            raise InputError("every row needs a type of depot, vehicle or stop")
        name = row.get("id")
        if not isinstance(name, str) or not name or len(name) > 200:
            raise InputError("every row needs a text id of at most 200 characters")
        if name in seen:
            raise InputError(f"the id {name!r} is used more than once")
        seen.add(name)
        kinds[kind].append(row)
    for kind, limit in (("stop", MAX_STOPS), ("vehicle", MAX_VEHICLES), ("depot", MAX_DEPOTS)):
        if len(kinds[kind]) > limit:
            raise InputError(f"at most {limit} {kind} rows")
    return kinds


def _table(value: Any, name: str, size: int, maximum: float) -> np.ndarray:
    if not isinstance(value, list) or len(value) != size or any(
            not isinstance(row, list) or len(row) != size for row in value):
        raise InputError(f"matrix.{name} must be square, one row and column per id")
    for row in value:
        for item in row:
            _number(item, f"matrix.{name} entries", maximum)
    return np.array(value, dtype=float)


def _great_circle(coordinates: list[tuple[float, float]]) -> np.ndarray:
    lat, lon = (np.radians(np.array(v, dtype=float)) for v in zip(*coordinates))
    half = (np.sin((lat[:, None] - lat[None, :]) / 2) ** 2
            + np.cos(lat[:, None]) * np.cos(lat[None, :]) * np.sin((lon[:, None] - lon[None, :]) / 2) ** 2)
    return 2 * EARTH_RADIUS_KM * np.arcsin(np.sqrt(np.clip(half, 0, 1)))


def parse_rows(rows: list[dict], params: dict[str, Any]) -> Parsed:
    kinds = _split(rows)
    counts = {f"{kind}s": len(found) for kind, found in kinds.items()}
    missing = [f"Add at least one {kind} row." for kind, found in kinds.items() if not found]
    matrix = params.get("matrix")
    speed = params.get("speed_kmh")
    if speed is not None:
        speed = _number(speed, "speed_kmh", 1000, 0.1)
    factor = _number(params.get("detour_factor", 1), "detour_factor", 10, 1)
    allow = params.get("allow_drop", False)
    if not isinstance(allow, bool):
        raise InputError("allow_drop must be true or false")
    shared = params.get("drop_penalty")
    if shared is not None:
        shared = _number(shared, "drop_penalty", MAX_MONEY)
    if allow and shared is None and any(s.get("drop_penalty") is None for s in kinds["stop"]):
        raise InputError("allow_drop needs params.drop_penalty, or a drop_penalty on every stop")
    if missing:
        return Parsed(None, counts, missing)

    depots = {d["id"]: _window(d.get("window"), f"{d['id']}.window") for d in kinds["depot"]}
    vehicles = []
    for row in kinds["vehicle"]:
        name = row["id"]
        start = row.get("start_depot")
        if start is None:
            if len(depots) != 1:
                raise InputError(f"{name}.start_depot is needed when there is more than one depot")
            start = next(iter(depots))
        end = row.get("end_depot", start)
        if start not in depots or end not in depots:
            raise InputError(f"{name} names a depot that is not in the data")
        if row.get("capacity") is None:
            return Parsed(None, counts, [f"Give a capacity for vehicle {name}."])
        far = row.get("max_distance")
        vehicles.append(Vehicle(
            name, _number(row["capacity"], f"{name}.capacity", MAX_QUANTITY), start, end,
            _window(row.get("shift"), f"{name}.shift"),
            None if far is None else _number(far, f"{name}.max_distance", MAX_DISTANCE * MAX_STOPS),
            _number(row.get("cost_per_distance", 1), f"{name}.cost_per_distance", MAX_COST_PER_DISTANCE),
            _number(row.get("fixed_cost", 0), f"{name}.fixed_cost", MAX_MONEY)))
    stops = []
    for row in kinds["stop"]:
        name, optional = row["id"], row.get("optional", False)
        if not isinstance(optional, bool):
            raise InputError(f"{name}.optional must be true or false")
        penalty = row.get("drop_penalty")
        if penalty is not None:
            penalty = _number(penalty, f"{name}.drop_penalty", MAX_MONEY)
        elif optional or allow:
            if shared is None:
                raise InputError(f"{name} is optional and needs a drop_penalty")
            penalty = shared
        service = row.get("service_time", 0)
        if isinstance(service, bool) or not isinstance(service, int) or not 0 <= service <= MAX_TIME:
            raise InputError(f"{name}.service_time must be whole minutes, not negative")
        stops.append(Stop(name, _number(row.get("demand", 0), f"{name}.demand", MAX_QUANTITY), service,
                          _window(row.get("window"), f"{name}.window"), penalty))

    ids = [d["id"] for d in kinds["depot"]] + [s.id for s in stops]
    notes: list[str] = []
    defaults = False
    if matrix is not None:
        if not isinstance(matrix, dict) or not isinstance(matrix.get("ids"), list) or "distance" not in matrix:
            raise InputError("matrix needs ids and distance")
        names = matrix["ids"]
        if not all(isinstance(n, str) for n in names) or len(set(names)) != len(names):
            raise InputError("matrix.ids must be distinct text values")
        if len(names) > MAX_STOPS + MAX_DEPOTS:
            raise InputError(f"matrix covers at most {MAX_STOPS + MAX_DEPOTS} places")
        absent = [n for n in ids if n not in set(names)]
        if absent:
            return Parsed(None, counts, [f"Add to matrix.ids: {', '.join(absent[:10])}."])
        order = [names.index(n) for n in ids]
        distance = _table(matrix["distance"], "distance", len(names), MAX_DISTANCE)[np.ix_(order, order)]
        unit = "distance units"
        times = matrix.get("time")
        if times is not None:
            minutes = _table(times, "time", len(names), MAX_TIME)[np.ix_(order, order)]
        elif speed is not None:
            unit = "km"
            minutes = distance / speed * 60
            notes.append(f"Travel times are the supplied distances, read as km, at {speed:g} km per hour.")
        else:
            return Parsed(None, counts, ["Add matrix.time in minutes, or params.speed_kmh with distances in km."])
        notes.append("Distances and travel times are the supplied matrix.")
    else:
        places = {row["id"]: row for row in kinds["depot"] + kinds["stop"]}
        without = [n for n in ids if places[n].get("lat") is None or places[n].get("lon") is None]
        if without:
            return Parsed(None, counts, [
                f"Give lat and lon for: {', '.join(without[:10])}; or supply params.matrix."])
        coordinates = [(_number(places[n]["lat"], f"{n}.lat", 90, -90),
                        _number(places[n]["lon"], f"{n}.lon", 180, -180)) for n in ids]
        distance = np.round(_great_circle(coordinates) * factor, 3)
        if speed is None:
            speed, defaults = DEFAULT_SPEED_KMH, True
            notes.append(f"Template default: an average speed of {speed:g} km per hour (no speed_kmh was given).")
        else:
            notes.append(f"An average speed of {speed:g} km per hour.")
        notes.append(f"Distances are great-circle straight lines, multiplied by a detour factor of {factor:g}; "
                     "real road distances differ.")
        unit = "km"
        minutes = distance / speed * 60
    if minutes.max(initial=0) > MAX_TIME:
        raise InputError("a travel time is longer than the planning horizon")
    problem = Problem(
        depots=depots, vehicles=vehicles, stops=stops, ids=ids,
        distance=np.rint(distance * SCALE).astype(np.int64),
        time=np.ceil(np.round(minutes, 9) - 1e-9).clip(min=0).astype(np.int64),
        unit=unit, notes=notes, defaults=defaults)
    return Parsed(problem, counts, [])


def parse(context: JobContext) -> Parsed:
    return parse_rows(context.dataset, context.params)
