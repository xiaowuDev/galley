#!/usr/bin/env python3
"""Forced SSH command for the Galley systemd installation on Vultr."""
import fcntl
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import time
from contextlib import closing
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path("/opt/galley")
RELEASES = ROOT / "releases"
DATA = Path("/var/lib/galley")
ACTIVE = ROOT / "app"
REPOSITORY = "xiaowudev/galley"


def checked(condition, message):
    if not condition:
        raise RuntimeError(message)


def install_image(revision):
    candidate = RELEASES / revision
    if candidate.is_dir():
        checked((candidate / ".galley-revision").read_text().strip() == revision, "Incomplete release")
        return candidate
    with urlopen("https://ghcr.io/token?scope=repository:" + REPOSITORY + ":pull", timeout=20) as response:
        token = json.load(response)["token"]

    def get(path):
        request = Request("https://ghcr.io/v2/" + REPOSITORY + "/" + path, headers={
            "Authorization": "Bearer " + token,
            "Accept": "application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json",
        })
        return urlopen(request, timeout=60)

    def manifest(kind, name):
        with get(kind + "/" + name) as response:
            blob = response.read()
        if name.startswith("sha256:"):
            checked(hashlib.sha256(blob).hexdigest() == name[7:], "Manifest digest mismatch")
        return json.loads(blob)

    index = manifest("manifests", "sha-" + revision[:7])
    digest = next(m["digest"] for m in index["manifests"]
                  if m["platform"]["architecture"] == "amd64" and m["platform"]["os"] == "linux")
    image = manifest("manifests", digest)
    config = manifest("blobs", image["config"]["digest"])
    checked(config["config"]["Labels"]["org.opencontainers.image.revision"] == revision, "Image revision mismatch")
    history = [h for h in config["history"] if not h.get("empty_layer")]
    checked(len(history) == len(image["layers"]), "Unexpected layer history")
    with tempfile.TemporaryDirectory(dir=RELEASES) as staging:
        for history_item, layer in zip(history, image["layers"]):
            if not history_item["created_by"].startswith("COPY --chown=node:node /app/"):
                continue
            with tempfile.TemporaryFile() as archive, get("blobs/" + layer["digest"]) as source:
                shutil.copyfileobj(source, archive)
                archive.seek(0)
                checked(hashlib.file_digest(archive, "sha256").hexdigest() == layer["digest"][7:], "Layer digest mismatch")
                archive.seek(0)
                with tarfile.open(fileobj=archive, mode="r:*") as tar:
                    entries = (m for m in tar if m.name == "app" or m.name.startswith("app/"))
                    tar.extractall(staging, members=entries, filter="data")
        app = Path(staging) / "app"
        for required in ["server.js", ".next/BUILD_ID", ".next/static", "public", "drizzle", "skills"]:
            checked((app / required).exists(), "Missing release file " + required)
        (app / ".galley-revision").write_text(revision + "\n")
        cache = app / ".next/cache"
        cache.mkdir(exist_ok=True)
        shutil.chown(cache, user="galley", group="galley")
        app.rename(candidate)
    return candidate


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hrefs = set()
        self.article = False

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "a":
            self.hrefs.add(values.get("href") or "")
        if tag == "h1" and "galley-title" in values.get("class", "").split():
            self.article = True


def verify(port, all_posts):
    def fetch(path):
        with urlopen(f"http://127.0.0.1:{port}{path}", timeout=20) as response:
            return response.read()

    for attempt in range(30):
        try:
            checked(json.loads(fetch("/healthz"))["ok"], "Health check failed")
            break
        except (OSError, RuntimeError):
            if attempt == 29:
                raise
            time.sleep(1)
    checked(b"galley-deck-frame" in fetch("/"), "Gallery missing")
    links = Links()
    links.feed(fetch("/notes").decode())
    for branch in sorted(x for x in links.hrefs if x.startswith("/category/")):
        links.feed(fetch(branch).decode())
    posts = sorted(x for x in links.hrefs if x.startswith("/posts/"))
    for post in posts if all_posts else posts[:1]:
        reader = Links()
        reader.feed(fetch(post).decode())
        checked(reader.article, "Article did not render: " + post)
    print(f"Verified gallery and {len(posts) if all_posts else min(1, len(posts))} article(s)", flush=True)
    return set(posts)


def switch(target):
    link = ROOT / (".galley-switch-" + str(os.getpid()))
    link.symlink_to(target)
    os.replace(link, ACTIVE)
    subprocess.run(["systemctl", "restart", "galley"], check=True)


def publish(revision):
    checked(ACTIVE.is_symlink(), "Expected an existing Galley release symlink")
    previous = ACTIVE.resolve(strict=True)
    if previous == RELEASES / revision:
        verify(43100, True)
        return
    candidate = install_image(revision)
    live_posts = verify(43100, False)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    backup = DATA / "backups" / f"before-{revision[:12]}-{stamp}.db"
    backup.touch(mode=0o600, exist_ok=False)
    with closing(sqlite3.connect(f"file:{DATA}/galley.db?mode=ro", uri=True)) as db, closing(sqlite3.connect(backup)) as copy:
        db.backup(copy)
    with tempfile.TemporaryDirectory(prefix="galley-preview-", dir="/var/lib") as preview:
        database = Path(preview) / "galley.db"
        shutil.copyfile(backup, database)
        for path in (preview, database):
            shutil.chown(path, user="galley", group="galley")
        unit = f"galley-preview-{revision[:12]}-{os.getpid()}"
        subprocess.run(["systemd-run", "--quiet", "--collect", "--unit=" + unit, "--uid=galley",
                        "--working-directory=" + str(candidate), "--setenv=NODE_ENV=production",
                        "--setenv=HOSTNAME=127.0.0.1", "--setenv=PORT=43101",
                        "--setenv=GALLEY_DATA_DIR=" + preview, str(ROOT / "node/bin/node"), str(candidate / "server.js")], check=True)
        try:
            checked(live_posts <= verify(43101, True), "Preview lost published article links")
        finally:
            subprocess.run(["systemctl", "stop", unit], check=False)
    try:
        switch(candidate)
        verify(43100, False)
    except BaseException:
        switch(previous)
        raise
    print("Active", revision, "previous", previous.name, "snapshot", backup.name)


def main():
    os.umask(0o022)
    command = os.environ.get("SSH_ORIGINAL_COMMAND", "")
    if command == "status":
        print((ACTIVE / ".galley-revision").read_text().strip())
        return
    match = re.fullmatch(r"deploy ([a-f0-9]{40})", command)
    checked(match, "Only status or deploy <40-character revision> is supported")
    with (ROOT / ".release.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        publish(match[1])


if __name__ == "__main__":
    main()
