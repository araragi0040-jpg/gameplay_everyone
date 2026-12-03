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
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.set_content(html,wait_until='load')
  assert page.locator('#solo-bj-round-count').count()==1
  page.locator('#solo-bj-round-count').fill('2')
  page.locator('[data-solo-bj="start"]').click()
  page.locator('.bj-bet-tap-zone').wait_for(timeout=10000)
  assert 'ROUND 1 / 2' in page.locator('.bj-phone-top').inner_text()
  for _ in range(5):page.locator('.bj-phone-stage small').click()
  page.wait_for_function("document.querySelector('.bj-phone-stage')?.textContent.includes('ALL-IN') || document.querySelector('.bj-controls,.bj-round-result') !== null",timeout=10000)
  for round_num in [1,2]:
   if round_num==2:
    page.locator('.bj-bet-tap-zone').wait_for(timeout=13000)
    assert 'ROUND 2 / 2' in page.locator('.bj-phone-top').inner_text()
    page.locator('[data-action="blackjack-bet"][data-value="50"]').click()
   for _ in range(50):
    if page.locator('.bj-round-result').count():break
    if page.locator('[data-action="blackjack-stand"]').count() and page.locator('[data-action="blackjack-stand"]').is_enabled():
     page.locator('[data-action="blackjack-stand"]').click()
    page.wait_for_timeout(100)
   page.locator('.bj-round-result').wait_for(timeout=10000)
  page.locator('[data-solo-bj="reset"]').wait_for(timeout=13000)
  page.locator('[data-solo-bj="reset"]').click()
  assert page.locator('#solo-bj-round-count').input_value()=='2'
  assert not errors,errors
  dims=page.evaluate('() => ({height:innerHeight,scrollHeight:document.documentElement.scrollHeight})')
  assert dims['scrollHeight']<=dims['height']+2,dims
  page.close()
  print(f'PASS solo browser {width}x{height}: set rounds, 5 secret taps, 2 rounds, return to settings, no scroll')
 browser.close()
