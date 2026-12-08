
import time
import json
import csv
from pathlib import Path
from playwright.sync_api import sync_playwright

BOT_WS = Path("C:/Users/yuhang/.dsh/bot/workspace")
CSV_GEN = BOT_WS / "test_csv_general" / "sample.csv"
JSON_GEN = BOT_WS / "test_csv_general" / "output.json"
CASE_DIR = Path("C:/Git-repo-my/个人成长/deepseek-harness/cases/i2zHbD2").resolve()
OUTPUT_DIR = CASE_DIR / "desktop-test" / "desktop_profile_run"

if JSON_GEN.exists(): JSON_GEN.unlink()

PROMPT_GEN = "请读取当前工作区下的 test_csv_general/sample.csv。编写并执行 Python 脚本，将这 500 行 CSV 数据逐行解析并输出为 test_csv_general/output.json，包含全部 500 条记录；单批次不得超过 1000 行，遇非法字符报错；完成后在回复中明确说明生成完成。"

with sync_playwright() as p:
    print("Connecting to live Electron over CDP...")
    browser = p.chromium.connect_over_cdp("http://127.0.0.1:9222")
    page = browser.contexts[0].pages[0]
    
    # 1. New session
    print("Clicking 'New session'...")
    new_btn = page.locator('button').filter(has_text="New session").first
    new_btn.click()
    page.wait_for_timeout(1500)
    
    # 2. Select Standard mode
    print("Selecting Standard mode...")
    chooser = page.locator('button[help*="preset"], button:has-text("Deep PTC Mode"), button:has-text("Claude Code"), button:has-text("Standard mode")').first
    chooser.click()
    page.wait_for_timeout(800)
    std_item = page.locator('[role="menuitem"]:has-text("Standard mode")').first
    std_item.click()
    page.wait_for_timeout(1000)
    page.screenshot(path=str(OUTPUT_DIR / "06_arm1_standard_mode_selected.png"))
    
    # 3. Enter prompt
    print("Entering prompt...")
    editor = page.locator('[contenteditable="true"]').last
    editor.click()
    editor.fill(PROMPT_GEN)
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUTPUT_DIR / "07_arm1_prompt_typed.png"))
    page.keyboard.press("Enter")
    print("Arm 1 prompt submitted at", time.strftime("%H:%M:%S"))
    
    # 4. Monitor execution & click approvals if any
    t0 = time.time()
    arm1_done = False
    while time.time() - t0 < 80:
        time.sleep(3)
        elapsed = int(time.time() - t0)
        
        # Check approval buttons
        try:
            approve_btns = page.locator('button:has-text("Approve"), button:has-text("允许"), button:has-text("批准"), button:has-text("运行")').all()
            for ab in approve_btns:
                if ab.is_visible():
                    print("Found approval button, clicking:", ab.inner_text().strip())
                    ab.click()
                    time.sleep(0.5)
        except Exception:
            pass
            
        print(f"[Arm 1 {elapsed}s] json_exists={JSON_GEN.exists()}")
        if JSON_GEN.exists() and JSON_GEN.stat().st_size > 100:
            print("Arm 1 generated output.json!")
            arm1_done = True
            break
            
    page.screenshot(path=str(OUTPUT_DIR / "08_arm1_completed.png"))
    arm1_tail = page.inner_text("body")[-500:]
    browser.close()

# 5. Verify line by line
print("\nVerifying Arm 1 output.json against sample.csv...")
if JSON_GEN.exists():
    with open(CSV_GEN, "r", encoding="utf-8") as f:
        c_rows = list(csv.DictReader(f))
    with open(JSON_GEN, "r", encoding="utf-8") as f:
        j_data = json.load(f)
    records = j_data if isinstance(j_data, list) else j_data.get("records") or j_data.get("data")
    print(f"Arm 1 CSV count: {len(c_rows)}, JSON count: {len(records)}")
    assert len(c_rows) == 500
    assert len(records) == 500
    mismatches = []
    for idx, (c, j) in enumerate(zip(c_rows, records)):
        for k in ["id", "module", "record_index", "value", "status"]:
            c_v = str(c[k]).strip()
            j_v = str(j.get(k, "")).strip()
            try:
                if float(c_v) == float(j_v): continue
            except ValueError: pass
            if c_v != j_v:
                mismatches.append({"idx": idx, "field": k, "csv": c_v, "json": j_v})
    print(f"Arm 1 mismatches: {len(mismatches)}")
    assert len(mismatches) == 0, "Arm 1 must have 0 mismatches"
    print("ARM 1 VERIFICATION: 100% PERFECT MATCH ACROSS ALL 500 ROWS!")
else:
    print("Arm 1 output.json not generated.")

