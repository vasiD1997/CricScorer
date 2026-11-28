// Server-side logic: login, permissions, scoring rules, stats. The browser never touches the database.
const crypto=require('crypto');
const {createClient}=require('@supabase/supabase-js');
const E=require('../engine.js');
const SECRET=process.env.SESSION_SECRET||'';
let sb=null;const db=()=>sb||(sb=createClient(new URL(process.env.SUPABASE_URL.trim()).origin,process.env.SUPABASE_SERVICE_KEY.trim(),{auth:{persistSession:false}}));
const bad=(msg,status=400)=>{throw{status,msg}};
const str=(v,n)=>String(v==null?'':v).trim().slice(0,n);
const int=(v,a,b,d)=>{v=parseInt(v,10);return isNaN(v)?d:Math.min(b,Math.max(a,v))};
const uid=()=>crypto.randomBytes(4).toString('hex');
const gen=()=>Array.from(crypto.randomBytes(6),x=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x%32]).join('');
const hmac=p=>crypto.createHmac('sha256',SECRET).update(p).digest('base64url');
const sign=u=>{const p=Buffer.from(JSON.stringify({u,e:Date.now()+30*864e5})).toString('base64url');return p+'.'+hmac(p)};
const verify=t=>{try{const [p,s]=String(t).split('.'),ok=hmac(p);if(!s||s.length!==ok.length||!crypto.timingSafeEqual(Buffer.from(s),Buffer.from(ok)))return null;const d=JSON.parse(Buffer.from(p,'base64url'));return d.e>Date.now()?d.u:null}catch(e){return null}};
const hash=(pw,salt)=>crypto.scryptSync(pw,salt,32).toString('hex');
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const BLOCK=['__proto__','constructor','prototype'];

const isAdm=(S,u)=>!!(u&&has(S.users,u)&&S.users[u].role==='admin');
const findU=(S,n)=>Object.keys(S.users).find(k=>k.toLowerCase()===String(n||'').trim().toLowerCase());
const setPw=(u,pw)=>{u.salt=crypto.randomBytes(8).toString('hex');u.h=hash(String(pw),u.salt)};

async function load(retry){const r=await db().from('app_data').select('data,version').eq('id','main').maybeSingle();
 if(r.error)throw new Error(r.error.message);
 if(r.data)return{d:r.data.data,v:r.data.version};
 const admin={role:'admin',j:[],created:Date.now()};setPw(admin,String(process.env.ADMIN_PASSWORD).trim());
 const d={pub:{tours:[],free:{id:'free',name:'Friendly matches',overs:6,teams:[],matches:[]}},sec:{users:{admin},keys:{}}};
 const ins=await db().from('app_data').insert({id:'main',data:d,version:1});
 if(!retry)return load(true);
 if(ins.error)throw new Error('The database refused to save ('+ins.error.message+'). Check that SUPABASE_SERVICE_KEY is the SECRET key, not the publishable key.');
 return{d,v:1}}
async function store(d,v){const r=await db().from('app_data').update({data:d,version:v+1}).eq('id','main').eq('version',v).select('version');
 if(r.error)throw new Error(r.error.message);return r.data.length===1}

const scope=(P,id)=>{if(id==='free')return P.free;const t=P.tours.find(x=>x.id===id);return t||bad('Tournament not found',404)};
const findM=(c,id)=>c.matches.find(m=>m.id===id)||bad('Match not found',404);

function act(d,user,b){const P=d.pub,S=d.sec,adm=()=>isAdm(S,user);
 const need=()=>{if(!user||!has(S.users,user))bad('Please sign in',401)};
 const needAdm=()=>{need();if(!adm())bad('Admin only',403)};
 const canEdit=c=>c.id!=='free'&&(c.owner===user||adm());
 const editable=c=>{if(c.id!=='free'){if(!canEdit(c))bad('Only the tournament creator or admin can do this',403);if(c.status==='completed')bad('This tournament is completed (read-only)',409)}};
 const canM=(c,m)=>adm()||(c.id==='free'?m.owner===user:(c.owner===user||(S.users[user].j||[]).includes(c.id)));
 switch(b.t){
 case 'state':need();return{};
 case 'login':{const name=str(b.name,30),k=findU(S,name),u=k?S.users[k]:null,h=hash(String(b.pw||''),u?u.salt:'x');
  if(!u||u.h!==h)bad('Invalid name or password',401);return{extra:{token:sign(k),name:k}}}
 case 'changePw':{need();const u=S.users[user];if(u.h!==hash(String(b.old||''),u.salt))bad('Current password is wrong',403);
  if(String(b.pw||'').length<6)bad('New password must be at least 6 characters');setPw(u,b.pw);return{write:1}}
 case 'addUser':{needAdm();const name=str(b.name,30),pw=String(b.pw||''),role=b.role==='admin'?'admin':'member';
  if(!/^[A-Za-z0-9 ._-]{2,30}$/.test(name)||BLOCK.includes(name.toLowerCase()))bad('Name: 2-30 letters, numbers, spaces, . _ -');
  if(findU(S,name))bad('That name already exists');if(pw.length<6)bad('Password must be at least 6 characters');
  const u={role,j:[],created:Date.now()};setPw(u,pw);S.users[name]=u;return{write:1}}
 case 'resetPw':{needAdm();const k=findU(S,b.name)||bad('User not found',404);if(String(b.pw||'').length<6)bad('Password must be at least 6 characters');setPw(S.users[k],b.pw);return{write:1}}
 case 'setRole':{needAdm();const k=findU(S,b.name)||bad('User not found',404),role=b.role==='admin'?'admin':'member';
  if(role==='member'&&S.users[k].role==='admin'&&Object.values(S.users).filter(u=>u.role==='admin').length<2)bad('There must be at least one admin');S.users[k].role=role;return{write:1}}
 case 'delUser':{needAdm();const k=findU(S,b.name)||bad('User not found',404);if(k===user)bad('You cannot remove yourself');delete S.users[k];return{write:1}}
 case 'createTournament':{need();const name=str(b.name,60);if(!name)bad('Enter a tournament name');
  const t={id:uid(),name,owner:user,overs:int(b.overs,1,50,6),status:'active',created:Date.now(),teams:[],matches:[]};P.tours.push(t);S.keys[t.id]=gen();return{write:1,extra:{id:t.id}}}
 case 'joinTournament':{need();const k=str(b.key,20).toUpperCase(),id=Object.keys(S.keys).find(i=>S.keys[i]===k);
  if(!k||!id)bad('No tournament found with that key',404);const u=S.users[user];u.j=u.j||[];if(!u.j.includes(id))u.j.push(id);return{write:1,extra:{id}}}
 case 'myKey':{need();const c=scope(P,b.sid);if(!canEdit(c))bad('Only the creator or admin can see the key',403);return{extra:{key:S.keys[c.id]}}}
 case 'delTournament':{need();const c=scope(P,b.sid);if(!canEdit(c))bad('Only the creator or admin can delete this',403);P.tours=P.tours.filter(t=>t!==c);delete S.keys[c.id];return{write:1}}
 case 'completeTournament':{need();const c=scope(P,b.sid);if(!canEdit(c))bad('Only the creator or admin can do this',403);if(c.status==='completed')bad('Already completed');
  if(c.matches.some(m=>m.status==='live'))bad('Finish the live match first');const p=E.points(c);c.status='completed';c.doneAt=Date.now();c.champ=p.length&&p[0].p>0?p[0].n:'';return{write:1}}
 case 'reopenTournament':{needAdm();const c=scope(P,b.sid);if(c.id==='free')bad('Invalid');c.status='active';delete c.doneAt;delete c.champ;return{write:1}}
 case 'addTeam':{need();const c=scope(P,b.sid);editable(c);const name=str(b.name,40);if(!name)bad('Enter a team name');c.teams.push({id:uid(),name,players:[]});return{write:1}}
 case 'setPlayers':{need();const c=scope(P,b.sid);editable(c);
  const t=c.teams.find(x=>x.id===b.team)||bad('Team not found',404),seen=new Set(),pl=[];
  for(const x of (Array.isArray(b.players)?b.players:[]).slice(0,40)){const n=str(x,40);if(n&&!seen.has(n.toLowerCase())&&!BLOCK.includes(n.toLowerCase())){seen.add(n.toLowerCase());pl.push(n)}}
  t.players=pl;return{write:1}}
 case 'delTeam':{need();const c=scope(P,b.sid);editable(c);
  if(c.id==='free'&&!adm()&&c.matches.some(m=>(m.a===b.team||m.b===b.team)&&m.owner!==user))bad('Other people have fixtures with this team',403);
  c.teams=c.teams.filter(t=>t.id!==b.team);c.matches=c.matches.filter(m=>m.a!==b.team&&m.b!==b.team);return{write:1}}
 case 'genFix':{need();const t=scope(P,b.sid);if(t.id==='free')bad('Invalid');editable(t);if(t.teams.length<2)bad('Add at least 2 teams first');
  let ids=t.teams.map(x=>x.id);if(ids.length%2)ids.push(null);const n=ids.length,R=[];
  for(let r=0;r<n-1;r++){for(let i=0;i<n/2;i++){const a=ids[i],c=ids[n-1-i];if(a&&c)R.push({a:r%2?c:a,b:r%2?a:c,rd:r+1})}ids=[ids[0],ids[n-1],...ids.slice(1,n-1)]}
  const all=b.double?[...R,...R.map(x=>({a:x.b,b:x.a,rd:x.rd+n-1}))]:R;
  t.matches=all.map(x=>({id:uid(),a:x.a,b:x.b,rd:x.rd,overs:t.overs,status:'upcoming',inns:[]}));return{write:1}}
 case 'addFix':{need();const c=P.free;if(!b.a||!b.b||b.a===b.b||!c.teams.some(t=>t.id===b.a)||!c.teams.some(t=>t.id===b.b))bad('Pick two different teams');
  c.matches.push({id:uid(),a:b.a,b:b.b,overs:int(b.overs,1,50,6),status:'upcoming',inns:[],owner:user,created:Date.now()});return{write:1}}
 case 'delFix':{need();const c=P.free,m=findM(c,b.mid);if(m.owner!==user&&!adm())bad('Only the creator or admin can delete this fixture',403);c.matches=c.matches.filter(x=>x!==m);return{write:1}}
 case 'startMatch':case 'ev':case 'undo':case 'nextInn':case 'finish':{need();const c=scope(P,b.sid),m=findM(c,b.mid);
  if(c.status==='completed')bad('This tournament is completed (read-only)',409);
  if(!canM(c,m))bad('You are not allowed to score this match',403);
  const T=E.teamOf(c);
  if(b.t==='startMatch'){if(m.status!=='upcoming')bad('Match already started');if(b.bat!==m.a&&b.bat!==m.b)bad('Invalid team');
   if(T(m.a).players.length<1||T(m.b).players.length<1)bad('Both teams need at least one player');
   m.status='live';m.start=Date.now();m.inns=[{bat:b.bat,ev:[]}];return{write:1}}
  if(m.status!=='live')bad('Match is not live');
  const i=m.inns.length-1,inn=m.inns[i],ss=E.mState(m,T),st=ss[i];
  if(b.t==='undo'){if(inn.ev.length)inn.ev.pop();else if(i>0)m.inns.pop();else bad('Nothing to undo');return{write:1}}
  if(b.t==='nextInn'){if(i!==0||!E.innDone(ss,0))bad('First innings is not complete');m.inns.push({bat:inn.bat===m.a?m.b:m.a,ev:[]});return{write:1}}
  if(b.t==='finish'){if(i!==1||!E.innDone(ss,1))bad('Match is not complete');m.res=E.result(m,ss,T);m.status='done';m.ts=Date.now();return{write:1}}
  if(E.innDone(ss,i))bad('Innings is complete');
  const e=b.e||{},bt=T(inn.bat),bw=T(inn.bat===m.a?m.b:m.a);let ev;
  switch(e.t){
   case 'bw':if(!bw.players.includes(e.p))bad('Invalid bowler');ev={t:'bw',p:e.p};break;
   case 'bwx':if(!st.bowler)bad('No bowler yet');ev={t:'bwx'};break;
   case 'in':{if(st.cur)bad('A batsman is already in');const bs=st.bats[e.p];if(!bt.players.includes(e.p)||(bs&&bs.st!=='ret'))bad('Invalid batsman');ev={t:'in',p:e.p};break}
   case 'ret':if(!st.cur)bad('No batsman to retire');ev={t:'ret'};break;
   case 'b':{if(!st.cur||!st.bowler||st.needB)bad('Select the batsman and bowler first');
    const x=e.x||null;if(x!==null&&!['wd','nb','by','lb'].includes(x))bad('Invalid extra');
    const w=e.w||null;if(w!==null&&!['Bowled','Caught','LBW','Run out','Stumped','Hit wicket'].includes(w))bad('Invalid dismissal');
    ev={t:'b',r:int(e.r,0,6,0),x};if(w)ev.w=w;break}
   case 'end':ev={t:'end'};break;
   default:bad('Unknown action')}
  inn.ev.push(ev);return{write:1}}
 default:bad('Unknown request')}}

function respond(d,v,user,b,out){const who=(out.extra&&out.extra.name)||user;
 if(b.t==='state'&&b.v===v)return{same:true,v};
 const P=d.pub,S=d.sec,stats={},pts={};for(const c of [P.free,...P.tours]){stats[c.id]=E.stats(c);pts[c.id]=E.points(c)}
 const me=who&&has(S.users,who)?who:null,r={v,me,role:me?S.users[me].role:null,joined:me?(S.users[me].j||[]):[],pub:P,stats,pts};
 if(me&&S.users[me].role==='admin'){r.users=Object.keys(S.users).map(n=>({n,role:S.users[n].role,j:(S.users[n].j||[]).length,created:S.users[n].created}));r.keys=S.keys}
 return Object.assign(r,out.extra||{})}

module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'POST only'});
 let b=req.body;if(typeof b==='string'){try{b=JSON.parse(b)}catch(e){b=null}}b=b&&typeof b==='object'?b:{};
 if(!SECRET||SECRET.length<16||!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_KEY||(process.env.ADMIN_PASSWORD||'').trim().length<8)return res.status(500).json({error:'Server not configured: set SUPABASE_URL, SUPABASE_SERVICE_KEY, SESSION_SECRET (16+ chars) and ADMIN_PASSWORD (8+ chars) in Vercel'});
 try{for(let i=0;i<5;i++){const {d,v}=await load(),user=verify(b.token),out=act(d,user,b);
   if(!out.write)return res.json(respond(d,v,user,b,out));
   if(await store(d,v))return res.json(respond(d,v+1,user,b,out))}
  res.status(409).json({error:'Could not save. If this keeps happening, check that SUPABASE_SERVICE_KEY is the SECRET key (not the publishable key) and that supabase.sql was run.'})}
 catch(e){res.status(e.status||500).json({error:e.msg||('Server error: '+e.message)})}};
