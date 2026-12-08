
import time
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from dsh_web_session import REDACTED_URL, new_capture_directory, response_excerpt, start_dsh_web

CASE_DIR = Path(__file__).resolve().parent

ab_result = {
    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ"),
    "url": REDACTED_URL,
    "arm1_standard": {},
    "arm2_deepptc": {}
}

PROMPT_ARM1 = "请处理 deepseek-harness/cases/i2zHbD2/workspace_general/sample.csv。将输入的 CSV 数据解析并输出为 JSON 格式文件；硬性限制是单批次不能超过 1000 行，且遇到非法字符时立即报错退出；验收标准是以该 500 行的样例文件进行端到端测试，产出有效的 json 文件。"
PROMPT_ARM2 = "请处理 deepseek-harness/cases/i2zHbD2/workspace_deepptc/sample.csv。将输入的 CSV 数据解析并输出为 JSON 格式文件；硬性限制是单批次不能超过 1000 行，且遇到非法字符时立即报错退出；验收标准是以该 500 行的样例文件进行端到端测试，产出有效的 json 文件。"

with start_dsh_web() as (_, url):
    result_dir = new_capture_directory(CASE_DIR, "ab")
    shots_dir = result_dir / "shots"
    shots_dir.mkdir()
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()
        page.goto(url, wait_until="domcontentloaded", timeout=8000)
        page.wait_for_timeout(2500)
        
        # 1. Dismiss modal
        continue_btn = page.locator('button:has-text("继续")')
        if continue_btn.is_visible():
            continue_btn.click()
            page.wait_for_timeout(800)
            print("Modal dismissed.")
            
        # --- ARM 1: Standard Mode (标准模式) ---
        print("\n=== Starting ARM 1: Standard Mode ===")
        # Verify mode is 标准模式
        mode_text = page.evaluate("() => { const b = document.querySelector('button.m2hUqa_seat'); return b ? b.innerText.trim() : ''; }")
        print("Initial mode:", mode_text)
        
        if mode_text != "标准模式":
            raise RuntimeError("Select 标准模式 in the Web profile before running this check")

        # Type into prompt editor
        editor = page.locator('[contenteditable="true"]').last
        editor.click()
        editor.fill(PROMPT_ARM1)
        page.wait_for_timeout(500)
        page.screenshot(path=str(shots_dir / "10_arm1_typed.png"))
        
        # Send prompt
        page.keyboard.press("Enter")
        print("Arm 1 prompt sent at", time.strftime("%H:%M:%S"))
        
        # Wait up to 35s for reply and observe status
        t_start = time.time()
        last_tail = ""
        while time.time() - t_start < 35:
            time.sleep(3)
            info = page.evaluate("""() => {
                const busy = [...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label')||'').toLowerCase().includes('stop') || b.innerText.includes('停止'));
                const text = document.body.innerText;
                return { busy, textTail: text.slice(-600) };
            }""")
            if info["textTail"] != last_tail:
                print(f"[Arm 1 {int(time.time()-t_start)}s] busy={info['busy']}")
                last_tail = info["textTail"]
            if not info["busy"] and (int(time.time()-t_start) > 8):
                break
                
        page.screenshot(path=str(shots_dir / "11_arm1_reply.png"))
        arm1_full_text = page.evaluate("() => document.body.innerText")
        ab_result["arm1_standard"] = {
            "mode": mode_text,
            "prompt": PROMPT_ARM1,
            "duration_s": round(time.time() - t_start, 1),
            "response_text_tail": response_excerpt(arm1_full_text)
        }
        
        # --- ARM 2: Deep PTC Mode (深度 PTC 模式) ---
        print("\n=== Starting ARM 2: Deep PTC Mode ===")
        # Click "新会话"
        new_sess = page.locator('button:has-text("新会话"), [aria-label*="New session"]').first
        new_sess.click()
        page.wait_for_timeout(1500)
        
        # Click Mode button to open dropdown
        mode_btn = page.locator('button.m2hUqa_seat, button:has-text("标准模式")').first
        mode_btn.click()
        page.wait_for_timeout(1000)
        
        # Select "深度 PTC 模式"
        deep_ptc_item = page.locator('[role="menuitem"]:has-text("深度 PTC 模式"), button:has-text("深度 PTC 模式"), div:has-text("深度 PTC 模式")').last
        deep_ptc_item.click()
        page.wait_for_timeout(1000)
        page.screenshot(path=str(shots_dir / "20_arm2_mode_selected.png"))
        
        mode_text_arm2 = page.evaluate("() => { const b = document.querySelector('button.m2hUqa_seat'); return b ? b.innerText.trim() : ''; }")
        print("Arm 2 mode verified:", mode_text_arm2)
        
        if mode_text_arm2 != "深度 PTC 模式":
            raise RuntimeError("Deep PTC mode selection did not take effect")

        # Type into prompt editor
        editor2 = page.locator('[contenteditable="true"]').last
        editor2.click()
        editor2.fill(PROMPT_ARM2)
        page.wait_for_timeout(500)
        page.screenshot(path=str(shots_dir / "21_arm2_typed.png"))
        
        # Send prompt
        page.keyboard.press("Enter")
        print("Arm 2 prompt sent at", time.strftime("%H:%M:%S"))
        
        # Wait up to 35s for reply and observe status (cards, task brief, response)
        t_start2 = time.time()
        last_tail2 = ""
        while time.time() - t_start2 < 35:
            time.sleep(3)
            info2 = page.evaluate("""() => {
                const busy = [...document.querySelectorAll('button')].some(b => (b.getAttribute('aria-label')||'').toLowerCase().includes('stop') || b.innerText.includes('停止'));
                const cards = [...document.querySelectorAll('[class*="card"], [class*="brief"], [class*="task"]')].map(c => c.innerText.trim().slice(0, 100));
                const text = document.body.innerText;
                return { busy, cardsCount: cards.length, textTail: text.slice(-600) };
            }""")
            if info2["textTail"] != last_tail2:
                print(f"[Arm 2 {int(time.time()-t_start2)}s] busy={info2['busy']}, cards={info2['cardsCount']}")
                last_tail2 = info2["textTail"]
            if not info2["busy"] and (int(time.time()-t_start2) > 8):
                break
                
        page.screenshot(path=str(shots_dir / "22_arm2_reply.png"))
        arm2_full_text = page.evaluate("() => document.body.innerText")
        ab_result["arm2_deepptc"] = {
            "mode": mode_text_arm2,
            "prompt": PROMPT_ARM2,
            "duration_s": round(time.time() - t_start2, 1),
            "response_text_tail": response_excerpt(arm2_full_text)
        }
        
        browser.close()
with open(result_dir / "real_ab_test_evidence.json", "w", encoding="utf-8") as f:
    json.dump(ab_result, f, ensure_ascii=False, indent=2)

print(f"Saved evidence in {result_dir.relative_to(CASE_DIR)}")

