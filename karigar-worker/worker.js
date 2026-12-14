/**
 * Karigar Link Worker — the ONLY thing a karigar's phone talks to.
 *
 * Why it exists: the Firebase database has no per-user login, so a karigar's
 * phone must never be given the database address. Instead the phone talks to
 * this small gatekeeper, which hands out ONLY that one karigar's own open
 * lines (looked up by a long secret token) and accepts ONLY small, validated
 * "kitna bana" numbers. It cannot read or change orders, rates, customers,
 * other karigars, or any other part of the database.
 *
 * Database paths (separate from the main appData — never touches orders):
 *   /karigarLinks/{token}   { vendor, active, createdAt, lastSeen }   (written by the owner's app)
 *   /karigarWork/{token}    { name, updatedAt, lines:[…] }            (published by the owner's app)
 *   /karigarUpdates/{token} { {sid}_{i}: {key, n, at, via} … }        (written ONLY here, read by the owner's app)
 *
 * Endpoints:
 *   GET  /work?t=TOKEN               → that karigar's open lines
 *   POST /submit  {t, sid, items:[{key,n?,pipe?,days?}]}  → ready (n) for review, pipe request, delivery days
 *
 * env: FB_URL (e.g. https://xxx.firebaseio.com), ALLOWED_ORIGIN (the karigar page's origin, or *)
 */
const TOKEN_RE=/^[A-Za-z0-9]{20,48}$/;
const SID_RE=/^[A-Za-z0-9_-]{8,48}$/;
const KEY_RE=/^[A-Za-z0-9_|.\-]{3,120}$/;
const MAX_ITEMS=120, MAX_PENDING=400;
const FLAGS=['kam','mach','maal'];

export default {
  async fetch(req,env){
    const cors={
      'Access-Control-Allow-Origin':env.ALLOWED_ORIGIN||'*',
      'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers':'Content-Type',
      'Cache-Control':'no-store'
    };
    const out=(obj,status)=>new Response(JSON.stringify(obj),{status:status||200,headers:{...cors,'Content-Type':'application/json'}});
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
    const url=new URL(req.url);
    const fb=async(path,init)=>{
      const r=await fetch(env.FB_URL.replace(/\/$/,'')+'/'+path+'.json',init);
      if(!r.ok)throw new Error('fb '+r.status);
      return r.json();
    };
    try{
      if(req.method==='GET'&&url.pathname==='/work'){
        const t=url.searchParams.get('t')||'';
        if(!TOKEN_RE.test(t))return out({error:'bad_link'},400);
        const link=await fb('karigarLinks/'+t);
        if(!link||!link.active)return out({error:'link_off'},404);
        const [work,pend]=await Promise.all([fb('karigarWork/'+t),fb('karigarUpdates/'+t)]);
        const pendBy={};
        Object.values(pend||{}).forEach(u=>{if(u&&u.key)pendBy[u.key]=(pendBy[u.key]||0)+(Number(u.n)||0);});
        const sentAt={};Object.values(pend||{}).forEach(u=>{if(u&&u.key&&u.n)sentAt[u.key]=Math.max(sentAt[u.key]||0,Number(u.at)||0);});
        const all=((work&&work.lines)||[]).map(l=>{
          const done=Number(l.done)||0,total=Number(l.total)||0,pending=pendBy[l.key]||0;
          const p=(pend||{})[pipeId(l.key)];
          const e=(pend||{})[etaId(l.key)];
          return {eta:e&&e.date?{date:e.date,days:e.days}:null,key:l.key,code:l.code,v:l.v||'',name:l.name,img:l.img||'',unit:l.unit,pipe:(p&&p.at)||0,total,done,pending,left:Math.max(0,round(total-done-pending)),seq:Number(l.seq)||0,due:/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(l.due||'')?l.due:''};
        });
        const lines=all.filter(l=>l.left>0);   // a design he has fully reported leaves his work list at once
        // ...but stays under "My updates" until the owner ticks it received (the app then stops publishing it)
        const ready=((work&&work.lines)||[]).filter((l,i)=>!(all[i].left>0)).map(l=>({key:l.key,code:l.code,v:l.v||'',name:l.name,img:l.img||'',unit:l.unit,qty:Number(l.total)||0,at:Math.max(sentAt[l.key]||0,Number(l.ra)||0)}));
        fb('karigarLinks/'+t,{method:'PATCH',body:JSON.stringify({lastSeen:Date.now()})}).catch(()=>{});
        return out({name:(work&&work.name)||link.vendor||'',updatedAt:(work&&work.updatedAt)||0,lines,ready});
      }
      if(req.method==='POST'&&url.pathname==='/submit'){
        const raw=await req.text();
        if(raw.length>20000)return out({error:'too_big'},413);
        let b;try{b=JSON.parse(raw);}catch(e){return out({error:'bad_json'},400);}
        const t=String(b.t||''),sid=String(b.sid||'');
        if(!TOKEN_RE.test(t)||!SID_RE.test(sid))return out({error:'bad_request'},400);
        const link=await fb('karigarLinks/'+t);
        if(!link||!link.active)return out({error:'link_off'},404);
        const items=Array.isArray(b.items)?b.items:[];
        // a resend of something already received is ignored, even after the owner approved it
        const recent=link.recent||{};
        if(recent[sid])return out({ok:true,duplicate:true});
        if(items.length>MAX_ITEMS)return out({error:'too_many'},400);
        if(!items.length&&!FLAGS.includes(b.flag))return out({error:'empty'},400);
        const [work,pend]=await Promise.all([fb('karigarWork/'+t),fb('karigarUpdates/'+t)]);
        const pendObj=pend||{};
        if(Object.keys(pendObj).length>MAX_PENDING)return out({error:'too_many_pending'},429);
        // idempotent: the same submission sent twice (bad network, double tap) is accepted once
        if(Object.keys(pendObj).some(k=>k.indexOf(sid+'_')===0))return out({ok:true,duplicate:true});
        const lineBy={};((work&&work.lines)||[]).forEach(l=>lineBy[l.key]=l);
        const pendBy={};Object.values(pendObj).forEach(u=>{if(u&&u.key)pendBy[u.key]=(pendBy[u.key]||0)+(Number(u.n)||0);});
        const seen=new Set(),patch={},now=Date.now();
        let i=0;
        for(const it of items){
          const key=String(it&&it.key||''),n=Number(it&&it.n);
          if(!KEY_RE.test(key)||!lineBy[key])return out({error:'unknown_line',key},400);
          if(seen.has(key))return out({error:'duplicate_line',key},400);
          seen.add(key);
          const hasPipe=typeof it.pipe==='boolean';
          if(hasPipe){ // one entry per design: asking again keeps the first date, false withdraws it
            const id=pipeId(key);
            if(!it.pipe){if(pendObj[id])patch[id]=null;}
            else if(!pendObj[id])patch[id]={type:'pipe',key,at:now,via:'link'};
          }
          const hasDays=it.days!=null;
          if(hasDays){ // delivery promise: one entry per design, newest answer wins
            const d=Number(it.days);
            if(!Number.isInteger(d)||d<1||d>365)return out({error:'bad_days',key},400);
            const id=etaId(key),old=pendObj[id];
            const date=new Date(now+19800000+d*86400000).toISOString().slice(0,10);   // India date
            const moved=old&&old.date&&old.date!==date;
            patch[id]={type:'eta',key,days:d,date,at:now,via:'link',prev:moved?old.date:(old&&old.prev)||'',changes:((old&&old.changes)||0)+(moved?1:0)};
          }
          if((hasPipe||hasDays)&&it.n==null)continue;
          if(!isFinite(n)||n<=0)return out({error:'bad_number',key},400);
          const l=lineBy[key];
          const left=round((Number(l.total)||0)-(Number(l.done)||0)-(pendBy[key]||0));
          if(n>left+1e-9)return out({error:'too_much',key,left},400);
          patch[sid+'_'+(i++)]={key,n:round(n),at:now,via:'link'};
        }
        if(FLAGS.includes(b.flag))patch[sid+'_f']={type:'flag',flag:b.flag,at:now,via:'link'};
        if(Object.keys(patch).length)await fb('karigarUpdates/'+t,{method:'PATCH',body:JSON.stringify(patch)});
        const keep={};Object.keys(recent).sort((a,b)=>recent[a]-recent[b]).slice(-29).forEach(k=>keep[k]=recent[k]);keep[sid]=now;
        await fb('karigarLinks/'+t+'/recent',{method:'PUT',body:JSON.stringify(keep)});
        return out({ok:true,count:Object.keys(patch).length});
      }
      return out({error:'not_found'},404);
    }catch(e){
      return out({error:'server'},502);
    }
  }
};
function etaId(key){return 'eta_'+String(key).replace(/[^A-Za-z0-9_-]/g,'-');}
function pipeId(key){return 'pipe_'+String(key).replace(/[^A-Za-z0-9_-]/g,'-');}
function round(x){return Math.round(x*100)/100;}
