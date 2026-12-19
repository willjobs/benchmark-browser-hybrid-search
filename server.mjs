import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
const publicFiles=new Set(['index.html','client.js','worker.js','fixtures.js','baseline.py']);
export async function serve(){
  const server=http.createServer(async(req,res)=>{
    let file=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
    if(!publicFiles.has(file)&&!(file.startsWith('runtime/')&&!file.includes('..'))){res.writeHead(404);return res.end();}
    try{
      const bytes=await fs.readFile(file);
      res.setHeader('Content-Type',({'.js':'application/javascript','.mjs':'application/javascript','.html':'text/html','.wasm':'application/wasm','.json':'application/json'})[path.extname(file)]||'application/octet-stream');
      res.setHeader('Cache-Control','public, max-age=3600');
      res.end(bytes);
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(4173,'127.0.0.1',resolve));
  return server;
}
