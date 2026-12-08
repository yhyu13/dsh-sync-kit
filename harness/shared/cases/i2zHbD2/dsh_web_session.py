"""Start and clean up the DSH Web profile used by this case."""

import os
import queue
import re
import socket
import subprocess
import tempfile
import threading
from contextlib import contextmanager
from pathlib import Path

WEB_PORT = 8995
REDACTED_URL = f"http://127.0.0.1:{WEB_PORT}/?token=<LOCAL_WEB_TOKEN>"
TOKEN_QUERY = re.compile(r"([?&]token=)[A-Za-z0-9_-]+")


def redact_web_token(text):
    return TOKEN_QUERY.sub(r"\1<LOCAL_WEB_TOKEN>", text)


def response_excerpt(text):
    relevant = re.split(r"(?:\r?\n|\\n)SSH 连接", text, maxsplit=1)[0]
    return redact_web_token(relevant)[-2000:]


def require_free_port(port):
    with socket.socket() as probe:
        if os.name == "nt":
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            probe.bind(("127.0.0.1", port))
        except OSError as error:
            raise RuntimeError(f"DSH test port {port} is already occupied") from error


def new_capture_directory(case_dir, name):
    root = case_dir / "reruns"
    if root.resolve() != root:
        raise RuntimeError("reruns must resolve to a directory inside the case")
    root.mkdir(exist_ok=True)
    return Path(tempfile.mkdtemp(prefix=f"{name}-", dir=root))


@contextmanager
def start_dsh_web():
    require_free_port(WEB_PORT)
    cli = Path(os.environ["LOCALAPPDATA"]) / "Programs/DeepSeek Harness/resources/runtime/cli/bin/dsh.cmd"
    if not cli.is_file():
        raise FileNotFoundError("The installed DeepSeek Harness CLI is missing from LOCALAPPDATA")

    args = [str(cli), "test-deepptc", "--no-open", "--port", str(WEB_PORT)]
    endpoint = re.compile(rf"http://127\.0\.0\.1:{WEB_PORT}/\?token=[A-Za-z0-9_-]+")
    ready = queue.Queue()
    with subprocess.Popen(
        args, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        encoding="utf-8", errors="replace",
        creationflags=subprocess.CREATE_NO_WINDOW,
    ) as proc:
        def read_startup():
            found = False
            for line in proc.stdout:
                if not found and (match := endpoint.search(line)):
                    ready.put(match.group())
                    found = True
            if not found:
                ready.put(None)

        try:
            threading.Thread(target=read_startup, daemon=True).start()
            try:
                url = ready.get(timeout=15)
            except queue.Empty:
                raise RuntimeError("DSH Web did not publish its URL within 15 seconds") from None
            if url is None or proc.poll() is not None:
                raise RuntimeError(f"DSH Web startup failed (exit code {proc.poll()})")
            yield proc, url
        except Exception as error:
            sanitized = redact_web_token(str(error))
            if sanitized != str(error):
                raise RuntimeError(sanitized) from None
            raise
        finally:
            if proc.poll() is None:
                try:
                    subprocess.run(
                        ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                        capture_output=True, timeout=5,
                        creationflags=subprocess.CREATE_NO_WINDOW,
                    )
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=5)
