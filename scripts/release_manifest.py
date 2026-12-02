import hashlib
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
result = subprocess.run(
    ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    cwd=ROOT,
    check=True,
    capture_output=True,
)
paths = result.stdout.decode().strip("\0").split("\0")
names = sorted(set(paths))
lines = []

for name in names:
    path = ROOT / name

    if name and name != "SHA256SUMS" and path.is_file():
        content = path.read_bytes()
        digest = hashlib.sha256(content).hexdigest()
        lines.append(f"{digest}  {name}\n")

(ROOT / "SHA256SUMS").write_text("".join(lines))
print(f"Recorded {len(lines)} public files in SHA256SUMS")
