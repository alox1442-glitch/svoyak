const http=require('http'),fs=require('fs'),crypto=require('crypto');
const rooms=new Map();const html=fs.readFileSync(__dirname+'/index.html');
http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
if(u.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html);}
if(u.pathname==='/api/create'&&req.method==='POST'){let code;do{code=String(crypto.randomInt(100000,1000000));}while(rooms.has(code));rooms.set(code,{screen:0,answer:false});return send(200,{code});}
const r=rooms.get(u.searchParams.get('code'));if(!r)return send(404,{error:'Room not found'});
if(u.pathname==='/api/state'&&req.method==='GET')return send(200,r);
if(u.pathname==='/api/set'&&req.method==='POST'){const n=Number(u.searchParams.get('screen'));if(!Number.isInteger(n)||n<0||n>4)return send(400,{error:'Invalid screen'});r.screen=n;r.answer=u.searchParams.get('answer')==='1';return send(200,r);}send(404,{error:'Not found'});
}).listen(process.env.PORT||3000,'0.0.0.0');
