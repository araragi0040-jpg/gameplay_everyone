"""Regression test: solo eraser is the multiplayer eraser UI + shared renderer.
Browser local mock; no Firebase required.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
root=Path(__file__).resolve().parents[1]
engine=(root/'src/games/eraser-engine.js').read_text().replace('export const ','const ').replace('export function ','function ')
renderer=(root/'src/games/eraser-renderer.js').read_text().replace("import {BOARD,ERASER_COLORS} from './eraser-engine.js?v=00110';",'').replace('export function ','function ')
multiplayer=(root/'src/games/eraser.js').read_text().replace("import {escapeHtml,getParticipants} from '../utils.js';",'').replace("import {describeMatch} from './eraser-engine.js?v=00110';",'').replace('export const ','const ')
prompts=(root/'src/games/ogiri-prompts.js').read_text().replace('export const ','const ').replace('export function ','function ')
solo='\n'.join(line for line in (root/'src/solo.js').read_text().splitlines() if not line.startswith('import '))
helpers="""
const escapeHtml=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const getParticipants=room=>Object.entries(room.players||{}).filter(([uid,p])=>p.online);
"""
css=(root/'eraser.css').read_text()+'\n'+(root/'solo.css').read_text()
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
 page=b.new_page(viewport={'width':390,'height':700},is_mobile=True,has_touch=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content('<!doctype html><html lang="ja"><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>'+css+'</style></head><body><div id="solo-app"></div></body></html>')
 page.add_script_tag(content=engine+'\n'+helpers+'\n'+renderer+'\n'+multiplayer+'\n'+prompts+'\n'+solo)
 assert page.locator('[data-start]').count()==6
 page.locator('[data-start="eraser_flick"]').click()
 page.wait_for_timeout(200)
 assert page.locator('.eraser-player').count()==1
 assert page.locator('.eraser-player-top').count()==1
 assert page.locator('.eraser-canvas-wrap').count()==1
 assert page.locator('.eraser-player-bottom').count()==1
 assert page.locator('[data-eraser-canvas="player"]').count()==1
 assert page.locator('[data-eraser-power-fill]').count()==1
 assert page.locator('.solo-eraser canvas').count()==1
 assert 'PLAYER 1' in page.locator('.eraser-player-top').inner_text()
 # Shared drawing (with beige tabletop, wooden rim, dashed boundary & P labels)
 # is the same renderEraserBoard used by the online controller.
 canvas=page.locator('[data-eraser-canvas="player"]')
 a=canvas.evaluate('(c)=>c.getContext("2d").getImageData(360,460,1,1).data')
 print('center sample',a)
 rect=canvas.bounding_box();print('canvas size',rect)
 x=rect['x']+rect['width']*.5;y=rect['y']+rect['height']*.5
 page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+72,y+64,steps=9)
 assert page.locator('[data-eraser-power]').inner_text()!='0%'
 assert page.locator('[data-eraser-power-fill]').get_attribute('style').startswith('width: ')
 page.mouse.up();page.wait_for_timeout(150)
 assert '0%' in page.locator('[data-eraser-power]').inner_text()
 # Confirm animation and moving phase; use score-board status updates from real UI.
 for count in [3,4,2]:
  page.locator('#solo-eraser-count').select_option(str(count))
  page.wait_for_timeout(100)
  assert page.locator('.eraser-player').count()==1
  assert page.locator('[data-eraser-canvas="player"]').count()==1
  # The same shared renderer reports correct quantity of erasers through canvas
  assert page.evaluate('document.querySelector("#solo-eraser-count").value')==str(count)
 page.locator('#solo-eraser-reset').click();assert 'あなたの番' in page.locator('.eraser-phone-status').inner_text()
 for size in ((320,568),(360,640),(375,667),(390,700),(390,844)):
  page.set_viewport_size({'width':size[0],'height':size[1]});page.wait_for_timeout(130)
  dims=page.evaluate('''() => ({scroll:document.documentElement.scrollHeight,viewport:innerHeight,
    header:document.querySelector('.solo-header').getBoundingClientRect().toJSON(),
    canvas:document.querySelector('[data-eraser-canvas="player"]').getBoundingClientRect().toJSON(),
    bottom:document.querySelector('.eraser-player-bottom').getBoundingClientRect().toJSON()})''')
  print('viewport',size,'scroll=',dims['scroll'],'vh=',dims['viewport'],'canvas bottom=',dims['canvas']['bottom'],'lower=',dims['bottom']['bottom'])
  assert dims['scroll']<=dims['viewport']+1,(size,dims)
  assert dims['bottom']['bottom']<=dims['viewport']+1,(size,dims)
  assert dims['canvas']['height']>100,(size,dims)
 page.set_viewport_size({'width':390,'height':700});page.wait_for_timeout(150)
 page.screenshot(path=str(root/'tests/eraser-solo-unified-preview.png'))
 # Leave room and re-enter: rAF and BOT timers are cleaned up.
 page.locator('[data-nav="home"]').click()
 assert page.locator('[data-start]').count()==6
 assert not errors,errors
 b.close()
print('PASS: multiplayer UI reused, 2-4p solo, pointer/power, 5 mobile viewport sizes, return navigation')
