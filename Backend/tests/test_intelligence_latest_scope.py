"""get_latest_intelligence: tenant scope + no persisted placeholder."""
from app.engines import intelligence as intel


class _Q:
    def __init__(self, db, rows):
        self.db, self.rows = db, rows

    def select(self, *_):
        return self

    def eq(self, k, v):
        self.db.filters.append((k, v))
        return self

    def order(self, *_a, **_k):
        return self

    def limit(self, *_):
        return self

    def insert(self, row):
        self.db.inserted.append(row)
        return self

    def execute(self):
        class R:
            data = []
        r = R()
        r.data = self.rows
        return r


class _DB:
    def __init__(self, rows=()):
        self.rows, self.filters, self.inserted = list(rows), [], []

    def table(self, _):
        return _Q(self, self.rows)



def _cls():
    return next(v for v in vars(intel).values() if isinstance(v, type) and hasattr(v, "get_latest_intelligence"))


def test_stored_read_is_scoped_to_the_caller(monkeypatch):
    db = _DB([{"summary": "mine"}])
    monkeypatch.setattr(intel, "_get_supabase", lambda: db)
    out = _cls()().get_latest_intelligence("Acme", "user-1")
    assert out["summary"] == "mine"
    assert ("user_id", "user-1") in db.filters


def test_failed_generation_is_not_persisted(monkeypatch):
    db = _DB([])
    monkeypatch.setattr(intel, "_get_supabase", lambda: db)
    monkeypatch.setattr(intel, "_nim_chat", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down")))
    out = _cls()().get_latest_intelligence("Acme", "user-1")
    assert out["source"] == "placeholder"
    assert db.inserted == []
