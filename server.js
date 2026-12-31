const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const source=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const match=/var Q=(\[.*?\]),cats=/.exec(source);
if(!match)throw Error('Questions not found');
const questions=JSON.parse(match[1]), audio=new Map(), durations=new Map();
questions.forEach((q,i)=>{if(q.audio){audio.set(i,Buffer.from(q.audio.split(',')[1],'base64'));durations.set(i,q.duration);q.audio='/audio/'+i+'.mp3';}});
const html=Buffer.from(source.slice(0,match.index+6)+JSON.stringify(questions)+source.slice(match.index+6+match[1].length)),gzip=require('zlib').gzipSync(html);
const rooms=new Map(), Q=questions;
/* Shared game rules: same engine on phone/TV server and in standalone mode. */
function freshGame(){return {mode:'team',names:[],scores:[],used:[],awards:{},started:false,complete:false};}
function fresh(){return {phase:'menu',category:-1,screen:-1,answer:false,games:Array.from({length:8},freshGame),media:{seq:0,playing:false,pos:0,at:0}};}
function game(s){return s.games[s.category];}
function onePoint(c){return c>=5;}
function questionNumber(i){var q=Q[i],n=0;for(var j=0;j<=i;j++)if(Q[j].cat===q.cat)n++;return n;}
function pointsFor(i){return onePoint(Q[i].cat)?1:Q[i].points;}
function labelFor(i){return onePoint(Q[i].cat)?questionNumber(i):Q[i].points;}
function durationFor(s){var q=Q[s.screen];return q&&q.audio?q.duration:0;}
function elapsedAt(s,now){var m=s.media;return Math.min(durationFor(s),Math.max(0,m.pos+(m.playing?(now-m.at)/1000:0)));}
function resetMedia(s){s.media={seq:s.media.seq+1,playing:false,pos:0,at:0};}
function closeQuestion(s){s.screen=-1;s.answer=false;resetMedia(s);}
function stopMedia(s,now){s.media={seq:s.media.seq+1,playing:false,pos:elapsedAt(s,now),at:now};}
function removeAward(g,i){var old=g.awards[i];if(!old)return false;if(old.player>=0)g.scores[old.player]-=old.value;delete g.awards[i];return true;}
function transition(s,a,n,data,now){
 var g=game(s),q=Q[s.screen],i=s.screen;
 if(a==='reset'){Object.assign(s,fresh());return true;}
 if(a==='select'&&s.phase==='menu'&&Number.isInteger(n)&&n>=0&&n<s.games.length){s.category=n;g=game(s);s.phase=g.complete?'result':g.started?'board':'rules';return true;}
 if(a==='menu'&&['rules','setup','board','result'].indexOf(s.phase)>=0){s.phase='menu';s.category=-1;closeQuestion(s);return true;}
 if(a==='rulesNext'&&s.phase==='rules'){s.phase='setup';return true;}
 if(a==='rulesBack'&&s.phase==='setup'){s.phase='rules';return true;}
 if(a==='start'&&s.phase==='setup'&&data&&['team','solo'].indexOf(data.mode)>=0&&Array.isArray(data.names)&&data.names.length>=1&&data.names.length<=16&&data.names.every(function(v){return typeof v==='string'&&v.trim().length>0&&v.trim().length<=32;})){
  g.mode=data.mode;g.names=data.names.map(function(v){return v.trim();});g.scores=g.names.map(function(){return 0;});g.started=true;g.complete=false;s.phase='board';return true;
 }
 if(a==='restartContest'&&g&&['result','board'].indexOf(s.phase)>=0){s.games[s.category]=freshGame();closeQuestion(s);s.phase='rules';return true;}
 if(a==='open'&&s.phase==='board'&&Number.isInteger(n)&&Q[n]&&Q[n].cat===s.category&&g.used.indexOf(n)<0){s.screen=n;s.answer=false;resetMedia(s);s.phase='question';return true;}
 if(a==='answer'&&s.phase==='question'&&!s.answer){s.answer=true;stopMedia(s,now);return true;}
 if(a==='award'&&s.phase==='question'&&s.answer&&!g.awards[i]&&Number.isInteger(n)&&n>=-1&&n<g.names.length){var v=n<0?0:pointsFor(i);g.awards[i]={player:n,value:v};if(n>=0)g.scores[n]+=v;return true;}
 if(a==='undo'&&g&&['question','board','result'].indexOf(s.phase)>=0){
  if(s.phase==='question')return removeAward(g,i);
  if(!g.used.length)return false;
  i=g.used.pop();removeAward(g,i);g.complete=false;s.phase='question';s.screen=i;s.answer=true;resetMedia(s);return true;
 }
 if(a==='back'&&s.phase==='question'){
  if(!g.awards[i])g.awards[i]={player:-1,value:0};g.used.push(i);closeQuestion(s);
  if(g.used.length===Q.filter(function(v){return v.cat===s.category;}).length){g.complete=true;s.phase='result';}else s.phase='board';return true;
 }
 if(a==='finish'&&s.phase==='board'){g.complete=true;s.phase='result';closeQuestion(s);return true;}
 if(a==='resume'&&s.phase==='result'&&g.used.length<Q.filter(function(v){return v.cat===s.category;}).length){g.complete=false;s.phase='board';return true;}
 if(['play','pause','restart'].indexOf(a)>=0&&s.phase==='question'&&q&&q.audio){
  var p=elapsedAt(s,now),d=durationFor(s);s.media={seq:s.media.seq+1,playing:a!=='pause',pos:a==='restart'||(a==='play'&&p>=d-0.05)?0:p,at:now};return true;
 }
 return false;
}

function serveAudio(req,res,buf){
 const h={'Content-Type':'audio/mpeg','Accept-Ranges':'bytes','Cache-Control':'no-cache'};
 let start=0,end=buf.length-1,code=200;
 if(req.headers.range){const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
  if(!m||(!m[1]&&!m[2])){res.writeHead(416,{'Content-Range':'bytes */'+buf.length});return res.end();}
  if(m[1]){start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}else{start=Math.max(0,buf.length-Number(m[2]));}
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=buf.length){res.writeHead(416,{'Content-Range':'bytes */'+buf.length});return res.end();}
  code=206;h['Content-Range']='bytes '+start+'-'+end+'/'+buf.length;
 }
 h['Content-Length']=end-start+1;res.writeHead(code,h);res.end(req.method==='HEAD'?undefined:buf.subarray(start,end+1));
}
http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');const send=(s,d)=>{res.writeHead(s,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(d));};
 if(u.pathname==='/'||u.pathname==='/index.html'){const compressed=/(^|,|\s)gzip(,|;|\s|$)/i.test(req.headers['accept-encoding']||'');const body=compressed?gzip:html;const h={'Content-Type':'text/html; charset=utf-8','Content-Length':body.length,'Cache-Control':'no-cache','Vary':'Accept-Encoding'};if(compressed)h['Content-Encoding']='gzip';res.writeHead(200,h);return res.end(req.method==='HEAD'?undefined:body);}
 const track=/^\/audio\/(\d+)\.mp3$/.exec(u.pathname);if(track&&(req.method==='GET'||req.method==='HEAD')){const buf=audio.get(Number(track[1]));return buf?serveAudio(req,res,buf):send(404,{error:'Track not found'});}
 if(u.pathname==='/api/create'&&req.method==='POST'){let code;do{code=String(crypto.randomInt(100000,1000000))}while(rooms.has(code));rooms.set(code,fresh());return send(200,{code});}
 const r=rooms.get(u.searchParams.get('code'));if(!r)return send(404,{error:'Room not found'});
 if(u.pathname==='/api/state'&&req.method==='GET')return send(200,r);
 if(u.pathname==='/api/set'&&req.method==='POST'){const a=u.searchParams.get('action'),n=Number(u.searchParams.get('n')),now=Date.now();let data=null;
 try{const p=u.searchParams.get('data');if(p){if(p.length>2048)return send(400,{error:'Data too large'});data=JSON.parse(p);}}catch(e){return send(400,{error:'Invalid data'});}
 if(!transition(r,a,n,data,now))return send(400,{error:'Invalid action'});
 return send(200,r);}
 return send(404,{error:'Not found'});
}).listen(process.env.PORT||3000,'0.0.0.0');
