#!/usr/bin/env python3
"""A preview server for the built site — local only, never deployed.

server/server.js is the real thing: it is what Render runs, and its security
headers (X-Frame-Options: SAMEORIGIN, frame-ancestors 'self') are correct for a
publication. Those same headers stop the built site from rendering inside the
workspace preview iframe, which is proxied from a different origin.

So the preview uses this instead. It serves public/ with the same MIME types,
the same directory-index behaviour and the same 404 page, and it deliberately
does not send framing headers. It is not part of `npm run build`, not imported
by any builder, and not referenced by render.yaml.

Usage:  python3 scripts/preview-server.py [port] [--root public]
"""
from __future__ import annotations

import functools
import http.server
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".xml": "application/xml; charset=utf-8",
        ".txt": "text/plain; charset=utf-8",
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
        ".webmanifest": "application/manifest+json",
    }

    def end_headers(self) -> None:
        # Preview only: no framing restriction, so the workspace iframe can show
        # the page. Caching off keeps a rebuild visible on refresh.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_error(self, code, message=None, explain=None):
        if code == 404:
            page = Path(self.directory) / "404.html"
            if page.exists():
                body = page.read_bytes()
                self.send_response(404)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
        super().send_error(code, message, explain)

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


def main() -> int:
    port = int(os.environ.get("PORT") or (sys.argv[1] if len(sys.argv) > 1 and sys.argv[1].isdigit() else 8080))
    root = ROOT / (os.environ.get("PREVIEW_ROOT") or "public")
    handler = functools.partial(Handler, directory=str(root))
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    with http.server.ThreadingHTTPServer(("0.0.0.0", port), handler) as httpd:
        print(f"preview: {root} on 0.0.0.0:{port}", flush=True)
        httpd.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
