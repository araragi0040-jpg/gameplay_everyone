"""Live browser test of the real blackjack solo adapter, inline without a web server."""
import re
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
def js(file):
    s=(ROOT/file).read_text()
    s=re.sub(r'(?m)^import\s*\{[^}]*\}\s*from\s*[^;]+;\s*$', '', s)
    s=re.sub(r'\bexport\s+(?=(const|function|async|class)\b)', '', s)
    return s
code='\n'.join(js(p) for p in ['src/games/blackjack-data.js','src/games/blackjack.js','src/games/blackjack-solo.js'])
css=(ROOT/'solo.css').read_text()+'\n'+(ROOT/'src/games/blackjack.css').read_text()
html=f'''<!doctype html><html lang="ja"><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no"><style>{css}</style></head><body class="solo-in-game solo-immersive"><div id="solo-app"><header class="solo-header">🃏 ブラックジャック</header><main class="solo-content"><div id="root"></div></main></div><script>{code}\nwindow.__cleanup=mountBlackjackSolo(document.querySelector('#root'));</script></body></html>'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(html,wait_until='load')
    page.locator('[data-action="blackjack-bet"]').first.wait_for(timeout=12000)
    page.locator('[data-action="blackjack-bet"][data-value="50"]').click()
    page.wait_for_function("!!document.querySelector('.bj-controls,.bj-round-result')",timeout=12000)
    if page.locator('.bj-controls').count():
        page.locator('[data-action="blackjack-stand"]').click()
    page.locator('.bj-round-result').wait_for(timeout=12000)
    assert not page.locator('[data-solo-bj="next"]').count(), 'Solo results auto-advance'
    page.locator('[data-action="blackjack-bet"]').first.wait_for(timeout=13000)
    assert 'ROUND 2 / 10' in page.locator('.bj-phone-top').inner_text()
    for w,h in [(320,568),(360,640),(390,844)]:
        page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(90)
        dims=page.evaluate('''() => ({h:innerHeight,sh:document.documentElement.scrollHeight,root:document.querySelector('#root').getBoundingClientRect().bottom})''')
        assert dims['sh']<=dims['h']+2,(w,h,dims)
    assert not errors,errors
    print('PASS solo browser 1 device: automatic deal, automatic dealer, 7-sec results, automatic next, responsive 320-390px')
    browser.close()
