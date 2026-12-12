from pathlib import Path
from playwright.sync_api import sync_playwright
import re
R=Path(__file__).resolve().parents[1]
files=['sort-engine.js','sort-ui.js','sort-session.js','sort-solo.js','sort.js']
js='\n'.join(re.sub(r'^import .*?;\s*$','',re.sub(r'^export ','',(R/'src/games'/p).read_text(),flags=re.M),flags=re.M) for p in files)
controller=re.sub(r'^import .*?;\s*$','',re.sub(r'^export ','',(R/'src/sort-controller.js').read_text(),flags=re.M),flags=re.M)
js+='\n'+controller
css=(R/'src/games/sort.css').read_text()
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
 pg=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
 pg.set_content('<!doctype html><html lang="ja"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div id="app"></div></body></html>')
 pg.add_script_tag(content=js+'''
const room={meta:{hostUid:'host',phase:'playing',gameId:'shelf_sort',round:3,sortSeats:['u1','u2'],sortSeed:123,sortMode:'easy',sortChaos:true,startedAt:Date.now()},players:{u1:{name:'YOU'},u2:{name:'FRIEND'}},sortBoards:{}};
const state={code:'ABC123',uid:'u1',hostWanted:false,room};
const saved=[];
const store={async sortPublish(code,round,snapshot){room.sortBoards[round]??={};room.sortBoards[round].u1=JSON.parse(JSON.stringify(snapshot));saved.push(snapshot.seq);}};
let result=false;
const ctrl=createSortController({state,store,hostMeta:async o=>{Object.assign(room.meta,o);result=true;},reportError:console.error});
document.getElementById('app').innerHTML=sortGame.player(room,'u1');ctrl.update(room);
window.__sortTest={room,state,store,ctrl,saved,get result(){return result;}};
''')
 pg.wait_for_timeout(150)
 assert pg.evaluate('window.__sortTest.saved.length')==1
 assert pg.locator('.sort-shelf').count()==9
 pg.locator('button.sort-full').first.click()
 pg.locator('button.sort-empty').first.click()
 pg.wait_for_timeout(140)
 assert pg.evaluate('window.__sortTest.saved.at(-1)')==1
 assert pg.evaluate('window.__sortTest.room.sortBoards[3].u1.moves')==1
 # Rebuild from Firebase snapshot to prove data restore
 pg.evaluate('''() => {window.__sortTest.ctrl.stop();document.getElementById('app').innerHTML=sortGame.player(window.__sortTest.room,'u1');window.__sortTest.ctrl.update(window.__sortTest.room);}''')
 assert pg.evaluate('window.__sortTest.room.sortBoards[3].u1.moves')==1
 pg.wait_for_timeout(60)
 assert pg.locator('.sort-shelf').count()==9
 # Host sees individual board snapshots and can complete automatically.
 pg.evaluate('''() => {
 const t=window.__sortTest;t.ctrl.stop();t.state.hostWanted=true;t.state.uid='host';
 t.room.sortBoards[3].u2=createSortGame({seed:123,mode:'easy',chaos:true});
 document.querySelector('#app').innerHTML=sortGame.host(t.room);t.ctrl.update(t.room);
 }''')
 assert pg.locator('.sort-host-card').count()==2
 assert pg.locator('.sort-host-card .sort-shelves').count()==2
 pg.set_viewport_size({'width':1280,'height':820})
 pg.wait_for_timeout(100)
 pg.screenshot(path=str(R/'tests/sort-host-preview.png'),full_page=True)
 pg.evaluate('''() => {
 const t=window.__sortTest;for(const uid of ['u1','u2']){const g=t.room.sortBoards[3][uid];g.phase='clear';g.board=g.board.map(()=> '---');g.cleared=g.total;g.elapsedMs=uid==='u1'?49000:39000;}
 t.ctrl.update(t.room);
 }''')
 pg.wait_for_timeout(50)
 assert pg.evaluate('window.__sortTest.result===true')
 assert pg.evaluate('window.__sortTest.room.meta.phase')=='results'
 assert not errors,errors
 b.close()
print('PASS Firebase-like publish, restore, host aggregated boards, 2-player auto-final, no browser errors')
