import re
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
def source(path):
 s=(ROOT/path).read_text();s=re.sub(r'(?m)^import\s*\{[^}]*\}\s*from\s*[^;]+;\s*$','',s);return re.sub(r'\bexport\s+(?=(const|function|async|class)\b)','',s)
src=source('src/games/blackjack-data.js')+'\n'+source('src/games/blackjack.js')
css=(ROOT/'solo.css').read_text()+'\n'+(ROOT/'src/games/blackjack.css').read_text()
html=f'''<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><style>{css}</style></head><body class="solo-immersive"><div id="solo-app"><header class="solo-header">BLACKJACK</header><main class="solo-content" style="max-width:670px;width:100%"><div id="root" style="flex:1;min-height:0;display:flex;flex-direction:column"><div class="solo-bj-tools">🃏 対戦中</div><div class="blackjack-phone-layout" id="game"></div></div></main></div><script>{src}
 const room={{meta:{{hostUid:'host',round:1,phase:'playing',gameId:'blackjack'}},players:{{p:{{name:'あなた',online:true}}}},blackjack:{{stage:'player',matchKey:'1',roundNo:2,totalRounds:10,seats:['p'],players:{{p:{{chips:850,hands:[{{cards:['S:9','H:9'],bet:50,status:'playing'}},{{cards:['D:8','C:9'],bet:50,status:'playing'}}]}}}},dealer:{{cards:['H:K'],hiddenCount:1}},currentUid:'p',currentHand:0,turnToken:2}}}};
 document.getElementById('game').innerHTML=blackjackGame.player(room,'p');
 </script></body></html>'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 page=b.new_page(viewport={'width':320,'height':568},is_mobile=True,has_touch=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content(html)
 for w,h in [(320,568),(360,640),(390,844)]:
  page.set_viewport_size({'width':w,'height':h});page.wait_for_timeout(120)
  v=page.evaluate('''() => {const x=q=>document.querySelector(q).getBoundingClientRect();return {vw:innerWidth,vh:innerHeight,scroll:document.documentElement.scrollHeight,phone:x('.bj-phone').bottom,controls:x('.bj-controls').bottom,hand:x('.bj-phone-hands').bottom,cards:document.querySelectorAll('.bj-phone-hand').length}}''')
  print(w,h,v)
  assert v['scroll']<=v['vh']+2
  assert v['controls']<=v['vh']+2
  assert v['cards']==2
 assert not errors,errors
 b.close()
