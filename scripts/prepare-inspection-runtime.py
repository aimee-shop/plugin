"""Maintainer refresh only. Supply a verified Node SHASUMS256.txt and version."""
import hashlib
import io
import json
from pathlib import Path
import re
import sys
import tarfile
from urllib.request import urlopen
import zipfile


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def prepare(version, checksums):
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Expected a Node release version")
    approved = dict(line.split()[::-1] for line in Path(checksums).read_text().splitlines() if line.strip())
    release = {"version": version, "targets": {}}
    for target in ("darwin-arm64", "darwin-x64", "win-x64"):
        windows = target == "win-x64"
        prefix = f"node-v{version}-{target}"
        name = prefix + (".zip" if windows else ".tar.xz")
        member = prefix + ("/node.exe" if windows else "/bin/node")
        url = f"https://nodejs.org/dist/v{version}/{name}"
        with urlopen(url, timeout=120) as response:
            data = response.read()
        if sha256(data) != approved[name]:
            raise ValueError(f"Node release checksum mismatch for {name}")
        if windows:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                binary = archive.read(member)
            if sha256(binary) != approved["win-x64/node.exe"]:
                raise ValueError("Node executable checksum mismatch")
        else:
            with tarfile.open(fileobj=io.BytesIO(data), mode="r:xz") as archive:
                binary = archive.extractfile(member).read()
                license_text = archive.extractfile(prefix + "/LICENSE").read()
        release["targets"][target] = dict(url=url, member=member, size=len(data),
                                           archive=sha256(data), executable=sha256(binary))
    scripts = Path(__file__).parent
    (scripts / "node-LICENSE").write_bytes(license_text)
    (scripts / "inspection-release.json").write_text(json.dumps(release, indent=2) + "\n")


if __name__ == "__main__":
    prepare(*sys.argv[1:])
