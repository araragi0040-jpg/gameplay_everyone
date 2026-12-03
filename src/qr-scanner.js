/** 4U GAMES built-in room-QR reader. No camera frames or QR content are sent to Firebase. */

const ROOM_CODE_RE=/^[A-Z2-9]{6}$/;
const QR_SCRIPT_URLS=[
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js',
  'https://unpkg.com/jsqr@1.4.0/dist/jsQR.js'
];

function normalizedAppPath(path){
  return (path.replace(/\/index\.html$/i,'/').replace(/\/+$/,'')||'/');
}
/** Extract only the room id. Never follow an arbitrary URL found in a QR code. */
export function parseRoomQrPayload(payload,currentHref){
  const value=String(payload||'').trim();
  if(ROOM_CODE_RE.test(value.toUpperCase()))return value.toUpperCase();
  if(!/^https?:\/\//i.test(value))throw Error('4U GAMESの参加QRコードを読み取ってください。');
  let scanned,current;
  try{scanned=new URL(value);current=new URL(currentHref);}catch{throw Error('QRコードのURLを読み取れませんでした。');}
  if(scanned.origin!==current.origin||normalizedAppPath(scanned.pathname)!==normalizedAppPath(current.pathname)){
    throw Error('別のサイトのQRコードです。この4U GAMESの参加QRを読み取ってください。');
  }
  const code=String(scanned.searchParams.get('room')||'').toUpperCase();
  if(!ROOM_CODE_RE.test(code))throw Error('QRコードに有効なルーム番号がありません。');
  return code;
}

let scriptPromise=null;
function loadQrLibrary(doc){
  if(typeof window.jsQR==='function')return Promise.resolve(window.jsQR);
  if(scriptPromise)return scriptPromise;
  const loadOne=(src)=>new Promise((resolve,reject)=>{
    const script=doc.createElement('script');script.src=src;script.async=true;
    let settled=false;
    const done=(err,fn)=>{if(settled)return;settled=true;clearTimeout(timer);if(err){script.remove();reject(err);}else resolve(fn);};
    const timer=setTimeout(()=>done(Error('QRライブラリの読み込みがタイムアウトしました。')),7000);
    script.onload=()=>typeof window.jsQR==='function'?done(null,window.jsQR):done(Error('QRライブラリを利用できません。'));
    script.onerror=()=>done(Error('QRライブラリの取得に失敗しました。'));
    doc.head.append(script);
  });
  scriptPromise=(async()=>{
    for(const src of QR_SCRIPT_URLS){try{return await loadOne(src);}catch(err){console.warn('QR decoder load:',err);}}
    throw Error('QR読み取り機能の読み込みに失敗しました。通信状態を確認してください。');
  })();
  scriptPromise.catch(()=>{scriptPromise=null;});
  return scriptPromise;
}

async function nativeDetector(){
  if(typeof window.BarcodeDetector!=='function')return null;
  try{
    if(typeof window.BarcodeDetector.getSupportedFormats==='function'){
      const formats=await window.BarcodeDetector.getSupportedFormats();
      if(!formats.includes('qr_code'))return null;
    }
    return new window.BarcodeDetector({formats:['qr_code']});
  }catch{return null;}
}

export function createQrScanner({onRoomCode}){
  let session=null;
  const visible=()=>session?.overlay?.isConnected;
  function status(s,message,error=false){
    const el=s.overlay.querySelector('.qr-scan-status');
    if(el){el.textContent=message;el.classList.toggle('is-error',error);}
  }
  function stop(s){
    s.active=false;
    if(s.raf)cancelAnimationFrame(s.raf);
    if(s.stream){for(const track of s.stream.getTracks())track.stop();s.stream=null;}
    if(s.video){s.video.pause();s.video.srcObject=null;}
  }
  function close(){
    const s=session;
    if(!s)return;
    session=null;stop(s);document.removeEventListener('visibilitychange',s.visibilityHandler);
    window.removeEventListener('pagehide',s.pagehideHandler);
    document.removeEventListener('keydown',s.keyHandler);
    s.overlay.remove();s.restoreFocus?.focus?.();
  }
  function found(s,text){
    if(session!==s||s.handled)return;
    let code;
    try{code=parseRoomQrPayload(text,location.href);}catch(e){status(s,e.message,true);return;}
    s.handled=true;close();onRoomCode(code);
  }
  function decodePixels(s,source){
    const vw=source.videoWidth||source.naturalWidth||source.width;
    const vh=source.videoHeight||source.naturalHeight||source.height;
    if(!vw||!vh)return null;
    const ratio=Math.min(1,640/Math.max(vw,vh));
    s.canvas.width=Math.max(1,Math.round(vw*ratio));s.canvas.height=Math.max(1,Math.round(vh*ratio));
    s.ctx.drawImage(source,0,0,s.canvas.width,s.canvas.height);
    const pixels=s.ctx.getImageData(0,0,s.canvas.width,s.canvas.height);
    const result=window.jsQR?.(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
    return result?.data||null;
  }
  async function loop(s,time){
    if(session!==s||!s.active)return;
    if(time-s.lastScan<170){s.raf=requestAnimationFrame(t=>loop(s,t));return;}
    s.lastScan=time;
    if(s.busy){s.raf=requestAnimationFrame(t=>loop(s,t));return;}
    s.busy=true;
    try{
      if(s.video.readyState>=2){
        let value=null;
        if(s.detector){
          try{const found=await s.detector.detect(s.video);value=found[0]?.rawValue||null;}
          catch(e){s.nativeErrors++;if(s.nativeErrors>=3){s.detector=null;void loadQrLibrary(document).catch(err=>status(s,err.message,true));}}
        }
        if(!value&&typeof window.jsQR==='function')value=decodePixels(s,s.video);
        if(value)found(s,value);
      }
    }catch(e){console.warn('QR scan:',e);}
    finally{s.busy=false;if(session===s&&s.active)s.raf=requestAnimationFrame(t=>loop(s,t));}
  }
  function cameraError(error){
    if(error?.name==='NotAllowedError'||error?.name==='PermissionDeniedError')return 'カメラが許可されていません。ブラウザのカメラ権限を許可してください。';
    if(error?.name==='NotFoundError')return 'カメラが見つかりません。写真の選択か番号入力をご利用ください。';
    if(error?.name==='NotReadableError')return 'カメラをほかのアプリが使用中です。終了してから再度お試しください。';
    return `カメラを開始できません：${error?.message||error}`;
  }
  async function start(s,cameraPromise){
    try{
      // BarcodeDetector works on some Android browsers; JS fallback supports iOS Safari.
      const detectorPromise=nativeDetector();
      let libraryPromise=null;
      // Eagerly load software decoder to recover if native implementation fails or misses QR.
      libraryPromise=loadQrLibrary(document).catch(e=>{if(session===s)status(s,e.message,true);return null;});
      s.stream=await cameraPromise;
      if(session!==s){for(const track of s.stream.getTracks())track.stop();return;}
      s.video.srcObject=s.stream;
      await s.video.play();
      if(session!==s)return;
      s.detector=await detectorPromise;
      if(!s.detector){
        const decoder=await libraryPromise;
        if(session!==s)return;
        if(!decoder){status(s,'QR読み取り機能を使用できません。通信状態を確認するか、ルーム番号を入力してください。',true);stop(s);return;}
      }
      status(s,'QRコードを四角い枠の中に映してください。');
      s.raf=requestAnimationFrame(t=>loop(s,t));
    }catch(e){if(session!==s)return;stop(s);status(s,cameraError(e),true);}
  }
  function open(){
    close();
    const restoreFocus=document.activeElement;
    const overlay=document.createElement('div');overlay.className='qr-overlay';
    overlay.innerHTML=`<section class="qr-dialog" role="dialog" aria-modal="true" aria-label="QRコードを読み取る">
      <div class="qr-dialog-heading"><div><h2>📷 QRコードを読み取る</h2><div class="small">PCに表示された4U GAMESの参加QRを映してください。</div></div>
        <button type="button" class="btn outline" data-qr-close>閉じる</button></div>
      <div class="qr-camera-frame"><video playsinline webkit-playsinline autoplay muted></video><div class="qr-crosshair" aria-hidden="true"></div></div>
      <div role="status" aria-live="polite" class="qr-scan-status">カメラを起動しています…</div>
      <div class="qr-fallback"><label class="btn outline qr-file-label">🖼️ 写真から読み取る<input class="qr-file-input" type="file" accept="image/*"></label>
        <form class="qr-manual-form"><input name="code" maxlength="6" placeholder="部屋番号（6桁）" autocomplete="off" aria-label="部屋番号" required><button class="btn secondary" type="submit">番号で参加</button></form></div>
      <p class="qr-help">カメラが開かない場合はHTTPSでアクセスし、ブラウザのカメラ権限をご確認ください。読み取れないときは番号入力でも参加できます。</p></section>`;
    document.body.append(overlay);
    const s={overlay,restoreFocus,video:overlay.querySelector('video'),stream:null,active:true,handled:false,raf:null,lastScan:0,busy:false,nativeErrors:0,detector:null,
      canvas:document.createElement('canvas'),visibilityHandler:()=>{if(document.hidden)close();},pagehideHandler:close,keyHandler:e=>{if(e.key==='Escape')close();}};
    s.ctx=s.canvas.getContext('2d',{willReadFrequently:true});session=s;
    overlay.querySelector('[data-qr-close]').addEventListener('click',close);
    overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
    document.addEventListener('visibilitychange',s.visibilityHandler);
    window.addEventListener('pagehide',s.pagehideHandler);
    document.addEventListener('keydown',s.keyHandler);
    overlay.querySelector('.qr-manual-form').addEventListener('submit',e=>{
      e.preventDefault();found(s,new FormData(e.currentTarget).get('code'));
    });
    overlay.querySelector('.qr-file-input').addEventListener('change',async e=>{
      const file=e.target.files?.[0];if(!file||session!==s)return;
      status(s,'画像からQRコードを読み取っています…');
      try{
        const jsqr=await loadQrLibrary(document);
        if(session!==s)return;
        const img=new Image(),url=URL.createObjectURL(file);
        try{
          await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('画像を開けませんでした。'));img.src=url;});
          if(session!==s)return;
          const decoded=decodePixels(s,img);
          if(decoded)found(s,decoded);else status(s,'画像内のQRコードを読み取れませんでした。別の写真か番号入力をお試しください。',true);
        }finally{URL.revokeObjectURL(url);}
      }catch(err){if(session===s)status(s,err.message,true);}
      e.target.value='';
    });
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
      status(s,'このブラウザではサイト内カメラを使えません。HTTPSで開くか、写真・番号入力をご利用ください。',true);
      return;
    }
    // Request permission directly within a real button click, prior to asynchronous awaits.
    const cameraPromise=navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});
    void start(s,cameraPromise);
  }
  return {open,close,get isOpen(){return visible();}};
}
