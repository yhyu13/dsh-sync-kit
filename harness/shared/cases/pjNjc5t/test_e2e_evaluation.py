
import json
import os
import sqlite3
import sys
import time
import urllib.request
import urllib.error

ORIGIN = "http://127.0.0.1:8775"
DATA_DIR = r"C:\Git-repo-my\个人成长\deepseek-harness\cases\pjNjc5t\isolated_data"
REPO_DIR = r"C:\Git-repo-my\个人成长\deepseek-harness\cases\pjNjc5t\SynapseVault"

sys.path.insert(0, REPO_DIR)
os.environ["PYTHONPATH"] = REPO_DIR
os.environ["LLM_MEMORY_DATA_DIR"] = DATA_DIR

from llm_memory.core.platform_paths import load_protected_text, default_token_path
from llm_memory.clients.http_client import MemoryHttpClient

def run_tests():
    results = {}
    
    # 1. Check health
    with urllib.request.urlopen(f"{ORIGIN}/v1/health") as resp:
        health = json.loads(resp.read().decode("utf-8"))
    results["health"] = health
    print(f"[1] Health check: {health}")
    
    # 2. Load admin token from DPAPI
    token = load_protected_text(default_token_path(DATA_DIR))
    assert token, "Admin token must exist in DPAPI file"
    client = MemoryHttpClient(base_url=ORIGIN, token=token)
    
    # 3. Session A: Add synthetic fact and updatable constraint
    res1 = client.request("POST", "/v1/memories", {
        "content": "项目 pjNjc5t 编译构建矩阵必须完全排除 musl-libc，主分支只保留 glibc 64位构建目标。",
        "scope": "project:pjNjc5t",
        "kind": "user_profile",
        "topic": "build-matrix",
        "search_terms": ["pjNjc5t", "编译矩阵", "musl-libc", "glibc", "build matrix"]
    })
    mid1 = res1["id"]
    results["session_a_fact1"] = res1
    
    res2 = client.request("POST", "/v1/memories", {
        "content": "测试环境变量 PJN_CACHE_SIZE 初始设为 256MB。",
        "scope": "project:pjNjc5t",
        "kind": "user_profile",
        "topic": "cache-config",
        "search_terms": ["pjNjc5t", "PJN_CACHE_SIZE", "缓存大小", "cache config"]
    })
    mid2 = res2["id"]
    results["session_a_fact2"] = res2
    print(f"[2] Created Memory 1 (ID={mid1}), Memory 2 (ID={mid2})")
    
    # 4. Verify SQLite persistence on disk
    db_path = os.path.join(DATA_DIR, "memory_v2.sqlite3")
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    cur.execute("SELECT id, content, scope, status, version FROM memories WHERE id IN (?, ?)", (mid1, mid2))
    rows = cur.fetchall()
    conn.close()
    assert len(rows) == 2, "Both memories must be persisted in SQLite"
    results["sqlite_rows"] = [
        {"id": r[0], "content": r[1], "scope": r[2], "status": r[3], "version": r[4]}
        for r in rows
    ]
    print(f"[3] SQLite persisted rows: {results['sqlite_rows']}")
    
    # 5. Session B (Independent query / recall in project:pjNjc5t scope)
    t_start = time.perf_counter()
    recall_res = client.request("POST", "/v1/recall-packet", {
        "query": "请问当前项目 pjNjc5t 在编译目标和缓存大小上有哪些要求？",
        "scope": "project:pjNjc5t",
        "limit": 3
    })
    recall_ms = (time.perf_counter() - t_start) * 1000.0
    results["session_b_recall"] = recall_res
    results["session_b_latency_ms"] = round(recall_ms, 2)
    packet_text = recall_res.get("dynamic_packet", "")
    packet_len_chars = len(packet_text)
    # estimate tokens ~ UTF-8 bytes / 3.8
    est_tokens = len(packet_text.encode('utf-8')) / 3.8
    results["session_b_chars"] = packet_len_chars
    results["session_b_est_tokens"] = round(est_tokens, 1)
    results["session_b_items_count"] = len(recall_res.get("items", []))
    print(f"[4] Session B Recall ({recall_ms:.2f} ms): {len(recall_res.get('items', []))} items, {packet_len_chars} chars, ~{est_tokens:.1f} tokens")
    print(f"    Recall packet snippet: {packet_text[:200]}...")
    
    # 6. Abstention check (irrelevant query)
    t_abs = time.perf_counter()
    abs_res = client.request("POST", "/v1/recall-packet", {
        "query": "今天北京天气怎么样？有没有下雨？",
        "scope": "project:pjNjc5t",
        "limit": 3
    })
    abs_ms = (time.perf_counter() - t_abs) * 1000.0
    results["abstention_items_count"] = len(abs_res.get("items", []))
    results["abstention_latency_ms"] = round(abs_ms, 2)
    results["abstention_reason"] = abs_res.get("reason", "")
    print(f"[5] Abstention test: {len(abs_res.get('items', []))} items returned, reason='{abs_res.get('reason')}' ({abs_ms:.2f} ms)")
    
    # 7. Update constraint (Session C): PJN_CACHE_SIZE updated to 512MB
    correct_res = client.request("POST", f"/v1/memories/{mid2}/correct", {
        "content": "测试环境变量 PJN_CACHE_SIZE 已更新提升为 512MB，废弃旧的 256MB 设定。",
        "expected_version": 1,
        "search_terms": ["pjNjc5t", "PJN_CACHE_SIZE", "缓存大小", "512MB", "cache config"]
    })
    results["update_result"] = correct_res
    mid2_new = correct_res["id"]
    print(f"[6] Updated Memory {mid2} -> New Memory ID={mid2_new}")
    
    # 8. Query again after update: verify new constraint is retrieved and old is not
    recall_c = client.request("POST", "/v1/recall-packet", {
        "query": "PJN_CACHE_SIZE 环境变量应该设多大？",
        "scope": "project:pjNjc5t",
        "limit": 3
    })
    items_c = recall_c.get("items", [])
    results["session_c_items"] = items_c
    results["session_c_packet"] = recall_c.get("dynamic_packet", "")
    packet_c = recall_c.get("dynamic_packet", "")
    assert "512MB" in packet_c, "Updated 512MB constraint must be in dynamic_packet"
    assert "初始设为 256MB" not in packet_c, "Old 256MB constraint must not be in dynamic_packet"
    print(f"[7] Session C Post-Update: Packet correctly contains 512MB and excludes 256MB!")
    print(f"    Packet: {packet_c}")
    
    with open("eval_results.json", "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    print("[SUCCESS] All evaluation steps completed and saved to eval_results.json")

if __name__ == "__main__":
    run_tests()

