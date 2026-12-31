const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const questions=require('./questions.json'),rooms=new Map();
const resetMedia=()=>({seq:0,playing:false,pos:0,at:0});
function elapsed(m,now){return Math.min(10,Math.max(0,m.pos+(m.playing?(now-m.at)/1000:0)))}
function state(){return {screen:-1,answer:false,used:[],media:resetMedia()}}
function asset(req,res,f,type){const p=path.join(__dirname,f);if(!fs.existsSync(p)){res.writeHead(404);res.end();return;}const size=fs.statSync(p).size;let start=0,end=size-1,status=200;const headers={'Content-Type':type,'Cache-Control':'no-cache','Accept-Ranges':'bytes'};if(req.headers.range){const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);if(!m){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end();}start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),end):end;if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end();}status=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+size;}headers['Content-Length']=end-start+1;res.writeHead(status,headers);if(req.method==='HEAD')return res.end();fs.createReadStream(p,{start,end}).pipe(res);}
http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');const send=(s,d)=>{res.writeHead(s,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(d));};
 if(u.pathname==='/'||u.pathname==='/index.html')return asset(req,res,'index.html','text/html; charset=utf-8');
 if(u.pathname==='/game.js')return asset(req,res,'game.js','application/javascript; charset=utf-8');
 if(u.pathname==='/questions.json')return asset(req,res,'questions.json','application/json; charset=utf-8');
 if(/^\/media\/(?:sssr(?:0[1-9]|10)\.webp|track0[1-9]\.mp3)$/.test(u.pathname))return asset(req,res,u.pathname.slice(1),u.pathname.endsWith('.mp3')?'audio/mpeg':'image/webp');
 if(u.pathname==='/api/create'&&req.method==='POST'){let code;do{code=String(crypto.randomInt(100000,1000000))}while(rooms.has(code));rooms.set(code,state());return send(200,{code});}
 const r=rooms.get(u.searchParams.get('code'));if(!r)return send(404,{error:'Room not found'});
 if(u.pathname==='/api/state'&&req.method==='GET')return send(200,r);
 if(u.pathname==='/api/set'&&req.method==='POST'){const a=u.searchParams.get('action'),n=Number(u.searchParams.get('n')),now=Date.now();
 if(a==='open'&&Number.isInteger(n)&&n>=0&&n<questions.length&&r.screen===-1&&!r.used.includes(n)){r.screen=n;r.answer=false;r.media=resetMedia();}
 else if(a==='answer'&&r.screen>=0){r.answer=true;r.media={seq:r.media.seq+1,playing:false,pos:elapsed(r.media,now),at:now};}
 else if(a==='back'&&r.screen>=0){r.used.push(r.screen);r.screen=-1;r.answer=false;r.media=resetMedia();}
 else if(a==='reset'){Object.assign(r,state());}
 else if(['play','pause','restart'].includes(a)&&r.screen>=0&&questions[r.screen].audio){const p=elapsed(r.media,now);r.media={seq:r.media.seq+1,playing:a!=='pause',pos:a==='restart'||(a==='play'&&p>=10)?0:p,at:now};}
 else return send(400,{error:'Invalid action'});
 return send(200,r);}
 return send(404,{error:'Not found'});
}).listen(process.env.PORT||3000,'0.0.0.0');
