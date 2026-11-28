// Shared cricket rules. Runs on the server (authoritative) and in the browser (display only).
(function(root){
const E={};
E.teamOf=c=>id=>c.teams.find(t=>t.id===id)||{name:'?',players:[]};
E.replay=function(inn,team,overs){const st={cur:null,bats:Object.create(null),bowl:Object.create(null),runs:0,wk:0,legal:0,ext:0,bowler:null,needB:false,out:0,log:[]};
 for(const e of inn.ev){
  if(e.t==='in'){st.cur=e.p;st.bats[e.p]=st.bats[e.p]||{r:0,b:0,f:0,s:0,st:'in',how:''};st.bats[e.p].st='in'}
  else if(e.t==='ret'){if(st.cur){st.bats[st.cur].st='ret';st.cur=null}}
  else if(e.t==='bw'){st.bowler=e.p;st.needB=false;st.bowl[e.p]=st.bowl[e.p]||{b:0,r:0,w:0}}
  else if(e.t==='bwx')st.needB=true
  else if(e.t==='b'){const x=e.x,w=x==='wd'||x==='nb'?1:0,tot=w+e.r,bt=st.bats[st.cur],bo=st.bowl[st.bowler];
   st.runs+=tot;const legal=x!=='wd'&&x!=='nb';if(legal)st.legal++;if(x)st.ext+=tot;
   if(!x||x==='nb'){bt.r+=e.r;if(e.r===4)bt.f++;if(e.r===6)bt.s++}
   if(x!=='wd')bt.b++;
   bo.b+=legal?1:0;bo.r+=(x==='by'||x==='lb')?0:tot;
   let lab=x?(x+(e.r?'+'+e.r:'')):String(e.r);
   if(e.w){bt.st='out';bt.how=e.w;st.wk++;st.out++;if(['Bowled','Caught','LBW','Stumped','Hit wicket'].includes(e.w))bo.w++;lab='W';st.cur=null}
   st.log.push({l:lab,w:!!e.w});
   if(legal&&st.legal%6===0)st.needB=true}
  else if(e.t==='end')st.ended=true}
 st.done=!!st.ended||st.legal>=overs*6||st.out>=team.players.length;return st};
E.mState=(m,T)=>m.inns.map(n=>E.replay(n,T(n.bat),m.overs));
E.innDone=(ss,i)=>ss[i].done||(i===1&&ss[1].runs>ss[0].runs);
E.result=(m,ss,T)=>{const a=T(m.inns[0].bat),b=T(m.inns[1].bat);
 if(ss[1].runs>ss[0].runs)return b.name+' won (chased the target)';
 if(ss[1].runs<ss[0].runs)return a.name+' won by '+(ss[0].runs-ss[1].runs)+' runs';return 'Match tied'};
E.stats=c=>{const T=E.teamOf(c),P=Object.create(null);const g=n=>P[n]=P[n]||{n,r:0,b:0,f:0,s:0,inn:0,out:0,w:0,bb:0,br:0};
 for(const m of c.matches)(m.inns||[]).forEach(n=>{const s=E.replay(n,T(n.bat),m.overs);
  for(const p in s.bats){const x=g(p),y=s.bats[p];x.r+=y.r;x.b+=y.b;x.f+=y.f;x.s+=y.s;x.inn++;if(y.st==='out')x.out++}
  for(const p in s.bowl){const x=g(p),y=s.bowl[p];x.w+=y.w;x.bb+=y.b;x.br+=y.r}});
 const A=Object.values(P);A.forEach(x=>{x.sr=x.b?x.r*100/x.b:0;x.eco=x.bb?x.br*6/x.bb:null;x.mvp=x.r+25*x.w});return A};
E.points=c=>{const T=E.teamOf(c),pts={};c.teams.forEach(t=>pts[t.id]={n:t.name,p:0,w:0,l:0});
 c.matches.filter(m=>m.status==='done').forEach(m=>{const ss=E.mState(m,T),a=m.inns[0].bat,b=m.inns[1].bat;if(!pts[a]||!pts[b])return;
  if(ss[1].runs>ss[0].runs){pts[b].p+=2;pts[b].w++;pts[a].l++}else if(ss[1].runs<ss[0].runs){pts[a].p+=2;pts[a].w++;pts[b].l++}else{pts[a].p++;pts[b].p++}});
 return Object.values(pts).sort((a,b)=>b.p-a.p)};
if(typeof module==='object'&&module.exports)module.exports=E;else root.Engine=E;
})(typeof self!=='undefined'?self:this);
