
import json
import os
import subprocess
import sys
import time
import urllib.request

ORIGIN = "http://127.0.0.1:8775"
DATA_DIR = r"C:\Git-repo-my\个人成长\deepseek-harness\cases\pjNjc5t\isolated_data"
REPO_DIR = r"C:\Git-repo-my\个人成长\deepseek-harness\cases\pjNjc5t\SynapseVault"

sys.path.insert(0, REPO_DIR)
os.environ["PYTHONPATH"] = REPO_DIR
os.environ["LLM_MEMORY_DATA_DIR"] = DATA_DIR

from llm_memory.core.platform_paths import load_protected_text, default_token_path, read_connection_info
from llm_memory.clients.http_client import MemoryHttpClient

conn_info = read_connection_info(DATA_DIR)
print(f"Current daemon connection info: {conn_info}")
pid = conn_info.get("pid")
assert pid, "PID must be present"

# Kill existing daemon
print(f"Killing daemon pid {pid}...")
subprocess.run(["taskkill", "/F", "/PID", str(pid)], capture_output=True)
time.sleep(1)

# Verify daemon is down
try:
    with urllib.request.urlopen(f"{ORIGIN}/v1/health", timeout=1) as resp:
        print("ERROR: Daemon still responded after kill")
except Exception as e:
    print(f"Daemon successfully stopped: {e}")

# Start fresh daemon process
print("Starting fresh daemon process...")
cmd = f'set PYTHONPATH={REPO_DIR}&& set LLM_MEMORY_DATA_DIR={DATA_DIR}&& conhost.exe --headless python -m llm_memory.clients.cli --data-dir "{DATA_DIR}" daemon --host 127.0.0.1 --port 8775'
subprocess.Popen(f'cmd.exe /c "{cmd}"', shell=True)
time.sleep(3)

# Verify health
with urllib.request.urlopen(f"{ORIGIN}/v1/health") as resp:
    health = json.loads(resp.read().decode("utf-8"))
print(f"New daemon health: {health}")

# Verify data intact after reboot
token = load_protected_text(default_token_path(DATA_DIR))
client = MemoryHttpClient(base_url=ORIGIN, token=token)
mem4 = client.request("GET", "/v1/memories/4")
print(f"Memory #4 content after restart: {mem4.get('content')}, version={mem4.get('version')}")
assert "512MB" in mem4.get("content", ""), "Memory must retain updated content after daemon restart"
print("[SUCCESS] Process restart and persistence verified 100%!")

