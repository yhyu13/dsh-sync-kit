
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

# Remove any previous output.json
if JSON_GEN.exists(): JSON_GEN.unlink()
if JSON_PTC.exists(): JSON_PTC.unlink()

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
    "comparison": {}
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
        
        # Dismiss modal if present
        continue_btn = page.locator('button:has-text("继续")')
        if continue_btn.is_visible():
            continue_btn.click()
            page.wait_for_timeout(800)
            print("Modal dismissed.")

        # ==============================================================
        # ARM 1: Standard / General Baseline
        # ==============================================================
        print("\n=== Executing ARM 1 (Standard / General Baseline) ===")
        editor = page.locator('[contenteditable="true"]').last
        editor.click()
        editor.fill(PROMPT_ARM1)
        page.wait_for_timeout(500)
        page.screenshot(path=str(DESKTOP_TEST_DIR / "arm1_prompt_typed.png"))
        page.keyboard.press("Enter")
        print("Arm 1 prompt submitted.")
        
        t_arm1_start = time.time()
        arm1_done = False
        while time.time() - t_arm1_start < 60:
            time.sleep(3)
            info1 = page.evaluate("""() => {
                const busy = [...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label')||'').toLowerCase().includes('stop') || b.innerText.includes('停止'));
                const text = document.body.innerText;
                return { busy, tail: text.slice(-400) };
            }""")
            elapsed = int(time.time() - t_arm1_start)
            print(f"[Arm 1 {elapsed}s] busy={info1['busy']}, json_exists={JSON_GEN.exists()}")
            if JSON_GEN.exists() and not info1["busy"]:
                arm1_done = True
                break
            if elapsed > 15 and not info1["busy"]:
                break
                
        page.screenshot(path=str(DESKTOP_TEST_DIR / "arm1_final.png"))
        arm1_text = page.evaluate("() => document.body.innerText")
        results["arm1_general"] = {
            "mode": "标准模式",
            "elapsed_s": round(time.time() - t_arm1_start, 1),
            "output_json_exists": JSON_GEN.exists(),
            "output_json_size": JSON_GEN.stat().st_size if JSON_GEN.exists() else 0,
            "tail": arm1_text[-600:]
        }
        print(f"Arm 1 finished: output_json_exists={JSON_GEN.exists()}")

        # ==============================================================
        # ARM 2: Deep PTC Mode
        # ==============================================================
        print("\n=== Executing ARM 2 (Deep PTC Mode) ===")
        # Click new session
        new_btn = page.locator('button:has-text("新会话"), [aria-label*="New session"]').first
        new_btn.click()
        page.wait_for_timeout(1500)
        
        # Click mode dropdown
        mode_btn = page.locator('button.m2hUqa_seat, button:has-text("标准模式")').first
        mode_btn.click()
        page.wait_for_timeout(800)
        
        # Select "深度 PTC 模式"
        deep_item = page.locator('[role="menuitem"]:has-text("深度 PTC 模式"), button:has-text("深度 PTC 模式")').last
        deep_item.click()
        page.wait_for_timeout(1000)
        page.screenshot(path=str(DESKTOP_TEST_DIR / "arm2_mode_selected.png"))
        print("Arm 2 mode set to 深度 PTC 模式.")
        
        # Fill prompt
        editor2 = page.locator('[contenteditable="true"]').last
        editor2.click()
        editor2.fill(PROMPT_ARM2)
        page.wait_for_timeout(500)
        page.screenshot(path=str(DESKTOP_TEST_DIR / "arm2_prompt_typed.png"))
        page.keyboard.press("Enter")
        print("Arm 2 prompt submitted.")
        
        # Wait for Task Brief card to appear
        t_card_start = time.time()
        card_appeared = False
        card_info = {}
        while time.time() - t_card_start < 25:
            time.sleep(2)
            card_data = page.evaluate("""() => {
                const text = document.body.innerText;
                const hasBrief = text.includes('本次任务') || text.includes('待确认') || text.includes('G1');
                const quoteMatch = text.match(/«([^»]+)»/);
                const hasConfirmBtn = [...document.querySelectorAll('button')].some(b => b.innerText.includes('按此设置') || b.innerText.includes('其余全部按此设置') || b.innerText.includes('提交回答'));
                return { hasBrief, quote: quoteMatch ? quoteMatch[1] : null, hasConfirmBtn, textTail: text.slice(-800) };
            }""")
            print(f"[Arm 2 card wait {int(time.time() - t_card_start)}s] hasBrief={card_data['hasBrief']}, quote={card_data['quote']}")
            if card_data["hasBrief"]:
                card_appeared = True
                card_info = card_data
                break
                
        page.screenshot(path=str(DESKTOP_TEST_DIR / "arm2_task_brief_card.png"))
        print("Captured Task Brief card. Quote found:", card_info.get("quote"))
        
        # Confirm Task Brief card: click "其余全部按此设置" or "按此设置", then click "提交回答"
        print("Submitting Task Brief confirmation...")
        confirm_btn = page.locator('button:has-text("其余全部按此设置"), button:has-text("按此设置")').first
        if confirm_btn.is_visible():
            confirm_btn.click()
            page.wait_for_timeout(600)
            
        submit_btn = page.locator('button:has-text("提交回答")').first
        if submit_btn.is_visible():
            submit_btn.click()
            print("Clicked '提交回答'!")
            page.wait_for_timeout(1000)
            page.screenshot(path=str(DESKTOP_TEST_DIR / "arm2_confirmed_submitted.png"))
        else:
            print("Submit button not directly visible; checking state.")
            
        # Monitor execution until completion or output.json produced
        t_exec_start = time.time()
        arm2_done = False
        while time.time() - t_exec_start < 60:
            time.sleep(3)
            info2 = page.evaluate("""() => {
                const busy = [...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label')||'').toLowerCase().includes('stop') || b.innerText.includes('停止'));
                const text = document.body.innerText;
                return { busy, tail: text.slice(-400) };
            }""")
            elapsed = int(time.time() - t_exec_start)
            print(f"[Arm 2 exec {elapsed}s] busy={info2['busy']}, json_exists={JSON_PTC.exists()}")
            if JSON_PTC.exists() and not info2["busy"]:
                arm2_done = True
                break
            if elapsed > 20 and not info2["busy"]:
                break
                
        page.screenshot(path=str(DESKTOP_TEST_DIR / "arm2_final.png"))
        arm2_text = page.evaluate("() => document.body.innerText")
        results["arm2_deepptc"] = {
            "mode": "深度 PTC 模式",
            "card_appeared": card_appeared,
            "verbatim_quote_in_card": card_info.get("quote"),
            "elapsed_s": round(time.time() - t_card_start, 1),
            "output_json_exists": JSON_PTC.exists(),
            "output_json_size": JSON_PTC.stat().st_size if JSON_PTC.exists() else 0,
            "tail": arm2_text[-600:]
        }
        print(f"Arm 2 finished: output_json_exists={JSON_PTC.exists()}")
        browser.close()
finally:
    proc.terminate()
    try:
        proc.wait(timeout=2)
    except subprocess.TimeoutExpired:
        proc.kill()
    subprocess.run(["powershell", "-Command", "Get-NetTCPConnection -LocalPort 8995 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"], capture_output=True)
    print("DSH Web server stopped cleanly.")

with open(DESKTOP_TEST_DIR / "desktop_e2e_results.json", "w", encoding="utf-8") as f:
    json.dump(results, f, ensure_ascii=False, indent=2)

print("Saved desktop E2E results to desktop_e2e_results.json")

