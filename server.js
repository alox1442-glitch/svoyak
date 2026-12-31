const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const source=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const match=/var Q=(\[.*?\]),cats=/.exec(source);
if(!match)throw Error('Questions not found');
const questions=JSON.parse(match[1]), audio=new Map(), durations=new Map();
questions.forEach((q,i)=>{if(q.audio){audio.set(i,Buffer.from(q.audio.split(',')[1],'base64'));durations.set(i,q.duration);q.audio='/audio/'+i+'.mp3';}});
const html=Buffer.from(source.slice(0,match.index+6)+JSON.stringify(questions)+source.slice(match.index+6+match[1].length)),gzip=require('zlib').gzipSync(html);
const rooms=new Map(),QUESTION_COUNT=questions.length;
const resetMedia=()=>({seq:0,playing:false,pos:0,at:0});
function elapsed(r,now){const m=r.media;return Math.min(durations.get(r.screen)||0,Math.max(0,m.pos+(m.playing?(now-m.at)/1000:0)))}
function state(){return {screen:-1,answer:false,used:[],media:resetMedia()}}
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
 if(u.pathname==='/api/create'&&req.method==='POST'){let code;do{code=String(crypto.randomInt(100000,1000000))}while(rooms.has(code));rooms.set(code,state());return send(200,{code});}
 const r=rooms.get(u.searchParams.get('code'));if(!r)return send(404,{error:'Room not found'});
 if(u.pathname==='/api/state'&&req.method==='GET')return send(200,r);
 if(u.pathname==='/api/set'&&req.method==='POST'){const a=u.searchParams.get('action'),n=Number(u.searchParams.get('n')),now=Date.now();
 if(a==='open'&&Number.isInteger(n)&&n>=0&&n<QUESTION_COUNT&&r.screen===-1&&!r.used.includes(n)){r.screen=n;r.answer=false;r.media=resetMedia();}
 else if(a==='answer'&&r.screen>=0){r.answer=true;r.media={seq:r.media.seq+1,playing:false,pos:elapsed(r,now),at:now};}
 else if(a==='back'&&r.screen>=0){r.used.push(r.screen);r.screen=-1;r.answer=false;r.media=resetMedia();}
 else if(a==='reset'){Object.assign(r,state());}
 else if(['play','pause','restart'].includes(a)&&r.screen>=0&&audio.has(r.screen)){const p=elapsed(r,now),d=durations.get(r.screen);r.media={seq:r.media.seq+1,playing:a!=='pause',pos:a==='restart'||(a==='play'&&p>=d-0.05)?0:p,at:now};}
 else return send(400,{error:'Invalid action'});
 return send(200,r);}
 return send(404,{error:'Not found'});
}).listen(process.env.PORT||3000,'0.0.0.0');
