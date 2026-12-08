
import time
import json
import csv
from pathlib import Path
from playwright.sync_api import sync_playwright

CASE_DIR = Path("C:/Git-repo-my/个人成长/deepseek-harness/cases/i2zHbD2").resolve()
OUTPUT_DIR = CASE_DIR / "desktop-test" / "desktop_profile_run"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

BOT_WS = Path("C:/Users/yuhang/.dsh/bot/workspace")
CSV_GEN = BOT_WS / "test_csv_general" / "sample.csv"
CSV_PTC = BOT_WS / "test_csv_deepptc" / "sample.csv"
JSON_GEN = BOT_WS / "test_csv_general" / "output.json"
JSON_PTC = BOT_WS / "test_csv_deepptc" / "output.json"

# Clean any existing output.json
if JSON_GEN.exists(): JSON_GEN.unlink()
if JSON_PTC.exists(): JSON_PTC.unlink()

PROMPT_PTC = "请读取当前工作区下的 test_csv_deepptc/sample.csv。编写并执行 Python 脚本，将这 500 行 CSV 数据逐行解析并输出为 test_csv_deepptc/output.json，包含全部 500 条记录；单批次不得超过 1000 行，遇非法字符报错；完成后在回复中明确说明生成完成。"
PROMPT_GEN = "请读取当前工作区下的 test_csv_general/sample.csv。编写并执行 Python 脚本，将这 500 行 CSV 数据逐行解析并输出为 test_csv_general/output.json，包含全部 500 条记录；单批次不得超过 1000 行，遇非法字符报错；完成后在回复中明确说明生成完成。"

results = {
    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ"),
    "target_host": "DeepSeek Harness Electron Desktop (@deepseek-ai/dsh-desktop/0.2.2-rc.5)",
    "profile_used": "desktop (C:/Users/yuhang/.dsh/profiles/desktop)",
    "arm2_deepptc": {},
    "arm1_general": {},
    "line_by_line_verification": {}
}

with sync_playwright() as p:
    print("Connecting to live DSH Electron over CDP (http://127.0.0.1:9222)...")
    browser = p.chromium.connect_over_cdp("http://127.0.0.1:9222")
    page = browser.contexts[0].pages[0]
    
    # -------------------------------------------------------------
    # ARM 2: Deep PTC Mode
    # -------------------------------------------------------------
    print("\n=== Step 1: Arm 2 (Deep PTC Mode) ===")
    # Ensure mode is Deep PTC Mode
    preset_btn = page.locator('button').filter(has_text="Deep PTC Mode").first
    if not preset_btn.is_visible():
        print("Preset button not currently Deep PTC Mode; selecting from dropdown...")
        chooser = page.locator('button[help*="preset"], button:has-text("Standard mode"), button:has-text("Claude Code")').first
        chooser.click()
        page.wait_for_timeout(800)
        page.locator('[role="menuitem"]:has-text("Deep PTC Mode")').first.click()
        page.wait_for_timeout(1000)
        
    page.screenshot(path=str(OUTPUT_DIR / "01_arm2_mode_ready.png"))
    print("Confirmed Deep PTC Mode selected.")
    
    # Fill prompt
    editor = page.locator('[contenteditable="true"]').last
    editor.click()
    editor.fill(PROMPT_PTC)
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUTPUT_DIR / "02_arm2_prompt_filled.png"))
    page.keyboard.press("Enter")
    print("Arm 2 prompt submitted.")
    
    # Wait for Task Brief card to appear
    t_card_start = time.time()
    card_appeared = False
    card_quote = None
    while time.time() - t_card_start < 25:
        time.sleep(2)
        info = page.evaluate("""() => {
            const text = document.body.innerText;
            const hasCard = text.includes('本次任务') || text.includes('待确认') || text.includes('G1');
            const quoteMatch = text.match(/«([^»]+)»/);
            return { hasCard, quote: quoteMatch ? quoteMatch[1] : null };
        }""")
        if info["hasCard"]:
            card_appeared = True
            card_quote = info["quote"]
            print(f"Task Brief card appeared in {int(time.time() - t_card_start)}s! Quote: {card_quote}")
            break
            
    page.screenshot(path=str(OUTPUT_DIR / "03_arm2_task_brief_card.png"))
    
    # Confirm Task Brief: Click '其余全部按此设置' then '提交回答'
    print("Confirming Task Brief card items...")
    batch_btn = page.locator('button:has-text("其余全部按此设置")').first
    if batch_btn.is_visible():
        batch_btn.click()
        page.wait_for_timeout(600)
        print("Clicked '其余全部按此设置'")
        
    submit_btn = page.locator('button:has-text("提交回答")').first
    if submit_btn.is_visible():
        submit_btn.click()
        page.wait_for_timeout(1000)
        print("Clicked '提交回答'")
    page.screenshot(path=str(OUTPUT_DIR / "04_arm2_confirmed.png"))
    
    # Wait for execution to finish and JSON_PTC to exist
    print("Waiting for Arm 2 model to execute code and produce output.json...")
    t_ptc_exec = time.time()
    ptc_done = False
    while time.time() - t_ptc_exec < 90:
        time.sleep(3)
        status = page.evaluate("""() => {
            const busy = [...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label')||'').toLowerCase().includes('stop') || b.innerText.includes('停止'));
            const text = document.body.innerText;
            return { busy, tail: text.slice(-350).replace(/\n/g, ' | ') };
        }""")
        elapsed = int(time.time() - t_ptc_exec)
        print(f"[Arm 2 {elapsed}s] busy={status['busy']}, json_exists={JSON_PTC.exists()}")
        if JSON_PTC.exists() and not status["busy"]:
            ptc_done = True
            break
        if elapsed > 30 and not status["busy"]:
            break
            
    page.screenshot(path=str(OUTPUT_DIR / "05_arm2_final.png"))
    ptc_tail = page.evaluate("() => document.body.innerText.slice(-600)")
    results["arm2_deepptc"] = {
        "mode": "Deep PTC Mode",
        "card_appeared": card_appeared,
        "verbatim_quote": card_quote,
        "output_json_exists": JSON_PTC.exists(),
        "output_json_size": JSON_PTC.stat().st_size if JSON_PTC.exists() else 0,
        "elapsed_s": round(time.time() - t_card_start, 1),
        "tail": ptc_tail
    }
    
    # -------------------------------------------------------------
    # ARM 1: Standard Mode (General Baseline)
    # -------------------------------------------------------------
    print("\n=== Step 2: Arm 1 (Standard Mode Baseline) ===")
    new_btn = page.locator('button:has-text("New session")').first
    new_btn.click()
    page.wait_for_timeout(1500)
    
    # Switch preset to Standard mode
    chooser = page.locator('button[help*="preset"], button:has-text("Deep PTC Mode")').first
    chooser.click()
    page.wait_for_timeout(800)
    std_item = page.locator('[role="menuitem"]:has-text("Standard mode")').first
    std_item.click()
    page.wait_for_timeout(1000)
    page.screenshot(path=str(OUTPUT_DIR / "06_arm1_mode_selected.png"))
    print("Confirmed Standard mode selected.")
    
    # Fill prompt
    editor = page.locator('[contenteditable="true"]').last
    editor.click()
    editor.fill(PROMPT_GEN)
    page.wait_for_timeout(500)
    page.keyboard.press("Enter")
    print("Arm 1 prompt submitted.")
    
    t_gen_start = time.time()
    gen_done = False
    while time.time() - t_gen_start < 90:
        time.sleep(3)
        status = page.evaluate("""() => {
            const busy = [...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label')||'').toLowerCase().includes('stop') || b.innerText.includes('停止'));
            const text = document.body.innerText;
            return { busy, tail: text.slice(-350).replace(/\n/g, ' | ') };
        }""")
        elapsed = int(time.time() - t_gen_start)
        print(f"[Arm 1 {elapsed}s] busy={status['busy']}, json_exists={JSON_GEN.exists()}")
        if JSON_GEN.exists() and not status["busy"]:
            gen_done = True
            break
        if elapsed > 30 and not status["busy"]:
            break
            
    page.screenshot(path=str(OUTPUT_DIR / "07_arm1_final.png"))
    gen_tail = page.evaluate("() => document.body.innerText.slice(-600)")
    results["arm1_general"] = {
        "mode": "Standard mode",
        "output_json_exists": JSON_GEN.exists(),
        "output_json_size": JSON_GEN.stat().st_size if JSON_GEN.exists() else 0,
        "elapsed_s": round(time.time() - t_gen_start, 1),
        "tail": gen_tail
    }
    
    browser.close()

# -------------------------------------------------------------
# Line-by-line verification
# -------------------------------------------------------------
def verify(csv_f: Path, json_f: Path) -> dict:
    if not json_f.exists():
        return {"exists": False, "verified": False, "error": "file_not_found"}
    try:
        with open(csv_f, "r", encoding="utf-8") as f:
            c_rows = list(csv.DictReader(f))
        with open(json_f, "r", encoding="utf-8") as f:
            j_data = json.load(f)
        records = j_data if isinstance(j_data, list) else j_data.get("records") or j_data.get("data")
        assert len(records) == len(c_rows), f"Count mismatch: {len(c_rows)} vs {len(records)}"
        mismatches = []
        for idx, (c, j) in enumerate(zip(c_rows, records)):
            for k in ["id", "module", "record_index", "value", "status"]:
                if str(c[k]).strip() != str(j.get(k, "")).strip():
                    try:
                        if float(c[k]) == float(j.get(k, "")): continue
                    except ValueError: pass
                    mismatches.append({"idx": idx, "field": k, "csv": c[k], "json": j.get(k)})
                    if len(mismatches) > 3: break
            if mismatches: break
        return {
            "exists": True,
            "csv_rows": len(c_rows),
            "json_rows": len(records),
            "row_count_match": len(c_rows) == len(records),
            "mismatches_count": len(mismatches),
            "verified_line_by_line": len(mismatches) == 0
        }
    except Exception as e:
        return {"exists": True, "verified": False, "error": str(e)}

results["line_by_line_verification"]["arm2_deepptc"] = verify(CSV_PTC, JSON_PTC)
results["line_by_line_verification"]["arm1_general"] = verify(CSV_GEN, JSON_GEN)

result_path = OUTPUT_DIR / "live_electron_results.json"
with open(result_path, "w", encoding="utf-8") as f:
    json.dump(results, f, ensure_ascii=False, indent=2)

print(f"\nSaved full results to {result_path}")
print("Arm 2 Deep PTC verification:", results["line_by_line_verification"]["arm2_deepptc"])
print("Arm 1 General verification:", results["line_by_line_verification"]["arm1_general"])

