import http from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFile} from 'node:child_process'
const root=resolve(fileURLToPath(new URL('../dist/',import.meta.url)))
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.wasm':'application/wasm','.ico':'image/x-icon','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.wav':'audio/wav','.mp3':'audio/mpeg','.mid':'audio/midi','.woff2':'font/woff2','.txt':'text/plain','.json':'application/json'}
export function server(){
  return http.createServer(async(req,res)=>{
    try{
      const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname)
      const file=resolve(root,name==='/'?'index.html':name==='/methods'?'methods.html':'.'+name)
      if(!file.startsWith(root+sep)||name.includes('..'))throw Error()
      const data=await readFile(file)
      res.writeHead(200,{'content-type':types[extname(file)]??'application/octet-stream','cache-control':'no-cache','content-length':data.length})
      res.end(data)
    }catch{res.writeHead(404);res.end('Unavailable')}
  })
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const svr=server()
  const launch=process.argv.includes('--open')
  svr.listen(Number(process.env.PORT||(launch?0:4859)),'127.0.0.1',()=>{
    const url='http://127.0.0.1:'+svr.address().port+'/'
    console.log('Open Grand on '+url+'\nPress Control-C to stop the local server.')
    if(launch&&process.platform==='darwin')execFile('/usr/bin/open',[url],err=>{
      if(err)console.error('Open the link above in a browser.')
    })
  })
}
