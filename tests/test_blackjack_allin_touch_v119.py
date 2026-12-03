"""End-to-end mobile touch test of the actual single-player module (no Firebase)."""
from pathlib import Path
import re
from playwright.sync_api import sync_playwright
R=Path(__file__).resolve().parents[1]
def read(p):
    s=(R/p).read_text()
    s=re.sub(r'(?m)^import\s*\{[^}]*\}\s*from\s*[^;]+;\s*$', '',s)
    s=re.sub(r'\bexport\s+(?=(const|function|async|class)\b)', '',s)
    return s
code='\n'.join(read(p) for p in ['src/games/blackjack-data.js','src/games/blackjack.js','src/games/blackjack-solo.js'])
css=(R/'solo.css').read_text()+(R/'src/games/blackjack.css').read_text()
html=f'''<!doctype html><html lang="ja"><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no"><style>{css}</style></head><body class="solo-in-game solo-immersive"><div id="solo-app"><header class="solo-header">🃏 Blackjack</header><main class="solo-content"><div id="root"></div></main></div><script>{code}\nwindow.__cleanup=mountBlackjackSolo(document.querySelector('#root'));</script></body></html>'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    for width,height in [(320,568),(390,844)]:
        page=browser.new_page(viewport={'width':width,'height':height},is_mobile=True,has_touch=True)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content(html,wait_until='load')
        page.locator('#solo-bj-round-count').fill('1')
        page.locator('[data-solo-bj="start"]').tap(timeout=10000)
        page.locator('.bj-bet-tap-zone').wait_for(timeout=10000)
        tap_target=page.locator('.bj-phone-stage small')
        for i in range(4):
            tap_target.tap(timeout=5000)
            assert page.locator('.bj-bet-tap-zone').count()==1,f'All-in triggered early after {i+1} taps'
            assert 'ALL-IN!' not in page.locator('.bj-phone-stage h2').inner_text(),i
        tap_target.tap(timeout=5000)
        page.wait_for_function("document.querySelector('.bj-phone-stage h2')?.textContent?.includes('ALL-IN') || document.querySelector('.bj-controls,.bj-round-result') !== null",timeout=10000)
        assert not errors,errors
        print(f'PASS mobile physical touch x5, no duplicate, {width}x{height}')
        page.close()
    browser.close()
