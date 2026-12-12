from pathlib import Path
from playwright.sync_api import sync_playwright
import re
R=Path(__file__).resolve().parents[1]
files=['sort-engine.js','sort-ui.js','sort-session.js','sort-solo.js','sort.js']
js='\n'.join(re.sub(r'^import .*?;\s*$','',re.sub(r'^export ','',(R/'src/games'/p).read_text(),flags=re.M),flags=re.M) for p in files)
css=(R/'solo.css').read_text()+'\n'+(R/'src/games/sort.css').read_text()
with sync_playwright() as p:
 b=p.chromium.launch(headless=True, executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
 pg=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 errors=[];pg.on('pageerror',lambda e: errors.append(str(e)))
 pg.set_content('<!doctype html><html lang="ja"><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no"><style>'+css+'</style></head><body class="solo-in-game solo-immersive"><div id="solo-app"><header class="solo-header">〈 ゲーム一覧　🧺 おかたづけ大作戦</header><main id="solo-play" class="solo-content"></main></div></body></html>')
 pg.add_script_tag(content=js+'\nwindow.__sortCleanup=mountSortSolo(document.getElementById("solo-play"));')
 assert pg.locator('.sort-player').count()==1
 assert pg.locator('.sort-shelf').count()==12
 assert pg.locator('.sort-slot').count()==36
 assert pg.locator('.sort-empty').count()==9
 src=pg.locator('button.sort-full').first
 selected=src.get_attribute('data-sort-cell')
 src.click()
 assert pg.locator('.sort-selected').count()==1
 pg.locator('button.sort-empty').first.click()
 assert pg.locator('.sort-selected').count()==0
 assert pg.locator('[data-sort-tip]').inner_text().startswith('商品をタップ')
 assert pg.locator('.sort-slot').count()==36
 pg.locator('[data-sort-solo-mode]').select_option('easy')
 assert pg.locator('.sort-shelf').count()==9
 pg.locator('[data-sort-solo-mode]').select_option('normal')
 assert pg.locator('.sort-shelf').count()==12
 pg.locator('[data-sort-solo-chaos]').uncheck()
 assert 'のんびり' in pg.locator('[data-sort-level]').inner_text()
 pg.locator('[data-sort-reset]').click()
 for w,h in [(320,568),(360,640),(375,667),(390,700),(390,844)]:
  pg.set_viewport_size({'width':w,'height':h});pg.wait_for_timeout(100)
  d=pg.evaluate('''() => {const r=x=>x.getBoundingClientRect();return {scroll:document.documentElement.scrollHeight,vh:innerHeight,overflow:document.documentElement.scrollWidth-innerWidth,board:r(document.querySelector('.sort-board')).toJSON(),last:r(document.querySelector('.sort-actions')).toJSON(),shell:r(document.querySelector('.sort-player')).toJSON(),cells:[...document.querySelectorAll('.sort-slot')].map(x=>r(x).height)};}''')
  print('VIEW',w,h,'scroll',d['scroll'],'board',round(d['board']['height']),'cell',round(min(d['cells'])),'bottom',round(d['last']['bottom']))
  assert d['scroll']<=h+1,(w,h,d)
  assert d['overflow']<=1,(w,h,d)
  assert d['last']['bottom']<=h+1,(w,h,d)
  assert min(d['cells'])>12,(w,h,d)
 pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(200)
 pg.screenshot(path=str(R/'tests/sort-solo-preview.png'))
 # Single shared player display in multiplayer (without running Firebase)
 pg.evaluate('window.__sortCleanup()')
 pg.locator('#solo-play').evaluate('el=>el.innerHTML=renderSortPlayerShell()')
 pg.evaluate('''() => {const g=createSortGame({seed:300,mode:'normal',chaos:true});const root=document.querySelector('.sort-player');window.__mp=mountSortSession(root,{seed:300,mode:'normal',chaos:true});}''')
 assert pg.locator('.sort-shelf').count()==12
 pg.evaluate('window.__mp.destroy()')
 assert not errors,errors
 b.close()
print('PASS solo/multi shared DOM, responsive 5 sizes, click-to-move, configuration, reset, no browser errors')
