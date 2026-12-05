"""Remove the full-intake ordering edge once capture-specific registration is installed."""

import argparse
import os
from pathlib import Path
import stat
import tempfile


ANALYZER = "kfm-intake-analyze.service.d"
CAPTURES = "kfm-sql-feed@captures.service"


def updated_fragment(source: str) -> str:
    """Remove only the captures token from Before= in the Unit section."""
    lines = source.splitlines(keepends=True)
    unit = False
    found_before = False
    for index, line in enumerate(lines):
        clean = line.strip()
        if clean.startswith("[") and clean.endswith("]"):
            unit = clean == "[Unit]"
        if unit and clean.startswith("Before="):
            before = clean.removeprefix("Before=").split()
            if not before or clean.endswith("\\") or any("#" in name or ";" in name for name in before):
                raise ValueError("Expected a single-line Before= dependency list")
            found_before = True
            if CAPTURES in before:
                remaining = [name for name in before if name != CAPTURES]
                if not remaining:
                    raise ValueError("Expected other intake ordering dependencies")
                lines[index] = "Before=" + " ".join(remaining) + ("\n" if line.endswith("\n") else "")
    if not found_before:
        raise ValueError("Missing intake Before= dependency list")
    return "".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fragment", type=Path, help="existing analyzer 10-sql-order.conf drop-in")
    parser.add_argument("--apply", action="store_true", help="write the reconciled drop-in")
    args = parser.parse_args()
    target = args.fragment
    if target.parent.name != ANALYZER or target.name != "10-sql-order.conf":
        parser.error("expected kfm-intake-analyze.service.d/10-sql-order.conf")
    try:
        info = target.lstat()
        if not stat.S_ISREG(info.st_mode) or target.parent.is_symlink():
            raise ValueError("Expected a regular analyzer drop-in")
        original = target.read_bytes()
        updated = updated_fragment(original.decode()).encode()
        if original == updated:
            print("Hourly capture ordering is already current.")
            return 0
        if not args.apply:
            print("Hourly capture ordering still depends on the full intake analyzer.")
            return 1
        with tempfile.NamedTemporaryFile(dir=target.parent, prefix=".hourly-capture-order-", delete=False) as output:
            temp = Path(output.name)
            output.write(updated)
            os.fchmod(output.fileno(), stat.S_IMODE(info.st_mode))
            output.flush()
            os.fsync(output.fileno())
        try:
            current = target.lstat()
            if ((current.st_dev, current.st_ino, current.st_mode) != (info.st_dev, info.st_ino, info.st_mode)
                    or target.read_bytes() != original):
                raise ValueError("Analyzer drop-in changed during update")
            os.replace(temp, target)
        finally:
            temp.unlink(missing_ok=True)
    except (OSError, UnicodeError, ValueError) as error:
        parser.exit(2, f"{error}\n")
    print("Updated hourly capture ordering. Reload the user systemd manager.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
