"""Retrieve and verify the exact static viewer dependencies used by PROMPT 002-B."""
import argparse
import hashlib
from pathlib import Path
from urllib.request import Request, urlopen

VENDOR = Path(__file__).resolve().parent / "runtime" / "vendor"
FILES = {
    "deck-core-8.9.36.js": ("https://unpkg.com/@deck.gl/core@8.9.36/dist.min.js", "7b81febf3660b6d1622aa73272d6f5c7f0cd87f2d3e980259096011e65858db9"),
    "deck-layers-8.9.36.js": ("https://unpkg.com/@deck.gl/layers@8.9.36/dist.min.js", "4ec5b02e5075919e7ac16244e20a14fe841f8f09a5e47441937665efccc6b250"),
    "d3-dsv-3.0.1.js": ("https://unpkg.com/d3-dsv@3.0.1/dist/d3-dsv.min.js", "22bcd87366b79d391fbe0032a309bf58a98819d54230271c70fb73f98db2e952"),
    "deck-license.txt": ("https://unpkg.com/@deck.gl/core@8.9.36/LICENSE", "e499a2c2ba3b9faabe91fdfddf43e329439263264b7148e5548d0ec605cce9f2"),
    "d3-dsv-license.txt": ("https://unpkg.com/d3-dsv@3.0.1/LICENSE", "7842a82012622e5a37bfe4f6c1b67cd3bae6350716b5bf87f36cea0bdc1319dc"),
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    if not args.verify_only:
        VENDOR.mkdir(parents=True, exist_ok=True)
    for name, (url, expected) in FILES.items():
        target = VENDOR / name
        if target.exists():
            content = target.read_bytes()
        elif args.verify_only:
            raise SystemExit(f"Missing {target}")
        else:
            with urlopen(Request(url, headers={"User-Agent": "NEXO CIENCIA experiment"}), timeout=30) as response:
                content = response.read()
        actual = hashlib.sha256(content).hexdigest()
        if actual != expected:
            raise SystemExit(f"Hash mismatch: {name}")
        if not target.exists():
            target.write_bytes(content)
        print(name, len(content), actual)


if __name__ == "__main__":
    main()
