const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const rooms=new Map(), html=fs.readFileSync(path.join(__dirname,'index.html')), gzip=require('zlib').gzipSync(html);
const QUESTION_COUNT=79;const audioQuestions=new Set([30,31,32,33,34,35,36,37,38]);
const resetMedia=()=>({seq:0,playing:false,pos:0,at:0});
function elapsed(m,now){return Math.min(10,Math.max(0,m.pos+(m.playing?(now-m.at)/1000:0)))}
function state(){return {screen:-1,answer:false,used:[],media:resetMedia()}}
http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');const send=(s,d)=>{res.writeHead(s,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(d));};
 if(u.pathname==='/'||u.pathname==='/index.html'){const compressed=/(^|,|\s)gzip(,|;|\s|$)/i.test(req.headers['accept-encoding']||'');const body=compressed?gzip:html;const h={'Content-Type':'text/html; charset=utf-8','Content-Length':body.length,'Cache-Control':'no-cache','Vary':'Accept-Encoding'};if(compressed)h['Content-Encoding']='gzip';res.writeHead(200,h);return res.end(req.method==='HEAD'?undefined:body);}
 if(u.pathname==='/api/create'&&req.method==='POST'){let code;do{code=String(crypto.randomInt(100000,1000000))}while(rooms.has(code));rooms.set(code,state());return send(200,{code});}
 const r=rooms.get(u.searchParams.get('code'));if(!r)return send(404,{error:'Room not found'});
 if(u.pathname==='/api/state'&&req.method==='GET')return send(200,r);
 if(u.pathname==='/api/set'&&req.method==='POST'){const a=u.searchParams.get('action'),n=Number(u.searchParams.get('n')),now=Date.now();
 if(a==='open'&&Number.isInteger(n)&&n>=0&&n<QUESTION_COUNT&&r.screen===-1&&!r.used.includes(n)){r.screen=n;r.answer=false;r.media=resetMedia();}
 else if(a==='answer'&&r.screen>=0){r.answer=true;r.media={seq:r.media.seq+1,playing:false,pos:elapsed(r.media,now),at:now};}
 else if(a==='back'&&r.screen>=0){r.used.push(r.screen);r.screen=-1;r.answer=false;r.media=resetMedia();}
 else if(a==='reset'){Object.assign(r,state());}
 else if(['play','pause','restart'].includes(a)&&r.screen>=0&&audioQuestions.has(r.screen)){const p=elapsed(r.media,now);r.media={seq:r.media.seq+1,playing:a!=='pause',pos:a==='restart'||(a==='play'&&p>=10)?0:p,at:now};}
 else return send(400,{error:'Invalid action'});
 return send(200,r);}
 return send(404,{error:'Not found'});
}).listen(process.env.PORT||3000,'0.0.0.0');
