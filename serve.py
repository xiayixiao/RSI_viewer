"""Read-only local web service for RSI Record Reader."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from reader import HERE, render, runs


class ReaderHandler(BaseHTTPRequestHandler):
    def do_HEAD(self):
        self.send_page(False)

    def do_GET(self):
        self.send_page(True)

    def send_page(self, body):
        port = self.server.server_port
        if self.headers.get("Host", "").lower() not in {
            f"localhost:{port}", f"127.0.0.1:{port}"
        }:
            self.send_error(403)
            return
        path = urlsplit(self.path).path
        if path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        if path not in ("/", "/index.html"):
            self.send_error(404)
            return
        try:
            page = render(runs(self.server.directory)).encode("utf-8")
        except (OSError, ValueError) as exc:
            self.log_error("Cannot load records: %s", exc)
            self.send_error(503, "Unable to read local records. Check the directory and refresh.")
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(page)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.end_headers()
        if body:
            self.wfile.write(page)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", nargs="?", type=Path, default=HERE.parent / "redrsi-serve/runs")
    cli.add_argument("--port", type=int, default=8787)
    args = cli.parse_args()
    if not args.directory.is_dir():
        cli.error(f"目录不存在 {args.directory}")
    with ThreadingHTTPServer(("127.0.0.1", args.port), ReaderHandler) as server:
        server.directory = args.directory.resolve()
        print(f"RSI Record Reader  http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
