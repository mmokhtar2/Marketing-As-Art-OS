"""A very small stand-in for Supabase's REST API, backed by a real PostgreSQL.

It understands only what the OR/DI router and worker send: `POST rpc/<function>` with named JSON arguments, and
`GET <table>?column=eq.value&select=a,b`. Every statement runs as `service_role`, so the migration's grants are
exercised. It is NOT PostgREST: behaviour specific to PostgREST is only proven on the preview stack.
"""
import datetime as dt
import json
import re
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qsl, urlsplit

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

KEY = "fake-service-key-never-print-me"
_IDENT = re.compile(r"^[a-z_][a-z0-9_]*$")


def _ident(name: str) -> str:
    if not _IDENT.match(name):
        raise ValueError(f"bad identifier: {name!r}")
    return name


def _plain(value):
    if isinstance(value, (dt.datetime, dt.date)):
        return value.isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    raise TypeError(type(value))


class FakePostgrest:
    def __init__(self, dsn: str):
        self.dsn = dsn
        self.calls: list[tuple[str, str]] = []
        self.hold_finish = False            # park `ordi_finish_job` calls, then drop them
        self.finish_arrived = threading.Event()
        self.release_held = threading.Event()
        server = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):  # keep test output quiet
                pass

            def _reply(self, status: int, body) -> None:
                data = json.dumps(body, default=_plain).encode()
                try:
                    self.send_response(status)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(data)))
                    self.end_headers()
                    self.wfile.write(data)
                except OSError:
                    pass  # the caller was killed while waiting

            def _serve(self, method: str) -> None:
                url = urlsplit(self.path)
                path = url.path.removeprefix("/rest/v1/")
                length = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(length)) if length else None
                if self.headers.get("apikey") != KEY:
                    return self._reply(401, {"message": "bad key"})
                server.calls.append((method, path))
                if server.hold_finish and path == "rpc/ordi_finish_job":
                    server.finish_arrived.set()
                    server.release_held.wait(30)
                    return self._reply(503, {"message": "dropped"})
                try:
                    self._reply(200, server.run(method, path, dict(parse_qsl(url.query)), body))
                except (psycopg.Error, ValueError, KeyError) as error:
                    self._reply(400, {"message": str(error)})

            def do_GET(self):
                self._serve("GET")

            def do_POST(self):
                self._serve("POST")

        self._http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self._http.daemon_threads = True
        self.url = f"http://127.0.0.1:{self._http.server_address[1]}"
        self.key = KEY

    def run(self, method: str, path: str, params: dict, body):
        with psycopg.connect(self.dsn, autocommit=True, row_factory=dict_row) as conn:
            conn.execute("set role service_role")
            if method == "POST" and path.startswith("rpc/"):
                args = {_ident(k): Jsonb(v) if isinstance(v, (dict, list)) else v for k, v in (body or {}).items()}
                named = ", ".join(f"{k} => %({k})s" for k in args)
                return conn.execute(f"select * from public.{_ident(path[4:])}({named})", args).fetchall()
            if method == "GET":
                columns = params.pop("select", "*")
                if columns != "*":
                    columns = ", ".join(_ident(c) for c in columns.split(","))
                where, values = [], []
                for column, condition in params.items():
                    operator, _, value = condition.partition(".")
                    if operator != "eq":
                        raise ValueError(f"unsupported filter: {condition}")
                    where.append(f"{_ident(column)} = %s")
                    values.append(value)
                sql = f"select {columns} from public.{_ident(path)}"
                if where:
                    sql += " where " + " and ".join(where)
                return conn.execute(sql, values).fetchall()
        raise ValueError(f"unsupported request: {method} {path}")

    def __enter__(self):
        threading.Thread(target=self._http.serve_forever, daemon=True).start()
        return self

    def __exit__(self, *exc):
        self.release_held.set()
        self._http.shutdown()
        self._http.server_close()
