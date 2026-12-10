#!/usr/bin/env python3
"""Restore the jury snapshot into a dedicated local Compose project and start it."""

import argparse
import fcntl
import gzip
import hashlib
import json
import re
import secrets
import shutil
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

import jury_demo as demo

ROOT = demo.ROOT
DATA = ROOT / "jury-data"
RUNTIME = ROOT / ".jury-runtime"
LAYERS = (*demo.LAYERS, "compose.observability.yaml", "compose.jury-snapshot.yaml")
RAW = {
    "kafka": "kafka-data",
    "grafana": "grafana-data",
    "prometheus": "prometheus-data",
    "loki": "loki-data",
}


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


SNAPSHOT_REPO = "github.com/akkne/burmalstu-jury-data"
SNAPSHOT_TAG = "jury-2026-12-10"
SNAPSHOT_ASSET = "burmalstu-jury-9c8ac1d.tar.gz"
SNAPSHOT_SHA256 = "5bd5dad01a662a1c16cfad877aa94224bb285314f13950cf631277182de89d92"


def load_snapshot():
    manifest = DATA / "manifest.json"
    if manifest.is_file():
        return json.loads(manifest.read_text())
    DATA.mkdir(mode=0o700, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=DATA) as directory:
        stage = Path(directory)
        print("Скачиваем комплект жюри с GitHub.", flush=True)
        try:
            subprocess.run(
                [
                    "gh",
                    "release",
                    "download",
                    SNAPSHOT_TAG,
                    "--repo",
                    SNAPSHOT_REPO,
                    "--pattern",
                    SNAPSHOT_ASSET,
                    "--dir",
                    str(stage),
                ],
                check=True,
            )
        except (FileNotFoundError, subprocess.CalledProcessError) as error:
            raise RuntimeError(
                "Для загрузки нужен GitHub CLI (gh) с доступом на чтение к "
                "akkne/burmalstu-jury-data. Выполните gh auth login или распакуйте "
                "готовый комплект из закрытого релиза."
            ) from error
        asset = stage / SNAPSHOT_ASSET
        if digest(asset) != SNAPSHOT_SHA256:
            raise ValueError("Не совпала контрольная сумма архива GitHub")
        with tarfile.open(asset, "r:gz") as archive:
            prefix = "burmalstu/jury-data/"
            for member in archive:
                if not member.name.startswith(prefix) or not member.isfile():
                    continue
                name = member.name[len(prefix) :]
                if (
                    not name
                    or Path(name).name != name
                    or name in (SNAPSHOT_ASSET, "telegram.token")
                ):
                    raise ValueError("Неожиданный файл в комплекте жюри")
                dest = stage / name
                with archive.extractfile(member) as source, dest.open("xb") as target:
                    shutil.copyfileobj(source, target)
                dest.chmod(0o600)
        staged_manifest = stage / "manifest.json"
        snapshot = json.loads(staged_manifest.read_text())
        for name, checksum in snapshot["sha256"].items():
            if Path(name).name != name or digest(stage / name) != checksum:
                raise ValueError(f"Не совпала контрольная сумма {name}")
            target = DATA / name
            if target.is_symlink() or (target.exists() and digest(target) != checksum):
                raise ValueError(f"В каталоге jury-data уже есть другой файл {name}")
        for name in snapshot["sha256"]:
            (stage / name).replace(DATA / name)
        staged_manifest.replace(manifest)
        return snapshot


def unpack_catalog(name):
    target = RUNTIME / name
    if target.is_dir():
        return
    with tempfile.TemporaryDirectory(dir=RUNTIME) as temp:
        staging = Path(temp) / name
        staging.mkdir(mode=0o755)
        with tarfile.open(DATA / (name + ".tar.gz")) as archive:
            for entry in archive:
                path = Path(entry.name)
                if (
                    path.is_absolute()
                    or ".." in path.parts
                    or not (entry.isfile() or entry.isdir())
                ):
                    raise ValueError(f"Недопустимый путь каталога: {entry.name}")
                archive.extract(entry, staging, set_attrs=False)
                (staging / path).chmod(0o755 if entry.isdir() else 0o644)
        staging.rename(target)


def telegram_environment():
    path = DATA / "telegram.token"
    if not path.exists() or not (token := path.read_text().strip()):
        return {}
    if not re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]+", token):
        raise ValueError("Проверьте формат jury-data/telegram.token")
    try:
        with urlopen(
            f"https://api.telegram.org/bot{token}/getMe", timeout=15
        ) as result:
            name = json.load(result)["result"]["username"]
    except (URLError, OSError, ValueError, KeyError, TypeError):
        raise RuntimeError(
            "Telegram не подтвердил токен из jury-data/telegram.token"
        ) from None
    return {
        "TELEGRAM_ENABLED": "true",
        "TELEGRAM_BOT_NAME": name,
        "TELEGRAM_BOT_TOKEN": token,
    }


class Stack:
    def __init__(self, path, telegram):
        self.command = demo.compose_command(path, LAYERS)
        self.env = {**demo.compose_environment(), **telegram}
        self.config = json.loads(
            self.compose("config", "--format", "json", capture_output=True).stdout
        )
        self.project = self.config["name"]
        if not re.fullmatch(r"burmalstu-jury-[0-9a-f]{12}", self.project):
            raise ValueError("Некорректное имя проекта жюри")

    def compose(self, *args, **kwargs):
        return subprocess.run(
            [*self.command, *args], cwd=ROOT, env=self.env, check=True, **kwargs
        )

    def put_volume(self, key, file, command):
        name = self.config["volumes"][key]["name"]
        if name != f"{self.project}_{key}":
            raise ValueError(f"Ожидался отдельный том для {key}")
        subprocess.run(
            [
                "docker",
                "volume",
                "create",
                "--label",
                f"com.docker.compose.project={self.project}",
                "--label",
                f"com.docker.compose.volume={key}",
                name,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        labels = (
            json.loads(
                subprocess.check_output(
                    [
                        "docker",
                        "volume",
                        "inspect",
                        "--format",
                        "{{json .Labels}}",
                        name,
                    ]
                )
            )
            or {}
        )
        if (
            labels.get("com.docker.compose.project") != self.project
            or labels.get("com.docker.compose.volume") != key
        ):
            raise RuntimeError(f"Том {name} не принадлежит стенду жюри")
        with (DATA / file).open("rb") as src:
            subprocess.run(
                [
                    "docker",
                    "run",
                    "--rm",
                    "-i",
                    "--network",
                    "none",
                    "--mount",
                    f"type=volume,source={name},target=/restore",
                    "--entrypoint",
                    "sh",
                    "postgres:17",
                    "-ec",
                    command,
                ],
                stdin=src,
                check=True,
            )

    def search(self, index, endpoint, method, data=None, mime="application/json"):
        args = [
            "exec",
            "-T",
            "context-search",
            "curl",
            "--silent",
            "--show-error",
            "--fail",
            "-X",
            method,
            "-H",
            f"Content-Type: {mime}",
        ]
        if data is not None:
            args.extend(["--data-binary", "@-"])
        return json.loads(
            self.compose(
                *args,
                f"http://localhost:9200/{index}/{endpoint}",
                input=data,
                capture_output=True,
            ).stdout
        )

    def restore(self, m):
        for service, key in RAW.items():
            extract = "tar -xzpf - --numeric-owner -C /restore"
            if service == "grafana":
                # Grafana installs plugins for the target CPU on first startup.
                extract = (
                    'if [ "$(uname -m)" = x86_64 ]; then '
                    + extract
                    + "; else "
                    + extract
                    + " --exclude='./plugins/*'; fi"
                )
            self.put_volume(key, service + ".tar.gz", extract)
        self.put_volume(
            "portal-data",
            "portal.sqlite3",
            "cat > /restore/portal.sqlite3 && chown 10001:999 /restore /restore/portal.sqlite3",
        )
        for service in m["redis"]:
            self.put_volume(
                service.removesuffix("-redis") + "-rdb",
                service + ".rdb",
                "cat > /restore/dump.rdb && chmod 644 /restore/dump.rdb",
            )
        print("Запускаем хранилища и восстанавливаем базы.", flush=True)
        self.compose(
            "up",
            "-d",
            "--wait",
            "--wait-timeout",
            "300",
            *m["postgres"],
            *m["mongo"],
            "context-search",
        )
        for service, dbs in m["postgres"].items():
            for db in dbs:
                with (DATA / f"{service}.{db}.pgdump").open("rb") as src:
                    self.compose(
                        "exec",
                        "-T",
                        service,
                        "sh",
                        "-ec",
                        "exec pg_restore --clean --if-exists --no-owner --no-acl "
                        '--single-transaction --exit-on-error -U "$POSTGRES_USER" -d "$1"',
                        "--",
                        db,
                        stdin=src,
                    )
        for service, dbs in m["mongo"].items():
            self.compose("run", "--rm", "--no-deps", service + "-init")
            for db in dbs:
                with (DATA / f"{service}.{db}.archive.gz").open("rb") as src:
                    self.compose(
                        "exec",
                        "-T",
                        service,
                        "sh",
                        "-ec",
                        "exec mongorestore --quiet --drop --stopOnError --archive --gzip "
                        '--username "$MONGO_INITDB_ROOT_USERNAME" --password '
                        '"$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin '
                        '--nsInclude "$1.*"',
                        "--",
                        db,
                        stdin=src,
                    )
        existing = self.search("_cat", "indices?format=json&h=index", "GET")
        for index in m["indices"]:
            if index not in {row["index"] for row in existing}:
                self.search(
                    index, "", "PUT", (DATA / (index + ".index.json")).read_bytes()
                )
            with gzip.open(DATA / (index + ".bulk.gz"), "rb") as records:
                batch = bytearray()
                for action in records:
                    batch.extend(action + next(records))
                    if len(batch) >= 1024 * 1024:
                        self.bulk(index, bytes(batch))
                        batch.clear()
                if batch:
                    self.bulk(index, bytes(batch))
        for service, buckets in (("minio", []), ("news-minio", ["news"])):
            inventory = json.loads((DATA / (service + ".s3.json")).read_text())
            if inventory != {"buckets": buckets, "objects": 0}:
                raise ValueError(f"Нужен импорт объектов {service}")
        self.compose(
            "up", "-d", "--wait", "--wait-timeout", "120", "minio", "news-minio"
        )
        self.compose("run", "--rm", "--no-deps", "news-minio-init")

    def bulk(self, index, data):
        response = self.search(
            index,
            "_bulk?refresh=true&filter_path=errors",
            "POST",
            data,
            "application/x-ndjson",
        )
        if response["errors"]:
            raise RuntimeError(f"Ошибка восстановления документов {index}")


def snapshot_stack(telegram: dict[str, str]) -> Stack:
    env = RUNTIME / "stand.env"
    if not env.exists():
        demo.create_env(
            env,
            {
                "GRAFANA_ADMIN_PASSWORD": secrets.token_hex(24),
                "LIBRARY_METADATA_DIR": "./.jury-runtime/library",
                "BMSTU_GROUPS_FILE": "./.jury-runtime/schedule/bmstu-schedule.json",
            },
        )
    return Stack(env, telegram)


def main() -> None:
    parser = argparse.ArgumentParser(description="Стенд жюри со снимком данных")
    parser.add_argument(
        "action",
        nargs="?",
        choices=("start", "build", "demo"),
        default="start",
        help="start — запуск со снимком, build — подготовка образов, demo — стенд на пустых базах",
    )
    parser.add_argument("args", nargs=argparse.REMAINDER)
    options = parser.parse_args()
    if options.action == "demo":
        demo.main(options.args)
        return
    if options.args:
        parser.error("Дополнительные аргументы поддерживает только команда demo.")

    RUNTIME.mkdir(mode=0o700, exist_ok=True)
    with (RUNTIME / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        stack = snapshot_stack(telegram_environment() if options.action == "start" else {})
        if options.action == "build":
            stack.compose("build")
            services = stack.config["services"]
            built_images = {s.get("image") for s in services.values() if "build" in s}
            external = [
                name for name, service in services.items()
                if "build" not in service and service["image"] not in built_images
            ]
            if external:
                stack.compose("pull", *external)
            return
        m = load_snapshot()
        if m["schema"] != 1:
            raise ValueError("Неизвестный формат снимка")
        for name, want in m["sha256"].items():
            if Path(name).name != name or digest(DATA / name) != want:
                raise ValueError(f"Не совпала контрольная сумма {name}")
        for name in ("schedule", "library"):
            unpack_catalog(name)
        state = RUNTIME / "restore.json"
        identity = {
            "project": stack.project,
            "manifest": digest(DATA / "manifest.json"),
        }
        record = json.loads(state.read_text()) if state.exists() else {}
        volumes = set(
            subprocess.check_output(
                [
                    "docker",
                    "volume",
                    "ls",
                    "-q",
                    "--filter",
                    f"label=com.docker.compose.project={stack.project}",
                ],
                text=True,
            ).splitlines()
        )
        if record and record["identity"] != identity:
            raise RuntimeError(
                "Снимок или проект изменился. Для нового стенда используйте отдельную копию репозитория."
            )
        if not record and volumes:
            raise RuntimeError(
                "Обнаружены существующие тома без отметки восстановления."
            )

        def mark(status, expected):
            tmp = state.with_suffix(".tmp")
            tmp.write_text(
                json.dumps(
                    {
                        "identity": identity,
                        "status": status,
                        "volumes": sorted(expected),
                    }
                )
            )
            tmp.replace(state)

        if record.get("status") == "ready":
            if missing := set(record["volumes"]) - volumes:
                raise RuntimeError(
                    "Отсутствуют тома восстановленного стенда: "
                    + ", ".join(sorted(missing))
                )
        else:
            mark("restoring", [])
            stack.restore(m)
            volumes = subprocess.check_output(
                [
                    "docker",
                    "volume",
                    "ls",
                    "-q",
                    "--filter",
                    f"label=com.docker.compose.project={stack.project}",
                ],
                text=True,
            ).splitlines()
            mark("ready", volumes)
        model = stack.config["services"]["ai-call-service"]["environment"]["LLM_MODEL"]
        print(f"Запускаем Ollama и проверяем наличие модели {model}.")
        stack.compose("up", "-d", "--wait", "--wait-timeout", "150", "ollama")
        stack.compose(
            "exec",
            "-T",
            "ollama",
            "sh",
            "-ec",
            'ollama show "$1" >/dev/null 2>&1 || exec ollama pull "$1"',
            "--",
            model,
        )
        stack.compose("exec", "-T", "ollama", "ollama", "show", model)
        stack.compose("up", "-d", "--build", "--wait", "--wait-timeout", "600")
        demo.wait_http(demo.GATEWAY + "/health/ready", 120)
        demo.wait_http(demo.PORTAL + "/", 120)
        demo.wait_http(demo.PORTAL + "/health/news/ready", 120)
        demo.wait_http(demo.GATEWAY + "/health/assistant/ready", 600)
        with tempfile.TemporaryDirectory() as temp:
            ca = Path(temp) / "root.crt"
            stack.compose(
                "cp", "live-edge:/data/caddy/pki/authorities/local/root.crt", str(ca)
            )
            for route in ("/auth", "/calls"):
                demo.wait_http(demo.LKS + route, 120, ca)
        print(
            f"Стенд готов. Портал {demo.PORTAL}, вход {demo.LKS}/auth, звонки {demo.LKS}/calls."
        )


if __name__ == "__main__":
    try:
        main()
    except (
        OSError,
        RuntimeError,
        ValueError,
        KeyError,
        subprocess.CalledProcessError,
    ) as error:
        sys.exit(f"Ошибка запуска: {error}")
