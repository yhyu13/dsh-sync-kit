
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
from dsh_web_session import new_capture_directory, response_excerpt, start_dsh_web

CASE_DIR = Path(__file__).resolve().parent

inspection_result = {
    "web_loaded": False,
    "page_title": "",
    "ui_elements": {},
    "interactions": [],
    "errors": []
}

with start_dsh_web() as (proc, url):
    result_dir = new_capture_directory(CASE_DIR, "inspection")
    shots_dir = result_dir / "shots"
    shots_dir.mkdir()
    inspection_result["server_pid"] = proc.pid
    with sync_playwright() as p:
        print("Launching headless Chromium...")
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()
        
        print("Navigating to DSH Web...")
        page.goto(url, wait_until="networkidle", timeout=15000)
        page.wait_for_timeout(3000)
        
        page.screenshot(path=str(shots_dir / "01_web_loaded.png"))
        inspection_result["web_loaded"] = True
        inspection_result["page_title"] = page.title()
        print("Page loaded, title:", page.title())
        
        # Check UI elements: buttons, dropdowns, text
        ui = page.evaluate("""() => {
            const buttons = [...document.querySelectorAll('button')].map(b => ({
                text: b.innerText.trim().slice(0, 50),
                ariaLabel: b.getAttribute('aria-label'),
                className: (b.className || '').toString().slice(0, 50)
            }));
            const dropdowns = [...document.querySelectorAll('select, [role="combobox"], [role="listbox"]')].map(s => ({
                text: s.innerText.trim().slice(0, 50),
                ariaLabel: s.getAttribute('aria-label')
            }));
            const textareas = [...document.querySelectorAll('textarea, [contenteditable="true"]')].map(t => ({
                tag: t.tagName,
                placeholder: t.getAttribute('placeholder') || t.getAttribute('aria-placeholder'),
                ce: t.getAttribute('contenteditable')
            }));
            const bodyText = document.body.innerText.slice(0, 1500);
            return { buttons, dropdowns, textareas, bodyText };
        }""")
        ui["bodyText"] = response_excerpt(ui["bodyText"])
        inspection_result["ui_elements"] = ui
        print("Buttons found:", len(ui.get("buttons", [])))
        print("Dropdowns found:", len(ui.get("dropdowns", [])))
        print("Body text snippet:\n", ui.get("bodyText", "")[:300].replace("\n", " | "))
        
        # Check for New Session / Session buttons
        new_session_btn = page.locator('button:has-text("New Session"), button:has-text("新建会话"), button[aria-label*="New session"]').first
        if new_session_btn.is_visible():
            print("Found New Session button, clicking...")
            new_session_btn.click()
            page.wait_for_timeout(1500)
            page.screenshot(path=str(shots_dir / "02_new_session_clicked.png"))
            inspection_result["interactions"].append("Clicked New Session button")
        
        # Check if preset selector or preset dropdown exists
        preset_info = page.evaluate("""() => {
            const presets = [...document.querySelectorAll('*')].filter(el => {
                const t = (el.innerText || '').trim();
                return t.includes('深度PTC') || t.includes('deep-ptc') || t.includes('PTC') || (el.getAttribute('aria-label') || '').includes('preset');
            }).map(el => ({ tag: el.tagName, text: el.innerText.slice(0, 40), cls: el.className }));
            return presets.slice(0, 10);
        }""")
        inspection_result["preset_elements"] = preset_info
        print("Preset matching elements:", preset_info)
        
        # Check if editor / prompt input exists
        editor = page.locator('[contenteditable="true"], textarea').last
        if editor.is_visible():
            print("Found prompt editor!")
            inspection_result["interactions"].append("Found visible prompt editor")
            page.screenshot(path=str(shots_dir / "03_editor_visible.png"))
        else:
            print("No visible prompt editor found.")
            inspection_result["interactions"].append("No visible prompt editor found")
            
        browser.close()
with open(result_dir / "web_dsh_inspection.json", "w", encoding="utf-8") as f:
    json.dump(inspection_result, f, ensure_ascii=False, indent=2)

print(f"Saved evidence in {result_dir.relative_to(CASE_DIR)}")

