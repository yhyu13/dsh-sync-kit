
import subprocess
import time
import json
import csv
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

CASE_DIR = Path("C:/Git-repo-my/个人成长/deepseek-harness/cases/i2zHbD2").resolve()
DESKTOP_RUN_DIR = CASE_DIR / "desktop-test" / "desktop_profile_run"
DESKTOP_RUN_DIR.mkdir(parents=True, exist_ok=True)

# 1. Save Profile Receipt proving target is C:/Users/yuhang/.dsh/profiles/desktop
desktop_pkg_path = Path("C:/Users/yuhang/.dsh/profiles/desktop/package.json")
desktop_pkg = json.loads(desktop_pkg_path.read_text(encoding="utf-8"))
receipt = {
    "profile_path": "C:/Users/yuhang/.dsh/profiles/desktop",
    "name": desktop_pkg.get("name"),
    "dependencies_count": len(desktop_pkg.get("dependencies", {})),
    "dsh_deep_ptc_mode_dep": desktop_pkg.get("dependencies", {}).get("dsh-deep-ptc-mode"),
    "dsh_deep_ptc_mode_in_bundles": "dsh-deep-ptc-mode" in desktop_pkg.get("dsh", {}).get("profile", {}).get("bundles", []),
    "bundles_count": len(desktop_pkg.get("dsh", {}).get("profile", {}).get("bundles", [])),
    "electron_cdp_url": "http://127.0.0.1:9222"
}
with open(DESKTOP_RUN_DIR / "profile_receipt.json", "w", encoding="utf-8") as f:
    json.dump(receipt, f, ensure_ascii=False, indent=2)
print("Saved profile receipt:", receipt)

# Search possible locations for output.json
CANDIDATE_DIRS = [
    Path("C:/Users/yuhang/.dsh/worlds/default/room"),
    Path("C:/Users/yuhang/.dsh/bot/workspace"),
    Path("C:/Users/yuhang/Documents/deepseek-harness/default-workspace"),
    Path("C:/Users/yuhang/Documents/deepseek-harness/default-workspace/test_csv_general"),
    Path("C:/Users/yuhang/Documents/deepseek-harness/default-workspace/test_csv_deepptc"),
    Path("C:/Git-repo-my/个人成长/deepseek-harness/cases/i2zHbD2/workspace_general"),
    Path("C:/Git-repo-my/个人成长/deepseek-harness/cases/i2zHbD2/workspace_deepptc")
]

PROMPT = "请读取当前目录下的 sample.csv 文件。编写并运行 Python 代码，将这 500 行 CSV 数据解析并输出为当前目录下的 output.json，包含全部 500 条记录；单批次不得超过 1000 行，遇非法字符报错；完成后在回复中明确说明生成完成。"

results = {
    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ"),
    "receipt": receipt,
    "arm2_deepptc": {},
    "arm1_general": {},
    "verification": {}
}

with sync_playwright() as p:
    print("Connecting to live Electron window via CDP...")
    browser = p.chromium.connect_over_cdp("http://127.0.0.1:9222")
    page = browser.contexts[0].pages[0]

    # Helper: approve any pending approval buttons
    def check_and_click_approvals():
        try:
            approve_btns = page.locator('button:has-text("Approve"), button:has-text("允许"), button:has-text("批准"), button:has-text("运行")').all()
            for ab in approve_btns:
                if ab.is_visible():
                    print("Found approval button, clicking:", ab.inner_text().strip())
                    ab.click()
                    time.sleep(0.5)
        except Exception:
            pass

    # Helper: handle Task Brief cards
    def handle_task_brief():
        try:
            batch_btn = page.locator('button:has-text("其余全部按此设置")').first
            if batch_btn.is_visible():
                print("Clicking '其余全部按此设置'...")
                batch_btn.click()
                time.sleep(0.6)
            submit_btn = page.locator('button:has-text("提交回答")').first
            if submit_btn.is_visible():
                print("Clicking '提交回答'...")
                submit_btn.click()
                time.sleep(0.8)
                return True
            # individual item buttons
            accept_btn = page.locator('button:has-text("按此设置")').first
            if accept_btn.is_visible():
                accept_btn.click()
                time.sleep(0.5)
                if submit_btn.is_visible():
                    submit_btn.click()
                    time.sleep(0.8)
                    return True
        except Exception as e:
            print("handle_task_brief err:", e)
        return False

    # -------------------------------------------------------------
    # ARM 2: Deep PTC Mode
    # -------------------------------------------------------------
    print("\n=== Starting ARM 2 (Deep PTC Mode) in Real Electron Host ===")
    new_btn = page.locator('button').filter(has_text="New session").first
    new_btn.click()
    page.wait_for_timeout(1500)

    # Ensure Deep PTC Mode selected
    chooser = page.locator('button[help*="preset"], button:has-text("Standard mode"), button:has-text("Deep PTC Mode"), button:has-text("Claude Code")').first
    chooser.click()
    page.wait_for_timeout(800)
    deep_item = page.locator('[role="menuitem"]:has-text("Deep PTC Mode")').first
    deep_item.click()
    page.wait_for_timeout(1000)
    page.screenshot(path=str(DESKTOP_RUN_DIR / "01_arm2_mode_ready.png"))

    # Enter prompt
    editor = page.locator('[contenteditable="true"]').last
    editor.click()
    editor.fill(PROMPT)
    page.wait_for_timeout(500)
    page.screenshot(path=str(DESKTOP_RUN_DIR / "02_arm2_prompt_submitted.png"))
    page.keyboard.press("Enter")
    print("Arm 2 prompt submitted at", time.strftime("%H:%M:%S"))

    t2_start = time.time()
    arm2_card_seen = False
    arm2_card_quote = None
    arm2_confirmed = False
    arm2_output_file = None

    while time.time() - t2_start < 100:
        time.sleep(2.5)
        elapsed = int(time.time() - t2_start)
        
        # Check text for task brief card
        if not arm2_card_seen:
            t_text = page.inner_text("body")
            if "本次任务" in t_text or "待确认" in t_text:
                arm2_card_seen = True
                m = re.search(r"«([^»]+)»", t_text)
                arm2_card_quote = m.group(1) if m else "found"
                print(f"[Arm 2 {elapsed}s] Task Brief Card observed! Quote: {arm2_card_quote}")
                page.screenshot(path=str(DESKTOP_RUN_DIR / "03_arm2_brief_card.png"))
                
        # Confirm card if visible
        if arm2_card_seen and not arm2_confirmed:
            if handle_task_brief():
                arm2_confirmed = True
                print(f"[Arm 2 {elapsed}s] Task Brief confirmed and submitted!")
                page.screenshot(path=str(DESKTOP_RUN_DIR / "04_arm2_confirmed.png"))
                
        # Check approvals
        check_and_click_approvals()
        
        # Check if output.json produced in any candidate directory
        for cdir in CANDIDATE_DIRS:
            out_candidate = cdir / "output.json"
            if out_candidate.exists() and out_candidate.stat().st_size > 100:
                arm2_output_file = out_candidate
                break
        if arm2_output_file:
            print(f"[Arm 2 {elapsed}s] output.json FOUND at {arm2_output_file} ({arm2_output_file.stat().st_size} bytes)!")
            break

    page.screenshot(path=str(DESKTOP_RUN_DIR / "05_arm2_final.png"))
    results["arm2_deepptc"] = {
        "mode": "Deep PTC Mode",
        "card_seen": arm2_card_seen,
        "card_quote": arm2_card_quote,
        "card_confirmed": arm2_confirmed,
        "output_file": str(arm2_output_file) if arm2_output_file else None,
        "output_size": arm2_output_file.stat().st_size if arm2_output_file else 0,
        "elapsed_s": round(time.time() - t2_start, 1),
        "tail": page.inner_text("body")[-500:].replace("\n", " | ")
    }

    # -------------------------------------------------------------
    # ARM 1: Standard Mode (General Baseline)
    # -------------------------------------------------------------
    print("\n=== Starting ARM 1 (Standard Mode Baseline) in Real Electron Host ===")
    new_btn = page.locator('button').filter(has_text="New session").first
    new_btn.click()
    page.wait_for_timeout(1500)

    # Switch to Standard mode
    chooser = page.locator('button[help*="preset"]').first
    chooser.click()
    page.wait_for_timeout(800)
    std_item = page.locator('[role="menuitem"]:has-text("Standard mode")').first
    std_item.click()
    page.wait_for_timeout(1000)
    page.screenshot(path=str(DESKTOP_RUN_DIR / "06_arm1_mode_ready.png"))

    # Reset any previous output in general candidate dirs
    for cdir in CANDIDATE_DIRS:
        out_cand = cdir / "output.json"
        if out_cand.exists(): out_cand.unlink()

    # Enter prompt
    editor = page.locator('[contenteditable="true"]').last
    editor.click()
    editor.fill(PROMPT)
    page.wait_for_timeout(500)
    page.screenshot(path=str(DESKTOP_RUN_DIR / "07_arm1_prompt_submitted.png"))
    page.keyboard.press("Enter")
    print("Arm 1 prompt submitted at", time.strftime("%H:%M:%S"))

    t1_start = time.time()
    arm1_output_file = None

    while time.time() - t1_start < 100:
        time.sleep(2.5)
        elapsed = int(time.time() - t1_start)
        
        # Check approvals
        check_and_click_approvals()
        
        # Check if output.json produced
        for cdir in CANDIDATE_DIRS:
            out_candidate = cdir / "output.json"
            if out_candidate.exists() and out_candidate.stat().st_size > 100:
                arm1_output_file = out_candidate
                break
        if arm1_output_file:
            print(f"[Arm 1 {elapsed}s] output.json FOUND at {arm1_output_file} ({arm1_output_file.stat().st_size} bytes)!")
            break

    page.screenshot(path=str(DESKTOP_RUN_DIR / "08_arm1_final.png"))
    results["arm1_general"] = {
        "mode": "Standard mode",
        "output_file": str(arm1_output_file) if arm1_output_file else None,
        "output_size": arm1_output_file.stat().st_size if arm1_output_file else 0,
        "elapsed_s": round(time.time() - t1_start, 1),
        "tail": page.inner_text("body")[-500:].replace("\n", " | ")
    }
    browser.close()

# -------------------------------------------------------------
# Line-by-line verification
# -------------------------------------------------------------
ref_csv = Path("C:/Git-repo-my/个人成长/deepseek-harness/cases/i2zHbD2/workspace_general/sample.csv")

def verify_file(json_file_path: str | None) -> dict:
    if not json_file_path:
        return {"exists": False, "verified": False, "error": "file_not_found"}
    jf = Path(json_file_path)
    if not jf.exists():
        return {"exists": False, "verified": False, "error": "file_not_found"}
    try:
        with open(ref_csv, "r", encoding="utf-8") as f:
            c_rows = list(csv.DictReader(f))
        with open(jf, "r", encoding="utf-8") as f:
            j_data = json.load(f)
        records = j_data if isinstance(j_data, list) else j_data.get("records") or j_data.get("data")
        assert len(records) == len(c_rows), f"Count mismatch: {len(c_rows)} vs {len(records)}"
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
                    if len(mismatches) > 3: break
            if mismatches: break
        return {
            "exists": True,
            "json_path": str(jf),
            "csv_rows": len(c_rows),
            "json_rows": len(records),
            "row_count_match": len(c_rows) == len(records),
            "mismatches_count": len(mismatches),
            "verified_line_by_line": len(mismatches) == 0
        }
    except Exception as e:
        return {"exists": True, "verified": False, "error": str(e)}

results["verification"]["arm2_deepptc"] = verify_file(results["arm2_deepptc"]["output_file"])
results["verification"]["arm1_general"] = verify_file(results["arm1_general"]["output_file"])

out_res = DESKTOP_RUN_DIR / "e2e_desktop_profile_results.json"
with open(out_res, "w", encoding="utf-8") as f:
    json.dump(results, f, ensure_ascii=False, indent=2)

print("\n=== Real Electron E2E Summary ===")
print("Arm 2 Deep PTC:", results["verification"]["arm2_deepptc"])
print("Arm 1 General:", results["verification"]["arm1_general"])

