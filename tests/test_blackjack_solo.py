"""Chromium integration smoke test using source modules inlined into about:blank.
No Firebase or web server required; exercises the real solo adapter and blackjack game.
"""
import re
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
def js(p):
    s=(ROOT/p).read_text()
    s=re.sub(r'(?m)^import\s*\{[^}]*\}\s*from\s*[^;]+;\s*$', '', s)
    s=re.sub(r'\bexport\s+(?=(const|function|async|class)\b)', '', s)
    return s
src='\n'.join(js(p) for p in ['src/games/blackjack-data.js','src/games/blackjack.js','src/games/blackjack-solo.js'])
css=(ROOT/'solo.css').read_text()+'\n'+(ROOT/'src/games/blackjack.css').read_text()
page_html=f'''<!doctype html><html lang="ja"><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no"><style>{css}</style></head><body class="solo-in-game solo-immersive"><div id="solo-app"><header class="solo-header">🃏 ブラックジャック</header><main class="solo-content"><div id="root"></div></main></div><script>{src}\nwindow.__soloCleanup=mountBlackjackSolo(document.getElementById('root'));</script></body></html>'''
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    errors=[];page.on('pageerror',lambda x:errors.append(str(x)))
    page.set_content(page_html,wait_until='load',timeout=15000)
    page.locator('[data-action="blackjack-bet"]').first.wait_for(timeout=12000)
    assert 'BLACKJACK' in page.content()
    print('start',page.locator('.bj-phone').inner_text()[:130])
    page.locator('[data-action="blackjack-bet"][data-value="50"]').click()
    page.wait_for_function("!!document.querySelector('.bj-phone-hands,.bj-round-result')",timeout=15000)
    stage='settlement' if page.locator('.bj-round-result').count() else 'player';print('after bet',stage, 'cards',page.locator('.bj-phone .bj-card').count())
    (ROOT/'tests').mkdir(exist_ok=True)
    page.screenshot(path=str(ROOT/'tests'/'blackjack-solo-preview.png'))
    if stage=='player':
        page.locator('[data-action="blackjack-stand"]').click()
        page.wait_for_timeout(450)
        print("AFTER STAND",page.locator(".bj-phone").inner_text()[:330],"ERROR",page.locator(".solo-bj-error").all_inner_texts(),"PAGEERROR",errors)
        page.wait_for_selector(".bj-round-result",timeout=15000)
    print('settlement',page.locator('.bj-round-result').inner_text())
    page.locator('[data-solo-bj="next"]').click()
    page.locator('[data-action="blackjack-bet"]').first.wait_for(timeout=15000)
    print('round two',page.locator('.bj-phone-top').inner_text())
    for w,h in [(320,568),(360,640),(390,844)]:
        page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(160)
        sizes=page.evaluate('''() => ({viewport:innerHeight,scroll:document.documentElement.scrollHeight,phone:document.querySelector('.bj-phone').getBoundingClientRect().bottom,root:document.querySelector('#root').getBoundingClientRect().bottom})''')
        print('viewport',w,h,sizes)
        assert sizes['scroll'] <= sizes['viewport']+2,(w,h,sizes)
    # Finish the entire 10-round solo session, including the final screen.
    for number in range(2,11):
        page.locator('[data-action="blackjack-bet"][data-value="10"]').click()
        page.wait_for_function("!!document.querySelector('.bj-controls,.bj-round-result')",timeout=12000)
        if page.locator('.bj-controls').count():
            page.locator('[data-action="blackjack-stand"]').click()
        page.wait_for_selector('.bj-round-result',timeout=12000)
        page.locator('[data-solo-bj="next"]').click()
        if number < 10:
            page.locator('[data-action="blackjack-bet"]').first.wait_for(timeout=12000)
    page.locator('.bj-big-result').wait_for(timeout=12000)
    print('10 rounds finished:',page.locator('.bj-big-result').inner_text())
    page.locator('[data-solo-bj="reset"]').click()
    page.locator('[data-action="blackjack-bet"]').first.wait_for(timeout=12000)
    print('rematch reset:',page.locator('.bj-phone-top').inner_text())
    print('page errors',errors)
    assert not errors
    b.close()
