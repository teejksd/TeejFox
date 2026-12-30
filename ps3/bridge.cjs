const http=require('node:http'), net=require('node:net'), os=require('node:os')
const fs=require('node:fs'), {spawn}=require('node:child_process'), {randomBytes}=require('node:crypto')
process.chdir(__dirname)
const test=process.argv.includes('--test')
const ips=Object.values(os.networkInterfaces()).flat().filter(i=>i.family==='IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))
const ip=test?'127.0.0.1':ips[Number(process.argv[2]||1)-1]?.address
if(!ip)throw Error('Connect to a private home network first')
const keyFile=test?'test.key':'bridge.key'
if(!fs.existsSync(keyFile))fs.writeFileSync(keyFile,randomBytes(16).toString('hex'),{mode:0o600})
const key=fs.readFileSync(keyFile,'utf8').trim()
if(!test)fs.writeFileSync('BRIDGE.TXT',ip+' '+key+'\n')
const origin='http://127.0.0.1:18444'
let client,encoder,session=0,readyUntil=0
const filter='fps=24,scale=512:288:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=512:288:(ow-iw)/2:(oh-ih)/2,setsar=1'
net.createServer(s=>{
 s.setTimeout(6000,()=>s.destroy())
 let hello=''
 function auth(b){
  hello+=b.toString('ascii')
  if(hello.length<32)return
  s.off('data',auth)
  if(client||hello!==key||Date.now()>readyUntil)return s.destroy()
  s.setTimeout(0)
  client=s
  session++
  console.log('Receiver connected')
  const p=encoder=spawn(fs.existsSync('ffmpeg.exe')?__dirname+'/ffmpeg.exe':'ffmpeg',[
   '-hide_banner','-loglevel','error','-probesize','64k','-analyzeduration','300000','-f','webm','-i','pipe:0',
   '-map','0:v:0','-map','0:a:0','-vf',filter,'-af','aresample=48000:async=1000:first_pts=0',
   '-c:v','mpeg1video','-pix_fmt','yuv420p','-b:v','1200k','-g','12','-bf','0',
   '-c:a','mp2','-ar','48000','-ac','2','-b:a','160k','-muxdelay','0.4','-flush_packets','1','-f','mpeg','pipe:1'
  ],{stdio:['pipe','pipe','inherit'],windowsHide:true})
  p.stdout.pipe(s)
  p.on('error',e=>{console.error(e.message);s.destroy()})
  p.stdin.on('error',()=>s.destroy())
  s.on('close',()=>{p.kill();client=encoder=null;console.log('Disconnected')})
 }
 s.on('data',auth)
 s.on('error',()=>s.destroy())
}).listen(18443,ip)
http.createServer((req,res)=>{
 const done=(body='',code=200)=>{res.writeHead(code,{'Cache-Control':'no-store'});res.end(body)}
 if(req.headers.host!=='127.0.0.1:18444'||(req.headers.origin&&req.headers.origin!==origin))return done('',403)
 if(req.url==='/'&&req.method==='GET'){res.setHeader('Content-Type','text/html');return done(fs.readFileSync('bridge.html'))}
 if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-teejfox']!=='1')return done('',403)
 if(req.url==='/ready'){readyUntil=Date.now()+5000;return done(String(client?session:0))}
 if(req.url==='/stop'){readyUntil=0;client?.destroy();return done()}
 if(!encoder||req.url!=='/feed/'+session)return done('',409)
 const p=encoder
 req.pipe(p.stdin,{end:false})
 req.on('end',()=>done())
}).listen(18444,'127.0.0.1',()=>console.log('TeejFox',ip,origin))
setInterval(()=>{if(Date.now()>readyUntil)client?.destroy()},1000)
