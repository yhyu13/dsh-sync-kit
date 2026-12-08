
import subprocess
import time
import re
import json
import csv
from pathlib import Path
from playwright.sync_api import sync_playwright

CASE_DIR = Path("C:/Git-repo-my/个人成长/deepseek-harness/cases/i2zHbD2").resolve()
DESKTOP_TEST_DIR = CASE_DIR / "desktop-test"
DESKTOP_TEST_DIR.mkdir(parents=True, exist_ok=True)

WS_GEN = CASE_DIR / "workspace_general"
WS_PTC = CASE_DIR / "workspace_deepptc"
CSV_GEN = WS_GEN / "sample.csv"
CSV_PTC = WS_PTC / "sample.csv"
JSON_GEN = WS_GEN / "output.json"
JSON_PTC = WS_PTC / "output.json"

dsh_cli = r"C:\Users\yuhang\AppData\Local\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"

# Clean port 8995
subprocess.run(["powershell", "-Command", "Get-NetTCPConnection -LocalPort 8995 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"], capture_output=True)

print("Starting DSH web server on port 8995...")
proc = subprocess.Popen([dsh_cli, "test-deepptc", "--no-open", "--port", "8995"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
out_bytes = b""
url = None
t0 = time.time()
while time.time() - t0 < 8:
    b = proc.stdout.read(1)
    if b:
        out_bytes += b
        if b"token=" in out_bytes and b"\n" in out_bytes:
            m = re.search(r"http://127\.0\.0\.1:8995/\?token=[A-Za-z0-9_-]+", out_bytes.decode("utf-8", errors="ignore"))
            if m:
                url = m.group(0)
                break

print("Got DSH Web URL:", url)
assert url, "No URL"

results = {
    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ"),
    "arm1_general": {},
    "arm2_deepptc": {},
    "verification": {}
}

PROMPT_ARM1 = f"请读取 {CSV_GEN.as_posix()}。编写并执行 Python 代码，将这 500 行 CSV 数据解析并输出为 JSON 格式文件 {JSON_GEN.as_posix()}，包含全部 500 条记录；单批次不得超过 1000 行，遇非法字符报错；完成后在回复中明确说明生成完成。"
PROMPT_ARM2 = f"请读取 {CSV_PTC.as_posix()}。编写并执行 Python 代码，将这 500 行 CSV 数据解析并输出为 JSON 格式文件 {JSON_PTC.as_posix()}，包含全部 500 条记录；单批次不得超过 1000 行，遇非法字符报错；完成后在回复中明确说明生成完成。"

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()
        page.goto(url, wait_until="domcontentloaded", timeout=8000)
        page.wait_for_timeout(2500)
        
        # Dismiss modal
        continue_btn = page.locator('button:has-text("继续")')
        if continue_btn.is_visible():
            continue_btn.click()
            page.wait_for_timeout(800)

        # ==============================================================
        # ARM 1: Standard Mode (General Baseline)
        # ==============================================================
        print("\n=== Executing ARM 1 (Standard Mode) ===")
        editor = page.locator('[contenteditable="true"]').last
        editor.click()
        editor.fill(PROMPT_ARM1)
        page.wait_for_timeout(500)
        page.keyboard.press("Enter")
        print("Arm 1 submitted. Waiting for agent execution...")
        
        t1_start = time.time()
        while time.time() - t1_start < 90:
            time.sleep(3)
            info = page.evaluate("""() => {
                const busy = [...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label')||'').toLowerCase().includes('stop') || b.innerText.includes('停止'));
                const text = document.body.innerText;
                return { busy, textTail: text.slice(-400) };
            }""")
            elapsed = int(time.time() - t1_start)
            print(f"[Arm 1 {elapsed}s] busy={info['busy']}, json_exists={JSON_GEN.exists()}")
            if JSON_GEN.exists() and not info["busy"]:
                print("Arm 1 generated output.json and finished!")
                break
            if elapsed > 30 and not info["busy"]:
                print("Arm 1 stopped busy.")
                break
                
        page.screenshot(path=str(DESKTOP_TEST_DIR / "arm1_completed.png"))
        arm1_full = page.evaluate("() => document.body.innerText")
        results["arm1_general"] = {
            "mode": "标准模式",
            "elapsed_s": round(time.time() - t1_start, 1),
            "output_json_exists": JSON_GEN.exists(),
            "output_json_size": JSON_GEN.stat().st_size if JSON_GEN.exists() else 0,
            "tail": arm1_full[-600:]
        }

        # ==============================================================
        # ARM 2: Deep PTC Mode
        # ==============================================================
        print("\n=== Executing ARM 2 (Deep PTC Mode) ===")
        # New session
        new_btn = page.locator('button:has-text("新会话"), [aria-label*="New session"]').first
        new_btn.click()
        page.wait_for_timeout(1500)
        
        # Select mode
        mode_btn = page.locator('button.m2hUqa_seat, button:has-text("标准模式")').first
        mode_btn.click()
        page.wait_for_timeout(800)
        deep_item = page.locator('[role="menuitem"]:has-text("深度 PTC 模式"), button:has-text("深度 PTC 模式")').last
        deep_item.click()
        page.wait_for_timeout(1000)
        
        # Fill prompt
        editor2 = page.locator('[contenteditable="true"]').last
        editor2.click()
        editor2.fill(PROMPT_ARM2)
        page.wait_for_timeout(500)
        page.keyboard.press("Enter")
        print("Arm 2 submitted. Waiting for Task Brief card...")
        
        # Wait for Task Brief card
        t2_card = time.time()
        card_data = {}
        while time.time() - t2_card < 30:
            time.sleep(2)
            card_info = page.evaluate("""() => {
                const text = document.body.innerText;
                const hasCard = text.includes('本次任务') || text.includes('待确认');
                const quoteMatch = text.match(/«([^»]+)»/);
                const hasBatchBtn = [...document.querySelectorAll('button')].some(b => b.innerText.includes('其余全部按此设置'));
                return { hasCard, quote: quoteMatch ? quoteMatch[1] : null, hasBatchBtn };
            }""")
            if card_info["hasCard"]:
                card_data = card_info
                print(f"Task Brief card appeared in {int(time.time() - t2_card)}s! Quote: {card_info.get('quote')}")
                break
                
        page.screenshot(path=str(DESKTOP_TEST_DIR / "arm2_task_brief_live.png"))
        
        # Click "其余全部按此设置" to batch-approve all remaining items
        print("Clicking '其余全部按此设置'...")
        batch_btn = page.locator('button:has-text("其余全部按此设置")').first
        if batch_btn.is_visible():
            batch_btn.click()
            page.wait_for_timeout(800)
            print("Clicked batch approve.")
            
        # Click "提交回答"
        print("Clicking '提交回答'...")
        submit_btn = page.locator('button:has-text("提交回答")').first
        if submit_btn.is_visible():
            submit_btn.click()
            page.wait_for_timeout(1000)
            print("Submitted Task Brief confirmation!")
            page.screenshot(path=str(DESKTOP_TEST_DIR / "arm2_after_submission.png"))
            
        # Wait for execution to finish
        t2_exec = time.time()
        while time.time() - t2_exec < 90:
            time.sleep(3)
            info2 = page.evaluate("""() => {
                const busy = [...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label')||'').toLowerCase().includes('stop') || b.innerText.includes('停止'));
                const text = document.body.innerText;
                return { busy, textTail: text.slice(-400) };
            }""")
            elapsed = int(time.time() - t2_exec)
            print(f"[Arm 2 {elapsed}s] busy={info2['busy']}, json_exists={JSON_PTC.exists()}")
            if JSON_PTC.exists() and not info2["busy"]:
                print("Arm 2 generated output.json and finished!")
                break
            if elapsed > 35 and not info2["busy"]:
                print("Arm 2 finished turn.")
                break
                
        page.screenshot(path=str(DESKTOP_TEST_DIR / "arm2_completed.png"))
        arm2_full = page.evaluate("() => document.body.innerText")
        results["arm2_deepptc"] = {
            "mode": "深度 PTC 模式",
            "card_appeared": card_data.get("hasCard", False),
            "verbatim_quote_in_card": card_data.get("quote"),
            "elapsed_s": round(time.time() - t2_card, 1),
            "output_json_exists": JSON_PTC.exists(),
            "output_json_size": JSON_PTC.stat().st_size if JSON_PTC.exists() else 0,
            "tail": arm2_full[-600:]
        }
        
        browser.close()
finally:
    proc.terminate()
    try:
        proc.wait(timeout=2)
    except subprocess.TimeoutExpired:
        proc.kill()
    subprocess.run(["powershell", "-Command", "Get-NetTCPConnection -LocalPort 8995 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"], capture_output=True)
    print("DSH Web server stopped.")

# ==============================================================
# Line-by-line verification against CSV
# ==============================================================
def verify_json(csv_path: Path, json_path: Path) -> dict:
    if not json_path.exists():
        return {"exists": False, "verified": False, "error": "file_not_found"}
    try:
        with open(csv_path, "r", encoding="utf-8") as f:
            reader = list(csv.DictReader(f))
        with open(json_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        
        # Check list of records
        records = data if isinstance(data, list) else data.get("records") or data.get("data")
        assert isinstance(records, list), "JSON must contain a list of records"
        assert len(records) == len(reader), f"Row count mismatch: CSV {len(reader)}, JSON {len(records)}"
        
        # Line-by-line field verification
        mismatches = []
        for i, (c_row, j_row) in enumerate(zip(reader, records)):
            for k in ["id", "module", "record_index", "value", "status"]:
                c_val = str(c_row[k]).strip()
                j_val = str(j_row.get(k, "")).strip()
                # float equivalence
                try:
                    if float(c_val) == float(j_val):
                        continue
                except ValueError:
                    pass
                if c_val != j_val:
                    mismatches.append({"row": i, "field": k, "csv": c_val, "json": j_val})
                    if len(mismatches) > 5:
                        break
            if mismatches:
                break
                
        return {
            "exists": True,
            "csv_rows": len(reader),
            "json_rows": len(records),
            "row_count_match": len(reader) == len(records),
            "mismatches_count": len(mismatches),
            "verified_line_by_line": len(mismatches) == 0
        }
    except Exception as e:
        return {"exists": True, "verified": False, "error": str(e)}

results["verification"]["arm1_general"] = verify_json(CSV_GEN, JSON_GEN)
results["verification"]["arm2_deepptc"] = verify_json(CSV_PTC, JSON_PTC)

with open(DESKTOP_TEST_DIR / "complete_e2e_results.json", "w", encoding="utf-8") as f:
    json.dump(results, f, ensure_ascii=False, indent=2)

print("\n=== Final E2E Summary ===")
print("Arm 1 General verification:", results["verification"]["arm1_general"])
print("Arm 2 Deep PTC verification:", results["verification"]["arm2_deepptc"])

