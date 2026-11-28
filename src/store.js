import { firebaseConfig } from './config.js';
import { randomCode } from './utils.js';

const demoPrefix = '4u_games_demo_room_';
const isConfigured = ['apiKey','authDomain','databaseURL','projectId','appId'].every(k=>Boolean(firebaseConfig[k]));
export const storeMode = isConfigured ? 'firebase' : 'demo';

class DemoStore {
  constructor(){
    this.uid = sessionStorage.getItem('4u_games_demo_uid') || crypto.randomUUID();
    sessionStorage.setItem('4u_games_demo_uid', this.uid);
    this.bc=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('4u_games_demo'):null;
  }
  async init(){return this.uid;}
  read(code){try{return JSON.parse(localStorage.getItem(demoPrefix+code));}catch{return null;}}
  save(code,room){
    if(room===null)localStorage.removeItem(demoPrefix+code);
    else localStorage.setItem(demoPrefix+code,JSON.stringify(room));
    this.bc?.postMessage(code);
    this.cb?.(this.code===code?room:this.read(this.code));
  }
  async createRoom(){
    let code;
    do {code=randomCode();}while(this.read(code));
    this.save(code,{meta:{hostUid:this.uid,gameId:'tap',phase:'lobby',round:0,createdAt:Date.now()},players:{},inputs:{}});
    return code;
  }
  async exists(code){return Boolean(this.read(code));}
  async join(code,name){
    const room=this.read(code);if(!room)throw Error('ルームが見つかりません。');
    room.players ||= {};
    room.players[this.uid]={name,online:true,joinedAt:room.players[this.uid]?.joinedAt||Date.now()};
    this.save(code,room);
  }
  subscribe(code,fn){
    this.code=code;this.cb=fn;
    const changed=e=>{if(e.key===demoPrefix+code)fn(this.read(code));};
    const broadcast=e=>{if(e.data===code)fn(this.read(code));};
    window.addEventListener('storage',changed);
    this.bc?.addEventListener('message',broadcast);
    fn(this.read(code));
    return ()=>{window.removeEventListener('storage',changed);this.bc?.removeEventListener('message',broadcast);this.cb=null;};
  }
  mutate(code,fn){const room=this.read(code);if(!room)throw Error('部屋が終了しました。');fn(room);this.save(code,room);}
  async updateMeta(code,updates){this.mutate(code,r=>Object.assign(r.meta,updates));}
  async incrementInput(code,round,field,max=9999){this.mutate(code,r=>{r.inputs ||= {};r.inputs[round] ||= {};r.inputs[round][this.uid] ||= {};r.inputs[round][this.uid][field]=Math.min(max,(r.inputs[round][this.uid][field]||0)+1);});}
  async setInput(code,round,data){this.mutate(code,r=>{r.inputs ||= {};r.inputs[round] ||= {};r.inputs[round][this.uid]=data;});}
  async sendTetrisCommand(code,round,action){
    this.mutate(code,r=>{r.commands ||= {};r.commands[round] ||= {};r.commands[round][this.uid] ||= {};
      r.commands[round][this.uid][crypto.randomUUID()]={action,at:Date.now()};});
  }
  async setTetrisReady(code,round){
    this.mutate(code,r=>{r.ready ||= {};r.ready[round] ||= {};r.ready[round][this.uid]=Date.now();});
  }
  async publishTetrisFrame(code,round,frame){
    this.mutate(code,r=>{r.live ||= {};r.live[round]=frame;});
  }
  async ackTetrisCommands(code,round,keys){
    if(!keys.length)return;
    this.mutate(code,r=>{for(const [uid,id] of keys){delete r.commands?.[round]?.[uid]?.[id];}});
  }
  async setBattleReady(code,round){
    this.mutate(code,r=>{r.battleReady ||= {};r.battleReady[round] ||= {};r.battleReady[round][this.uid]=Date.now();});
  }
  async publishBattleFrame(code,round,frame){
    this.mutate(code,r=>{r.battleFrames ||= {};r.battleFrames[round] ||= {};r.battleFrames[round][this.uid]=frame;});
  }
  async close(code){this.save(code,null);}
}

class FirebaseStore {
  async init(){
    const ver='12.4.0';
    const [app,auth,db] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${ver}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${ver}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${ver}/firebase-database.js`)
    ]);
    this.api=db;
    const instance=app.initializeApp(firebaseConfig);
    // A party participant is one browser tab/session, not the whole browser profile.
    // Default LOCAL auth reuses the same anonymous uid across tabs, making P1/P2
    // overwrite one another in rooms/{code}/players/{uid}.
    // Session persistence keeps an identity stable on refresh, but separates tabs.
    this.auth=auth.initializeAuth(instance,{persistence:auth.browserSessionPersistence});
    this.db=db.getDatabase(instance);
    await new Promise((res,rej)=>{const unsub=auth.onAuthStateChanged(this.auth,u=>{unsub();res(u);},rej);});
    if(!this.auth.currentUser)await auth.signInAnonymously(this.auth);
    this.uid=this.auth.currentUser.uid;
    return this.uid;
  }
  R(path){return this.api.ref(this.db,path);}
  async createRoom(){
    for(let i=0;i<8;i++){
      const code=randomCode();
      const room={meta:{hostUid:this.uid,gameId:'tap',phase:'lobby',round:0,createdAt:Date.now()}};
      const result=await this.api.runTransaction(this.R(`rooms/${code}`),current=>current===null?room:undefined,{applyLocally:false});
      if(result.committed)return code;
    }
    throw Error('部屋番号を確保できませんでした。もう一度お試しください。');
  }
  async exists(code){const s=await this.api.get(this.R(`rooms/${code}/meta`));return s.exists();}
  async join(code,name){
    if(!await this.exists(code))throw Error('ルームが見つかりません。');
    const r=this.R(`rooms/${code}/players/${this.uid}`);
    const existing=await this.api.get(r);
    await this.api.set(r,{name,online:true,joinedAt:existing.val()?.joinedAt||Date.now()});
    const presence=this.R(`rooms/${code}/players/${this.uid}/online`);
    const watch=this.api.onValue(this.R('.info/connected'),async snap=>{
      if(!snap.val())return;
      try{await this.api.onDisconnect(presence).set(false);await this.api.set(presence,true);}catch(err){console.warn('presence:',err);}
    });
    this.presenceStop?.();this.presenceStop=watch;
  }
  subscribe(code,fn){return this.api.onValue(this.R(`rooms/${code}`),snap=>fn(snap.val()),err=>{console.error('watch:',err);fn(null,err);});}
  async updateMeta(code,updates){await this.api.update(this.R(`rooms/${code}/meta`),updates);}
  async incrementInput(code,round,field,max=9999){
    await this.api.runTransaction(this.R(`rooms/${code}/inputs/${round}/${this.uid}`),v=>({...v,[field]:Math.min(max,(v?.[field]||0)+1)}),{applyLocally:false});
  }
  async setInput(code,round,data){await this.api.set(this.R(`rooms/${code}/inputs/${round}/${this.uid}`),data);}
  async sendTetrisCommand(code,round,action){
    await this.api.set(this.api.push(this.R(`rooms/${code}/commands/${round}/${this.uid}`)),{action,at:Date.now()});
  }
  async setTetrisReady(code,round){
    await this.api.set(this.R(`rooms/${code}/ready/${round}/${this.uid}`),Date.now());
  }
  async publishTetrisFrame(code,round,frame){
    await this.api.set(this.R(`rooms/${code}/live/${round}`),frame);
  }
  async ackTetrisCommands(code,round,keys){
    if(!keys.length)return;
    const updates=Object.fromEntries(keys.map(([uid,id])=>[`${uid}/${id}`,null]));
    await this.api.update(this.R(`rooms/${code}/commands/${round}`),updates);
  }
  async setBattleReady(code,round){
    await this.api.set(this.R(`rooms/${code}/battleReady/${round}/${this.uid}`),Date.now());
  }
  async publishBattleFrame(code,round,frame){
    await this.api.set(this.R(`rooms/${code}/battleFrames/${round}/${this.uid}`),frame);
  }
  async close(code){await this.api.remove(this.R(`rooms/${code}`));}
}

export const store=isConfigured?new FirebaseStore():new DemoStore();
