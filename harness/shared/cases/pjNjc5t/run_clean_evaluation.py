"""
Clean, self-contained, reproducible evaluation script for SynapseVault v1.0.0.
Resolves all paths dynamically relative to this script directory.
Manages its own isolated daemon process, test data, and lifecycle.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import time
import urllib.request
import urllib.error

CASE_DIR = Path(__file__).resolve().parent
REPO_DIR = (CASE_DIR / "SynapseVault").resolve()
DATA_DIR = CASE_DIR / "test_run_data"
PORT = 8779
ORIGIN = f"http://127.0.0.1:{PORT}"

# Setup environment for imports
sys.path.insert(0, str(REPO_DIR))
os.environ["PYTHONPATH"] = str(REPO_DIR)
os.environ["LLM_MEMORY_DATA_DIR"] = str(DATA_DIR)

from llm_memory.core.platform_paths import load_protected_text, default_token_path
from llm_memory.clients.http_client import MemoryHttpClient

def wait_for_health(timeout_s: float = 10.0) -> dict:
    t0 = time.monotonic()
    while time.monotonic() - t0 < timeout_s:
        try:
            with urllib.request.urlopen(f"{ORIGIN}/v1/health", timeout=1.0) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                if data.get("ok"):
                    return data
        except Exception:
            time.sleep(0.3)
    raise TimeoutError(f"Daemon at {ORIGIN} failed to become healthy within {timeout_s}s")

def spawn_daemon() -> subprocess.Popen:
    py_exe = sys.executable
    cmd = [
        py_exe, "-m", "llm_memory.clients.cli",
        "--data-dir", str(DATA_DIR),
        "daemon",
        "--host", "127.0.0.1",
        "--port", str(PORT)
    ]
    env = os.environ.copy()
    env["PYTHONPATH"] = str(REPO_DIR)
    env["LLM_MEMORY_DATA_DIR"] = str(DATA_DIR)
    
    # On Windows, start with creationflags to allow clean process tree termination
    flags = 0
    if os.name == "nt":
        flags = subprocess.CREATE_NEW_PROCESS_GROUP
    
    proc = subprocess.Popen(
        cmd,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        creationflags=flags
    )
    return proc

def terminate_proc(proc: subprocess.Popen):
    if proc.poll() is None:
        if os.name == "nt":
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
        else:
            proc.terminate()
        try:
            proc.wait(timeout=3.0)
        except subprocess.TimeoutExpired:
            proc.kill()

def run():
    evidence = {
        "case_dir": str(CASE_DIR),
        "repo_dir": str(REPO_DIR),
        "data_dir": str(DATA_DIR),
        "port": PORT,
        "steps": {}
    }
    
    # 0. Clean isolated data directory
    if DATA_DIR.is_symlink() or DATA_DIR.resolve() != DATA_DIR:
        raise RuntimeError("test_run_data must resolve to the test directory inside this case")
    if DATA_DIR.exists():
        import shutil
        shutil.rmtree(DATA_DIR)
    DATA_DIR.mkdir()
    
    proc = spawn_daemon()
    try:
        # 1. Health check
        health = wait_for_health()
        evidence["steps"]["1_health"] = health
        rss_mb = health["data"]["rss_mb"]
        print(f"[OK] Health check: version={health['data']['version']}, rss_mb={rss_mb} MB")
        
        # 2. Issue bootstrap admin token
        bootstrap_cmd = [
            sys.executable, "-m", "llm_memory.clients.cli",
            "--data-dir", str(DATA_DIR),
            "token", "bootstrap"
        ]
        res = subprocess.run(bootstrap_cmd, capture_output=True, text=True, env=os.environ.copy())
        assert res.returncode == 0, f"Token bootstrap failed: {res.stderr}"
        bootstrap_data = json.loads(res.stdout)
        token = bootstrap_data["token"]
        evidence["steps"]["2_bootstrap"] = {
            "token_id": bootstrap_data["created"]["token_id"],
            "role": bootstrap_data["role"],
            "active": bootstrap_data["created"]["active"],
            "dpapi_token_file": str(Path(bootstrap_data["token_file"]).relative_to(CASE_DIR))
        }
        print(f"[OK] Admin token issued: {bootstrap_data['created']['token_id']}")
        
        client = MemoryHttpClient(base_url=ORIGIN, token=token)
        
        # 3. Session A: Insert synthetic facts with session_ref
        fact1_payload = {
            "content": "项目 pjNjc5t 编译构建矩阵必须完全排除 musl-libc，主分支只保留 glibc 64位构建目标。",
            "scope": "project:pjNjc5t",
            "kind": "user_profile",
            "topic": "build-matrix",
            "session_ref": "session-pjNjc5t-A",
            "search_terms": ["pjNjc5t", "编译矩阵", "musl-libc", "glibc", "build matrix"]
        }
        res1 = client.request("POST", "/v1/memories", fact1_payload)
        mid1 = res1["id"]
        
        fact2_payload = {
            "content": "测试环境变量 PJN_CACHE_SIZE 初始设为 256MB。",
            "scope": "project:pjNjc5t",
            "kind": "user_profile",
            "topic": "cache-config",
            "session_ref": "session-pjNjc5t-A",
            "search_terms": ["pjNjc5t", "PJN_CACHE_SIZE", "缓存大小", "cache config"]
        }
        res2 = client.request("POST", "/v1/memories", fact2_payload)
        mid2 = res2["id"]
        
        evidence["steps"]["3_session_a_write"] = {
            "memory_1": {"id": mid1, "scope": res1["scope"], "version": res1["version"], "session_ref": res1.get("session_ref")},
            "memory_2": {"id": mid2, "scope": res2["scope"], "version": res2["version"], "session_ref": res2.get("session_ref")}
        }
        print(f"[OK] Session A writes: Memory #{mid1} and #{mid2} created")
        
        # 4. Verify SQLite persistence on disk
        db_path = DATA_DIR / "memory_v2.sqlite3"
        assert db_path.is_file(), "SQLite DB file must exist"
        conn = sqlite3.connect(str(db_path))
        cur = conn.cursor()
        cur.execute("SELECT id, content, scope, status, version, session_ref FROM memories ORDER BY id ASC")
        rows = cur.fetchall()
        conn.close()
        evidence["steps"]["4_sqlite_records"] = [
            {"id": r[0], "content": r[1], "scope": r[2], "status": r[3], "version": r[4], "session_ref": r[5]}
            for r in rows
        ]
        assert len(rows) == 2, f"Expected 2 rows in DB, got {len(rows)}"
        print(f"[OK] SQLite DB confirmed: 2 rows stored on disk in {db_path.name}")
        
        # 5. Session B: Independent query & recall
        t_req_0 = time.perf_counter()
        recall_resp = client.request("POST", "/v1/recall-packet", {
            "query": "请问当前项目 pjNjc5t 在编译目标和缓存大小上有哪些要求？",
            "scope": "project:pjNjc5t",
            "limit": 3
        })
        client_latency_ms = (time.perf_counter() - t_req_0) * 1000.0
        server_elapsed_ms = recall_resp.get("elapsed_ms", 0.0)
        dynamic_packet = recall_resp.get("dynamic_packet", "")
        packet_chars = len(dynamic_packet)
        est_tokens = len(dynamic_packet.encode("utf-8")) / 3.8
        
        evidence["steps"]["5_session_b_recall"] = {
            "client_http_roundtrip_ms": round(client_latency_ms, 2),
            "server_internal_elapsed_ms": round(server_elapsed_ms, 2),
            "packet_chars": packet_chars,
            "est_tokens": round(est_tokens, 1),
            "items_count": len(recall_resp.get("items", [])),
            "items": recall_resp.get("items", []),
            "dynamic_packet": dynamic_packet
        }
        print(f"[OK] Session B Recall: server={server_elapsed_ms:.2f}ms, client_http={client_latency_ms:.2f}ms, {packet_chars} chars (~{est_tokens:.1f} tokens)")
        
        # 6. Abstention check: irrelevant small talk
        t_abs_0 = time.perf_counter()
        abs_resp = client.request("POST", "/v1/recall-packet", {
            "query": "今天北京天气怎么样？有没有下雨？",
            "scope": "project:pjNjc5t",
            "limit": 3
        })
        abs_client_ms = (time.perf_counter() - t_abs_0) * 1000.0
        evidence["steps"]["6_abstention"] = {
            "client_ms": round(abs_client_ms, 2),
            "server_elapsed_ms": abs_resp.get("elapsed_ms", 0.0),
            "items_count": len(abs_resp.get("items", [])),
            "reason": abs_resp.get("reason"),
            "dynamic_packet": abs_resp.get("dynamic_packet", "")
        }
        assert len(abs_resp.get("items", [])) == 0, "Abstention must return 0 items for irrelevant query"
        print(f"[OK] Abstention verified: 0 items returned (reason={abs_resp.get('reason')})")
        
        # 7. Update constraint (Session C): PJN_CACHE_SIZE updated to 512MB
        update_payload = {
            "content": "测试环境变量 PJN_CACHE_SIZE 已更新提升为 512MB。",
            "expected_version": 1,
            "topic": "cache-config",
            "search_terms": ["pjNjc5t", "PJN_CACHE_SIZE", "缓存大小", "512MB", "cache config"]
        }
        correct_resp = client.request("POST", f"/v1/memories/{mid2}/correct", update_payload)
        assert correct_resp["version"] == 2, "Updated memory version must be 2"
        evidence["steps"]["7_update_constraint"] = {
            "memory_id": mid2,
            "new_version": correct_resp["version"],
            "updated_content": correct_resp["content"]
        }
        print(f"[OK] Memory #{mid2} updated to version 2 (512MB)")
        
        # 8. Query again after update
        recall_c = client.request("POST", "/v1/recall-packet", {
            "query": "PJN_CACHE_SIZE 环境变量应该设多大？",
            "scope": "project:pjNjc5t",
            "limit": 3
        })
        pkt_c = recall_c.get("dynamic_packet", "")
        assert "512MB" in pkt_c, "Updated 512MB must be present in dynamic_packet"
        assert "256MB" not in pkt_c, "Deprecated 256MB must NOT be present in dynamic_packet"
        evidence["steps"]["8_post_update_recall"] = {
            "dynamic_packet": pkt_c,
            "contains_512MB": "512MB" in pkt_c,
            "contains_256MB": "256MB" in pkt_c,
            "items": recall_c.get("items", [])
        }
        print("[OK] Post-update recall verified: 512MB retrieved, 256MB completely excluded")
        
        # 9. Process restart and persistence test
        print("Testing process restart and disk persistence...")
        terminate_proc(proc)
        time.sleep(1.0)
        
        # Verify daemon is down
        daemon_down = False
        try:
            with urllib.request.urlopen(f"{ORIGIN}/v1/health", timeout=1.0) as resp:
                pass
        except Exception:
            daemon_down = True
        assert daemon_down, "Daemon must be stopped before restart test"
        print("[OK] First daemon terminated cleanly")
        
        # Spawn fresh daemon pointing to SAME data directory
        proc = spawn_daemon()
        health_reboot = wait_for_health()
        print(f"[OK] Second daemon started: version={health_reboot['data']['version']}, rss_mb={health_reboot['data']['rss_mb']} MB")
        
        # Read back memory #2 with fresh HTTP client connection
        client_after = MemoryHttpClient(base_url=ORIGIN, token=token)
        mem2_reboot = client_after.request("GET", f"/v1/memories/{mid2}")
        assert mem2_reboot["version"] == 2, "Memory version must remain 2 after reboot"
        assert "512MB" in mem2_reboot["content"], "Memory content must remain 512MB after reboot"
        evidence["steps"]["9_restart_persistence"] = {
            "first_daemon_terminated_cleanly": True,
            "second_daemon_health": health_reboot,
            "memory_readback": {
                "id": mem2_reboot["id"],
                "version": mem2_reboot["version"],
                "content": mem2_reboot["content"]
            }
        }
        print(f"[OK] Cold reboot persistence verified: Memory #{mid2} intact at version 2")
        
    finally:
        terminate_proc(proc)
        print("[OK] Test daemon process terminated cleanly")
    
    # Save structured evidence
    evidence_path = CASE_DIR / "reproduction_evidence.json"
    with open(evidence_path, "w", encoding="utf-8") as f:
        json.dump(evidence, f, ensure_ascii=False, indent=2)
    print(f"[SUCCESS] All tests completed! Evidence saved to {evidence_path.name}")

if __name__ == "__main__":
    run()

