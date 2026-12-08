const {app,BrowserWindow,ipcMain,dialog,safeStorage,shell}=require("electron");
const path=require("path"),fs=require("fs"),os=require("os");
const {spawn}=require("child_process");
const crypto=require("crypto");
const {readGeminiWords}=require("./word-timing");
let win,mcpClient,mcpTransport,mcpTools=new Set();
const dir=()=>app.getPath("userData"), settingsPath=()=>path.join(dir(),"settings.secure.json"), projectDir=()=>path.join(dir(),"projects"), assetDir=()=>path.join(dir(),"assets");
function emit(channel,payload){if(win&&!win.isDestroyed())win.webContents.send(channel,payload)}
function ensureDirs(){[dir(),projectDir(),assetDir()].forEach(p=>fs.mkdirSync(p,{recursive:true}))}
function readSettings(){ensureDirs();try{const raw=JSON.parse(fs.readFileSync(settingsPath(),"utf8")),out={};for(const[k,v]of Object.entries(raw)){try{out[k]=safeStorage.isEncryptionAvailable()?safeStorage.decryptString(Buffer.from(v,"base64")):""}catch{out[k]=""}}return out}catch{return{}}}
function writeSettings(v){if(!safeStorage.isEncryptionAvailable())throw new Error("macOS secure storage is unavailable. Check that you are logged in to your Mac account.");const out={};for(const[k,x]of Object.entries(v||{}))if(typeof x==="string"&&x.trim())out[k]=safeStorage.encryptString(x.trim()).toString("base64");const old=readSettings();for(const[k,x]of Object.entries(old))if(!Object.prototype.hasOwnProperty.call(v,k))out[k]=safeStorage.encryptString(x).toString("base64");fs.writeFileSync(settingsPath(),JSON.stringify(out,null,2),{mode:0o600});return{saved:true}}
function createWindow(){win=new BrowserWindow({width:1480,height:960,minWidth:1120,minHeight:760,backgroundColor:"#08090d",title:"Genius Bug Lyrics Studio",webPreferences:{preload:path.join(__dirname,"preload.js"),contextIsolation:true,nodeIntegration:false,sandbox:true}});win.loadFile(path.join(__dirname,"index.html"));win.on("closed",()=>win=null)}
app.whenReady().then(()=>{ensureDirs();createWindow();app.on("activate",()=>{if(BrowserWindow.getAllWindows().length===0)createWindow()})});
app.on("window-all-closed",()=>{if(process.platform!=="darwin")app.quit()});app.on("before-quit",async()=>{try{if(mcpTransport)await mcpTransport.close()}catch{}});
ipcMain.handle("app:info",()=>({version:app.getVersion(),arch:process.arch,platform:process.platform,packaged:app.isPackaged}));
ipcMain.handle("settings:get",()=>{const s=readSettings();return{geminiConfigured:!!s.geminiKey,pexelsConfigured:!!s.pexelsKey,pixabayConfigured:!!s.pixabayKey,geminiModel:s.geminiModel||"gemini-3.5-transcribe"}});ipcMain.handle("settings:save",(_e,v)=>writeSettings(v));
const RELEASES_API="https://api.github.com/repos/spytech26gamer-maker/geniusbug-animated-dhh-lyrics-studio/releases/latest";
let availableUpdate=null, stagedUpdate=null, updateBusy=false;
function versionParts(v){return String(v||"").replace(/^v/,'').split(/[.+-]/).slice(0,3).map(x=>parseInt(x,10)||0)}
function isNewerVersion(remote,local){const a=versionParts(remote),b=versionParts(local);for(let i=0;i<3;i++){if((a[i]||0)>(b[i]||0))return true;if((a[i]||0)<(b[i]||0))return false;}return false}
async function githubJson(url){const r=await fetch(url,{headers:{Accept:"application/vnd.github+json","User-Agent":"GeniusBug-Lyrics-Studio-Updater"}});if(!r.ok)throw new Error(`GitHub returned ${r.status}. ${r.status===404?"No published release exists yet.":"Check your internet connection and try again."}`);return r.json()}
ipcMain.handle("app:check-updates",async()=>{
 if(!app.isPackaged)return{ok:false,state:"dev",message:"You're running the development copy with npm start. The in-app updater works after the one-time installation of the packaged Mac app."};
 if(updateBusy)return{ok:false,message:"An update operation is already running."};
 try{
  emit("updater-status",{state:"checking"});
  const release=await githubJson(RELEASES_API);
  const remoteVersion=String(release.tag_name||"").replace(/^v/,"");
  if(!remoteVersion)throw new Error("The latest GitHub release has no version tag.");
  if(!isNewerVersion(remoteVersion,app.getVersion())){
   availableUpdate=null;stagedUpdate=null;
   emit("updater-status",{state:"current",version:app.getVersion()});
   return{ok:true,upToDate:true,version:app.getVersion()};
  }
  const manifestAsset=(release.assets||[]).find(a=>a.name==="latest.json");
  const bundleAsset=(release.assets||[]).find(a=>a.name==="geniusbug-app-update.zip");
  if(!manifestAsset||!bundleAsset)throw new Error("The release is missing update assets. Publish a release using the Studio release workflow.");
  // Fetch the raw release manifest using the browser download URL.
  const manifestResponse=await fetch(manifestAsset.browser_download_url);
  if(!manifestResponse.ok)throw new Error("Could not download the update manifest.");
  const metadata=await manifestResponse.json();
  if(String(metadata.version)!==remoteVersion||metadata.asset!==bundleAsset.name||!/^[a-f0-9]{64}$/i.test(metadata.sha256||""))throw new Error("The GitHub update manifest is invalid or inconsistent with the release.");
  availableUpdate={version:remoteVersion,assetUrl:bundleAsset.browser_download_url,sha256:metadata.sha256.toLowerCase(),releaseUrl:release.html_url,notes:metadata.notes||release.body||""};
  emit("updater-status",{state:"available",version:remoteVersion,notes:availableUpdate.notes,releaseUrl:availableUpdate.releaseUrl});
  return{ok:true,available:true,version:remoteVersion,releaseUrl:availableUpdate.releaseUrl};
 }catch(e){emit("updater-status",{state:"error",message:e.message});return{ok:false,message:e.message}}
});
ipcMain.handle("app:download-update",async()=>{
 if(!app.isPackaged)return{ok:false,message:"Install the packaged app once to enable in-app updates."};
 if(!availableUpdate)return{ok:false,message:"Check for updates first."};
 if(updateBusy)return{ok:false,message:"An update operation is already running."};
 updateBusy=true;
 try{
  emit("updater-status",{state:"downloading",percent:0});
  const res=await fetch(availableUpdate.assetUrl);
  if(!res.ok)throw new Error(`Update download failed (${res.status}).`);
  const total=Number(res.headers.get("content-length"))||0;
  const reader=res.body.getReader(),chunks=[];let loaded=0;
  while(true){const {done,value}=await reader.read();if(done)break;chunks.push(Buffer.from(value));loaded+=value.byteLength;emit("updater-status",{state:"downloading",percent:total?Math.min(99,Math.round(loaded/total*100)):0});}
  const zip=Buffer.concat(chunks);
  if(zip.length>300*1024*1024)throw new Error("Update bundle is unexpectedly large; refusing to install it.");
  const digest=crypto.createHash("sha256").update(zip).digest("hex");
  if(digest!==availableUpdate.sha256)throw new Error("Update checksum verification failed. The downloaded file was not staged.");
  const root=path.join(app.getPath("userData"),"updates",availableUpdate.version);
  fs.rmSync(root,{recursive:true,force:true});fs.mkdirSync(root,{recursive:true});
  const zipPath=path.join(root,"update.zip");fs.writeFileSync(zipPath,zip,{mode:0o600});
  const extract=spawn("/usr/bin/ditto",["-x","-k",zipPath,root]);
  const exitCode=await new Promise((resolve,reject)=>{let err="";extract.stderr.on("data",d=>err+=d.toString());extract.on("error",reject);extract.on("close",c=>c===0?resolve(0):reject(new Error("Could not unpack update: "+err.slice(-500))))});
  const staged=path.join(root,"app.asar");
  if(!fs.existsSync(staged)||!fs.statSync(staged).isFile())throw new Error("Update archive did not contain app.asar.");
  stagedUpdate={version:availableUpdate.version,stagedAsar:staged,releaseUrl:availableUpdate.releaseUrl};
  emit("updater-status",{state:"downloaded",version:stagedUpdate.version});
  return{ok:true,version:stagedUpdate.version};
 }catch(e){emit("updater-status",{state:"error",message:e.message});return{ok:false,message:e.message}}
 finally{updateBusy=false;}
});
ipcMain.handle("app:install-update",async()=>{
 if(!app.isPackaged)return{ok:false,message:"Install the packaged app once first."};
 if(!stagedUpdate)return{ok:false,message:"Download an update first."};
 const resources=process.resourcesPath;
 const target=path.join(resources,"app.asar");
 const appPath=path.resolve(resources,"..","..");
 if(!fs.existsSync(target)||!fs.existsSync(stagedUpdate.stagedAsar))return{ok:false,message:"The app bundle or downloaded update file is missing."};
 try{fs.accessSync(resources,fs.constants.W_OK);}catch{return{ok:false,message:"macOS won't let this app update itself in its current location. Move Genius Bug Lyrics Studio once to ~/Applications, reopen it there, then update from Settings."};}
 const helperDir=path.join(app.getPath("userData"),"updates");
 const helper=path.join(helperDir,"install-update.sh");
 const script=`#!/bin/bash\nset -euo pipefail\nPID="$1"; TARGET="$2"; STAGED="$3"; APP="$4"; LOG="$5"\n{\n  for i in $(seq 1 90); do kill -0 "$PID" 2>/dev/null || break; sleep 1; done\n  if kill -0 "$PID" 2>/dev/null; then echo "App did not quit; update cancelled"; exit 1; fi\n  TMP="\${TARGET}.new.$$"; BACKUP="\${TARGET}.previous"\n  cp "$STAGED" "$TMP"; chmod 644 "$TMP"\n  cp "$TARGET" "$BACKUP"\n  if mv -f "$TMP" "$TARGET"; then rm -f "$BACKUP"; /usr/bin/open -a "$APP"; else mv -f "$BACKUP" "$TARGET"; exit 1; fi\n} >> "$LOG" 2>&1\n`;
 fs.writeFileSync(helper,script,{mode:0o700});
 const logPath=path.join(helperDir,"install-update.log");
 const child=spawn("/bin/bash",[helper,String(process.pid),target,stagedUpdate.stagedAsar,appPath,logPath],{detached:true,stdio:"ignore"});
 child.unref();
 emit("updater-status",{state:"installing",version:stagedUpdate.version});
 app.quit();
 return{ok:true};
});
function copyAsset(src){if(!src||!fs.existsSync(src)||!fs.statSync(src).isFile())throw new Error("File not found: "+src);const ext=path.extname(src).toLowerCase(),allowed=[".wav",".mp3",".m4a",".aiff",".flac",".ogg",".lrc",".txt",".mp4",".mov",".m4v",".webm",".mkv",".png",".jpg",".jpeg",".webp"];if(!allowed.includes(ext))throw new Error("Unsupported file type: "+ext);ensureDirs();const out=path.join(assetDir(),Date.now()+"-"+Math.random().toString(36).slice(2,7)+"-"+path.basename(src).replace(/[^\w.-]/g,"_"));fs.copyFileSync(src,out);const st=fs.statSync(out);return{id:path.basename(out),name:path.basename(src),path:out,size:st.size,type:[".wav",".mp3",".m4a",".aiff",".flac",".ogg"].includes(ext)?"audio":[".mp4",".mov",".m4v",".webm",".mkv"].includes(ext)?"video":[".lrc",".txt"].includes(ext)?"text":"image"}}
ipcMain.handle("files:pick",async(_e,kind)=>{const ext=kind==="audio"?["wav","mp3","m4a","aiff","flac","ogg"]:kind==="lyrics"?["txt","lrc"]:["mp4","mov","m4v","webm","mkv","png","jpg","jpeg","webp"];const name=kind==="audio"?"Audio":kind==="lyrics"?"Lyrics / LRC":"Video and images";const r=await dialog.showOpenDialog({properties:["openFile","multiSelections"],filters:[{name,extensions:ext}]});return r.canceled?[]:r.filePaths.map(copyAsset)});
ipcMain.handle("files:import-drop",(_e,paths)=>(paths||[]).map(copyAsset));
ipcMain.handle("files:read-text",(_e,p)=>fs.readFileSync(p,"utf8"));
ipcMain.handle("projects:list",()=>{ensureDirs();return fs.readdirSync(projectDir()).filter(x=>x.endsWith(".json")).map(f=>{try{const p=JSON.parse(fs.readFileSync(path.join(projectDir(),f),"utf8"));return{id:p.id,name:p.title||f,updated:p.updated}}catch{return null}}).filter(Boolean).sort((a,b)=>(b.updated||"").localeCompare(a.updated||""))});
ipcMain.handle("projects:save",(_e,p)=>{ensureDirs();const id=String(p.id||"gb-"+Date.now()).replace(/[^\w-]/g,"");const clean={...p,id,version:2,updated:new Date().toISOString()};const out=path.join(projectDir(),id+".json");fs.writeFileSync(out,JSON.stringify(clean,null,2));return{ok:true,id,path:out}});
ipcMain.handle("projects:load",(_e,id)=>{const p=path.join(projectDir(),String(id).replace(/[^\w-]/g,"")+".json");if(!fs.existsSync(p))throw new Error("Project not found.");return JSON.parse(fs.readFileSync(p,"utf8"))});

async function uploadGeminiFile(p,key){
 const bytes=fs.readFileSync(p),mime=({".wav":"audio/wav",".mp3":"audio/mpeg",".m4a":"audio/mp4",".flac":"audio/flac",".ogg":"audio/ogg"})[path.extname(p).toLowerCase()]||"audio/mpeg";
 const init=await fetch(`https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(key)}`,{
   method:"POST",
   headers:{"X-Goog-Upload-Protocol":"resumable","X-Goog-Upload-Command":"start","X-Goog-Upload-Header-Content-Length":String(bytes.length),"X-Goog-Upload-Header-Content-Type":mime,"Content-Type":"application/json"},
   body:JSON.stringify({file:{display_name:path.basename(p)}})
 });
 if(!init.ok)throw new Error("Gemini upload setup failed: "+(await init.text()).slice(0,500));
 const uploadUrl=init.headers.get("x-goog-upload-url");
 if(!uploadUrl)throw new Error("Gemini did not return an upload URL.");
 const response=await fetch(uploadUrl,{method:"POST",headers:{"X-Goog-Upload-Offset":"0","X-Goog-Upload-Command":"upload, finalize","Content-Length":String(bytes.length)},body:bytes});
 if(!response.ok)throw new Error("Gemini audio upload failed: "+(await response.text()).slice(0,500));
 const payload=await response.json(),file=payload.file||payload;
 if(!file.uri||!file.name)throw new Error("Gemini upload finished but did not return the expected file URI and name.");
 // REST uploads can initially be PROCESSING. Wait until the Files API reports ACTIVE before using the URI.
 for(let i=0;i<30&&file.state&&file.state!=="ACTIVE";i++){
   if(file.state==="FAILED")throw new Error("Gemini could not process the uploaded audio file.");
   await new Promise(r=>setTimeout(r,2000));
   const check=await fetch(`https://generativelanguage.googleapis.com/v1beta/${file.name}?key=${encodeURIComponent(key)}`);
   if(!check.ok)throw new Error("Could not check Gemini audio processing state: "+(await check.text()).slice(0,300));
   const status=await check.json();
   Object.assign(file,status.file||status);
 }
 if(file.state&&file.state!=="ACTIVE")throw new Error("Gemini audio file is still processing. Try the timestamp pass again in a moment.");
 return file;
}
function parseGeminiTimestamp(value){
 if(typeof value==="number")return value;
 if(value&&typeof value==="object"&&value.seconds!=null){
  return Number(value.seconds)+Number(value.nanos||0)/1e9;
 }
 const s=String(value??"").trim();
 if(!s)return NaN;
 const seconds=s.match(/^(\d+(?:\.\d+)?)s$/i);
 if(seconds)return Number(seconds[1]);
 if(/^\d+(?:\.\d+)?$/.test(s))return Number(s);
 const clock=s.match(/^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?(?:\.(\d+))?$/);
 if(clock){
  const h=Number(clock[1]),min=Number(clock[2]),sec=Number(clock[3]||0);
  const frac=clock[4]?Number("0."+clock[4]):0;
  return clock[3]!=null?h*3600+min*60+sec+frac:min*60+sec+frac;
 }
 return NaN;
}
function readGeminiWords(interaction){
 const words=[],seen=new Set();
 const add=(item)=>{
  if(!item||typeof item!=="object")return;
  const text=item.text??item.word??item.token;
  const rawStart=item.start_offset??item.startOffset??item.start_time??item.startTime??item.start;
  const rawEnd=item.end_offset??item.endOffset??item.end_time??item.endTime??item.end;
  if(text==null||rawStart==null||rawEnd==null)return;
  const start=parseGeminiTimestamp(rawStart),end=parseGeminiTimestamp(rawEnd);
  const clean=String(text).trim();
  if(!clean||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return;
  const key=clean+"|"+start.toFixed(4)+"|"+end.toFixed(4);
  if(seen.has(key))return;
  seen.add(key);
  words.push({text:clean,start,end,speaker:item.speaker||null});
 };
 const visit=(node)=>{
  if(!node||typeof node!=="object")return;
  if(Array.isArray(node)){for(const item of node)visit(item);return;}
  // Official Gemini Interactions response: steps[].content[].annotations[].
  if(node.type==="word_info")add(node);
  if(Array.isArray(node.annotations)){
   for(const annotation of node.annotations){
    if(annotation?.type==="word_info")add(annotation);
   }
  }
  // Tolerate SDK response wrappers that expose a words[] collection.
  if(Array.isArray(node.words)){
   for(const word of node.words)add(word);
  }
  // Recurse through content, steps, output and any future nested response envelopes.
  for(const [key,value] of Object.entries(node)){
   if(key==="annotations"||key==="words")continue;
   if(value&&typeof value==="object")visit(value);
  }
 };
 visit(interaction);
 return words.sort((a,b)=>a.start-b.start);
}

function getTranscriptionDiagnostics(raw){
 const typeCounts={};let stepCount=0,contentCount=0,annotationCount=0,wordInfoCount=0;
 const firstAnnotationKeys=[];
 const visit=(node)=>{
  if(!node||typeof node!=="object")return;
  if(Array.isArray(node)){for(const value of node)visit(value);return;}
  if(Array.isArray(node.content))contentCount++;
  if(Array.isArray(node.annotations)){
   for(const ann of node.annotations){
    annotationCount++;
    const type=String(ann?.type||"(missing type)");
    typeCounts[type]=(typeCounts[type]||0)+1;
    if(type==="word_info")wordInfoCount++;
    if(firstAnnotationKeys.length<3&&ann&&typeof ann==="object")firstAnnotationKeys.push(Object.keys(ann));
   }
  }
  for(const [key,value] of Object.entries(node)){
   if(key==="annotations")continue;
   if(value&&typeof value==="object")visit(value);
  }
 };
 stepCount=Array.isArray(raw?.steps)?raw.steps.length:0;
 visit(raw);
 return {
  status:raw?.status||"unknown",stepCount,contentCount,annotationCount,wordInfoCount,
  annotationTypes:typeCounts,firstAnnotationKeys,
  outputTextLength:String(raw?.output_text||raw?.outputText||"").length,
  outputPreview:String(raw?.output_text||raw?.outputText||"").slice(0,240)
 };
}
function readText(obj,out=[]){if(!obj||typeof obj!=="object")return out;if(Array.isArray(obj)){obj.forEach(x=>readText(x,out));return out}if(typeof obj.text==="string")out.push(obj.text);for(const[k,v]of Object.entries(obj))if(k!=="text")readText(v,out);return out}
function readGeminiTranscript(raw){
 if(typeof raw?.output_text==="string"&&raw.output_text.trim())return raw.output_text.trim();
 if(typeof raw?.outputText==="string"&&raw.outputText.trim())return raw.outputText.trim();
 const blocks=[];
 for(const step of (Array.isArray(raw?.steps)?raw.steps:[])){
  for(const content of (Array.isArray(step?.content)?step.content:[])){
   if(content?.type==="text"&&typeof content.text==="string"&&content.text.trim())blocks.push(content.text.trim());
  }
 }
 return blocks.join("\\n");
}
ipcMain.handle("gemini:transcribe",async(_e,{audioPath})=>{
 const key=readSettings().geminiKey;
 if(!key)throw new Error("Add a Gemini API key in Settings.");
 if(!audioPath||!fs.existsSync(audioPath))throw new Error("Audio file is missing.");
 emit("pipeline-progress",{stage:"Gemini",message:"Uploading audio to Gemini…",percent:8});
 const file=await uploadGeminiFile(audioPath,key);
 try{
  emit("pipeline-progress",{stage:"Gemini",message:"Requesting word-level timestamps…",percent:35});
  const model=readSettings().geminiModel||"gemini-3.5-transcribe";
  let response=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{
   method:"POST",
   headers:{"Content-Type":"application/json","x-goog-api-key":key},
   body:JSON.stringify({
    model,
    store:false,
    input:[{type:"audio",uri:file.uri,mime_type:file.mimeType||file.mime_type||"audio/mpeg"}],
    generation_config:{transcription_config:{language_codes:[],mode:{type:"verbatim",diarization_mode:"speaker",timestamp_granularities:["word"]}}}
   })
  });
  let raw=await response.json();
  if(!response.ok)throw new Error("Gemini transcription failed ("+response.status+"): "+(raw.error?.message||JSON.stringify(raw).slice(0,700)));
  if(raw?.status==="in_progress"&&raw?.id){
   for(let n=0;n<60&&raw.status==="in_progress";n++){
    await new Promise(resolve=>setTimeout(resolve,2000));
    const poll=await fetch("https://generativelanguage.googleapis.com/v1beta/interactions/"+encodeURIComponent(raw.id),{
     headers:{"x-goog-api-key":key,"Accept":"application/json"}
    });
    const pollRaw=await poll.json();
    if(!poll.ok)throw new Error("Gemini timestamp job polling failed ("+poll.status+"): "+(pollRaw.error?.message||JSON.stringify(pollRaw).slice(0,500)));
    raw=pollRaw;
   }
  }
  const diagnostics=getTranscriptionDiagnostics(raw);
  if(raw?.status==="failed"||raw?.status==="cancelled"||raw?.status==="incomplete"){
   throw new Error("Gemini transcription status: "+raw.status+". "+(raw?.error?.message||"The service returned an incomplete result.")+" Diagnostic: "+JSON.stringify(diagnostics));
  }
  const words=readGeminiWords(raw);
  const transcript=readGeminiTranscript(raw);
  if(!words.length){
   const hint=diagnostics.annotationCount===0
    ?"Gemini returned no annotations. Check the model/API response diagnostics below; no timing is fabricated."
    :"Gemini returned annotations, but none contained usable word text and increasing start/end offsets.";
   throw new Error(hint+" Response diagnostics: "+JSON.stringify(diagnostics));
  }
  emit("pipeline-progress",{stage:"Gemini",message:"Received "+words.length+" word-level timestamps.",percent:100});
  return {model,words,transcript,wordLevel:true,timestampGranularity:"word",diagnostics};
 }finally{
  if(file.name)fetch("https://generativelanguage.googleapis.com/v1beta/"+file.name+"?key="+encodeURIComponent(key),{method:"DELETE"}).catch(()=>{});
 }
});
ipcMain.handle("pexels:search",async(_e,{query,orientation="portrait"})=>{const key=readSettings().pexelsKey;if(!key)throw new Error("Save an existing Pexels API key in Settings, or import local stock footage.");const u=new URL("https://api.pexels.com/v1/videos/search");u.searchParams.set("query",query);u.searchParams.set("orientation",orientation);u.searchParams.set("per_page","12");const r=await fetch(u,{headers:{Authorization:key}});if(!r.ok)throw new Error("Pexels search failed: "+r.status);const j=await r.json();return(j.videos||[]).map(v=>{const f=(v.video_files||[]).filter(x=>x.file_type==="video/mp4"&&x.link).sort((a,b)=>b.width*b.height-a.width*a.height);const best=f.find(x=>x.width>=720)||f[0];return{id:v.id,url:v.url,credit:`Video by ${v.user?.name||"Pexels creator"} on Pexels`,creditUrl:v.url,photographerUrl:v.user?.url||"",preview:v.video_pictures?.[0]?.picture||"",duration:v.duration,width:best?.width,height:best?.height,downloadUrl:best?.link}}).filter(x=>x.downloadUrl)});
ipcMain.handle("pexels:download",async(_e,v)=>{if(!v.downloadUrl?.startsWith("https://"))throw new Error("Invalid footage URL.");const r=await fetch(v.downloadUrl);if(!r.ok)throw new Error("Download failed: "+r.status);const buf=Buffer.from(await r.arrayBuffer()),out=path.join(assetDir(),`pexels-${v.id}-${Date.now()}.mp4`);fs.writeFileSync(out,buf);return{id:path.basename(out),name:`Pexels clip ${v.id}`,path:out,size:buf.length,type:"video",credit:v.credit,creditUrl:v.creditUrl,photographerUrl:v.photographerUrl}});

// Pixabay official video search. User searches are cached for 24 hours as required by its API terms.
const pixabayCachePath=()=>path.join(dir(),"pixabay-video-search-cache.json");
const PIXABAY_CACHE_TTL=24*60*60*1000;
function readPixabayCache(){try{return JSON.parse(fs.readFileSync(pixabayCachePath(),"utf8"))||{};}catch{return {};}}
function writePixabayCache(cache){ensureDirs();const tmp=pixabayCachePath()+".tmp";fs.writeFileSync(tmp,JSON.stringify(cache),{mode:0o600});fs.renameSync(tmp,pixabayCachePath());}
ipcMain.handle("pixabay:search",async(_e,{query,orientation="all"}={})=>{
 const key=readSettings().pixabayKey;
 if(!key)throw new Error("Add your Pixabay API key in Settings first. Pixabay search requires an API key.");
 const q=String(query||"").trim().slice(0,100);
 if(!q)throw new Error("Enter a search term.");
 if(!["all","vertical","horizontal"].includes(orientation))orientation="all";
 const cache=readPixabayCache(),cacheKey=JSON.stringify({q:q.toLowerCase(),orientation}),cached=cache[cacheKey];
 if(cached&&Date.now()-cached.savedAt<PIXABAY_CACHE_TTL)return {...cached.payload,cached:true};
 const url=new URL("https://pixabay.com/api/videos/");
 url.searchParams.set("key",key);url.searchParams.set("q",q);url.searchParams.set("video_type","film");
 url.searchParams.set("per_page","20");url.searchParams.set("page","1");url.searchParams.set("order","popular");url.searchParams.set("safesearch","true");
 const response=await fetch(url,{headers:{"Accept":"application/json"}});
 if(!response.ok){
  const body=(await response.text()).slice(0,300);
  if(response.status===429)throw new Error("Pixabay API rate limit reached. Searches are cached for 24 hours; try again later.");
  throw new Error("Pixabay search failed ("+response.status+"): "+body);
 }
 const data=await response.json();
 let hits=(data.hits||[]).map(v=>{
  const variants=v.videos||{};
  const choice=(variants.large&&variants.large.url?variants.large:null)||(variants.medium&&variants.medium.url?variants.medium:null)||(variants.small&&variants.small.url?variants.small:null);
  if(!choice)return null;
  return {id:String(v.id),title:String(v.tags||("Pixabay video "+v.id)),duration:Number(v.duration||0),
   width:Number(choice.width||0),height:Number(choice.height||0),
   preview:choice.thumbnail||variants.medium?.thumbnail||variants.small?.thumbnail||"",
   downloadUrl:choice.url,sourceUrl:v.pageURL||("https://pixabay.com/videos/id-"+v.id+"/"),
   creator:String(v.user||"Pixabay contributor"),credit:"Video by "+(v.user||"Pixabay contributor")+" on Pixabay",
   source:"Pixabay",license:"Pixabay Content License"};
 }).filter(Boolean);
 if(orientation==="vertical")hits=hits.filter(v=>v.height>v.width);
 if(orientation==="horizontal")hits=hits.filter(v=>v.width>=v.height);
 const payload={results:hits,total:Number(data.totalHits||0),source:"Pixabay",cached:false};
 cache[cacheKey]={savedAt:Date.now(),payload};
 for(const [k,v] of Object.entries(cache))if(!v?.savedAt||Date.now()-v.savedAt>=PIXABAY_CACHE_TTL)delete cache[k];
 writePixabayCache(cache);
 return payload;
});
ipcMain.handle("pixabay:download",async(_e,v)=>{
 let url;try{url=new URL(String(v?.downloadUrl||""));}catch{throw new Error("Invalid Pixabay video URL.");}
 if(url.protocol!=="https:"||url.hostname!=="cdn.pixabay.com"||!url.pathname.includes("/video/"))throw new Error("Refusing to download from an untrusted video host.");
 const response=await fetch(url);
 if(!response.ok)throw new Error("Pixabay video download failed ("+response.status+").");
 const declared=Number(response.headers.get("content-length")||0);
 if(declared>300*1024*1024)throw new Error("This clip exceeds the 300 MB import limit.");
 const bytes=Buffer.from(await response.arrayBuffer());
 if(bytes.length>300*1024*1024)throw new Error("This clip exceeds the 300 MB import limit.");
 if(bytes.length<1024)throw new Error("Pixabay returned an unexpectedly small file.");
 ensureDirs();
 const safeId=String(v.id||Date.now()).replace(/[^\w-]/g,"");
 const out=path.join(assetDir(),"pixabay-"+safeId+"-"+Date.now()+".mp4");
 fs.writeFileSync(out,bytes,{mode:0o600});
 return {id:path.basename(out),name:"Pixabay · "+String(v.title||v.id||"stock clip").slice(0,90),
  path:out,size:bytes.length,type:"video",credit:v.credit||"Pixabay contributor",
  creditUrl:v.sourceUrl||"https://pixabay.com/videos/",source:"Pixabay",license:"Pixabay Content License"};
});
const MIXKIT_CATEGORIES={
 all:"https://mixkit.co/free-stock-video/",
 vertical:"https://mixkit.co/free-vertical-videos/",
 city:"https://mixkit.co/free-stock-video/city/",
 night:"https://mixkit.co/free-stock-video/night/",
 fire:"https://mixkit.co/free-stock-video/fire/",
 space:"https://mixkit.co/free-stock-video/space/",
 party:"https://mixkit.co/free-stock-video/party/",
 music:"https://mixkit.co/free-stock-video/music/"
};
ipcMain.handle("mixkit:open-category",async(_e,category)=>{
 const url=MIXKIT_CATEGORIES[String(category||"all").toLowerCase()];
 if(!url)throw new Error("Unknown Mixkit category.");
 await shell.openExternal(url);
 return {ok:true,url};
});

async function ensureDinoctor(){if(mcpClient)return mcpClient;emit("pipeline-progress",{stage:"Dinoctor",message:"Starting official Dinoctor MCP bridge…",percent:4});const{Client}=await import("@modelcontextprotocol/sdk/client/index.js");const{StdioClientTransport}=await import("@modelcontextprotocol/sdk/client/stdio.js");mcpTransport=new StdioClientTransport({command:"npx",args:["-y","dinoctor-mcp"],env:{...process.env}});mcpClient=new Client({name:"geniusbug-lyrics-studio",version:app.getVersion()},{capabilities:{}});try{await mcpClient.connect(mcpTransport);const t=await mcpClient.listTools();mcpTools=new Set((t.tools||[]).map(x=>x.name));return mcpClient}catch(e){mcpClient=null;mcpTransport=null;throw new Error("Dinoctor MCP connection failed. Install Dinoctor and confirm npx works in Terminal. "+e.message)}}
function parseTool(r){if(r?.isError)throw new Error((r.content||[]).map(x=>x.text||"").join("\n")||"Dinoctor tool error");if(r?.structuredContent)return r.structuredContent;const t=(r?.content||[]).filter(x=>x.type==="text").map(x=>x.text);if(t.length===1){try{return JSON.parse(t[0])}catch{return t[0]}}return t.join("\n")}
async function dcall(name,args={}){await ensureDinoctor();if(mcpTools.size&&!mcpTools.has(name))throw new Error("Dinoctor tool missing: "+name+"; update Dinoctor / dinoctor-mcp.");return parseTool(await mcpClient.callTool({name,arguments:args}))}
ipcMain.handle("dinoctor:status",async()=>{await ensureDinoctor();return{connected:true,tools:mcpTools.size,status:await dcall("status")}});
ipcMain.handle("dinoctor:styles",async()=>dcall("list_styles"));

ipcMain.handle("dinoctor:build",async(_e,p)=>{
 const {audioPath,lines,cues,wordTimes,assets=[],scenes=[],style="docu",title="Genius Bug Visual",audioDuration=0}=p;
 if(!Array.isArray(lines)||!lines.length)throw new Error("No lyrics to build.");
 await dcall("open_dinoctor");
 const existing=await dcall("status");
 emit("pipeline-progress",{stage:"Dinoctor",message:"Creating the vertical lyric-video project…",percent:8});
 await dcall("new_project",{style,format:"vertical",confirm:true});
 await dcall("set_format",{format:"vertical"});
 await dcall("script",{action:"write",lines,title,replace:true,put_in_film:true,new_shots:true,fit:true,captions:false});
 const project=await dcall("get_project"),shots=[];
 (project.scenes||[]).forEach((s,si)=>(s.shots||[]).forEach((sh,hi)=>shots.push({id:sh.id,scene:si,shot:hi})));
 if(shots.length!==lines.length)throw new Error(`Dinoctor created ${shots.length} shots for ${lines.length} lyric lines. Refusing to render an incomplete lyric sequence.`);
 if(!shots.length)throw new Error("Dinoctor did not create shots.");
 const libs={};
 for(const cat of ["text_presets","text_animations","cameras","transitions","places","lights"]){
   try{const x=await dcall("library",{category:cat});libs[cat]=x.categories?.[cat]||[];}catch{libs[cat]=[];}
 }
 const desc=x=>`${x.id||""} ${x.name||""} ${x.note||""}`.toLowerCase();
 const normalizeWord=s=>String(s||"").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
 const pick=(arr,terms=[],fallback=0)=>{
   const list=Array.isArray(arr)?arr:[];
   for(const term of terms){const found=list.find(x=>desc(x).includes(term));if(found)return found.id;}
   return list[fallback]?.id;
 };
 const unique=(arr,terms)=>terms.map(t=>pick(arr,[t])).filter(Boolean);
 const textPresets=libs.text_presets.map(x=>x.id).filter(Boolean);
 const textAnims=libs.text_animations.map(x=>x.id).filter(Boolean);
 const cameras=libs.cameras.map(x=>x.id).filter(Boolean);
 const transitions=libs.transitions.map(x=>x.id).filter(Boolean);
 const allVideos=assets.filter(a=>a.type==="video"&&a.path);
 const perLine=new Map();
 for(const w of wordTimes||[]){
   if(!Number.isInteger(w.lineIndex))continue;
   if(!perLine.has(w.lineIndex))perLine.set(w.lineIndex,[]);
   perLine.get(w.lineIndex).push(w);
 }
 const selectedClipFor=i=>{
   const wanted=scenes?.[i]?.assetId;
   if(wanted){const found=allVideos.find(a=>a.id===wanted);if(found)return found;}
   return allVideos.length?allVideos[i%allVideos.length]:null;
 };
 const removeDefaultCast=async sh=>{
   try{
     const detail=await dcall("get_shot",{scene:sh.scene,shot:sh.shot});
     const v=detail?.value||detail;
     const cast=Array.isArray(v?.cast)?v.cast:[];
     for(const member of cast){
       const id=member.id||member.member||member.name;
       if(id)try{await dcall("set_cast",{scene:sh.scene,shot:sh.shot,op:"remove",member:String(id)});}catch{}
     }
   }catch{}
 };
 for(let i=0;i<shots.length;i++){
   const sh=shots[i],cue=cues?.[i]||{},words=(perLine.get(i)||[]).slice().sort((a,b)=>a.start-b.start);
   const lineStart=Number.isFinite(cue.lyricStart)?cue.lyricStart:(words[0]?.start??0);
   const lineEnd=Number.isFinite(cue.lyricEnd)?cue.lyricEnd:(words.at(-1)?.end??lineStart+2);
   const shotStart=Number.isFinite(cue.shotStart)?cue.shotStart:(i===0?0:lineStart);
   const shotDuration=Number.isFinite(cue.shotDuration)&&cue.shotDuration>0?cue.shotDuration:Math.max(1,lineEnd-shotStart);
   try{await dcall("edit_project",{label:"Match lyric line to song timeline",changes:[{op:"replace",path:`/scenes/${sh.scene}/shots/${sh.shot}/seconds`,value:Math.min(30,Math.max(.5,shotDuration))}]});}catch{}
   // Keep Genius Bug off-screen: remove any style starter character/cast from generated shots.
   await removeDefaultCast(sh);
   // Give every shot a camera move; vary presets so the video does not feel like a static slideshow.
   if(cameras.length)try{await dcall("set_camera",{scene:sh.scene,shot:sh.shot,move:cameras[i%cameras.length],strength:72,wiggle:.22});}catch{}
   if(transitions.length&&i<shots.length-1)try{await dcall("set_transition",{scene:sh.scene,shot:sh.shot,id:transitions[(i*3)%transitions.length],seconds:.38});}catch{}
   // Translate the lyric-responsive storyboard into Dinoctor's built-in place and lighting presets.
   const concept=`${scenes?.[i]?.visual||""} ${scenes?.[i]?.detail||""} ${lines[i]||""}`.toLowerCase();
   const placeTerms=/(money|cash|flex|rich|bank|gold|chain)/.test(concept)?["city","studio","night"]:
     /(night|dark|rain|street|alone|pain|lost)/.test(concept)?["night","city","street"]:
     /(fire|burn|heat|rage|war|fight)/.test(concept)?["fire","industrial","night"]:
     /(love|heart|girl|baby|pyaar|yaad)/.test(concept)?["warm","room","sunset"]:
     /(dream|sky|star|space|angel|seraph)/.test(concept)?["space","sky","night"]:
     ["city","studio","street"];
   const place=pick(libs.places,placeTerms,i%Math.max(1,libs.places.length));
   const lightTerms=/(night|dark|rain|pain|lost)/.test(concept)?["neon","night","dark"]:
     /(fire|burn|heat|rage)/.test(concept)?["fire","red","dramatic"]:
     /(love|heart|girl|baby)/.test(concept)?["warm","soft","sunset"]:
     ["cinematic","dramatic","studio"];
   const light=pick(libs.lights,lightTerms,i%Math.max(1,libs.lights.length));
   if(place)try{await dcall("set_place",{scene:sh.scene,shot:sh.shot,preset:place});}catch{}
   if(light)try{await dcall("set_light",{scene:sh.scene,shot:sh.shot,preset:light});}catch{}
   const clip=selectedClipFor(i);
   if(clip)try{await dcall("upload",{path:clip.path,as:"video-background",scene:sh.scene,shot:sh.shot,name:clip.name||"Stock footage"});}catch(e){emit("pipeline-progress",{stage:"Dinoctor",message:`Footage import warning on scene ${i+1}: ${e.message}`,percent:18+Math.round((i+1)/shots.length*65)});}
   // Show the entire original lyric line during its vocal window, then punch the key word on its actual word window.
   const pct=(seconds)=>Math.max(0,Math.min(100,((seconds-shotStart)/Math.max(.1,shotDuration))*100));
   const phraseAt=pct(lineStart),phraseUntil=Math.max(phraseAt+1,Math.min(100,pct(lineEnd)));
   const phrasePreset=textPresets.length?textPresets[(i*2)%textPresets.length]:undefined;
   const phraseAnim=pick(libs.text_animations,["type","slide","fade","pop"],i%Math.max(1,textAnims.length))||textAnims[i%Math.max(1,textAnims.length)];
   if(phrasePreset)try{await dcall("set_text",{scene:sh.scene,shot:sh.shot,op:"add",words:lines[i],preset:phrasePreset,action:phraseAnim,at:phraseAt,until:phraseUntil,x:50,y:79,size:1.25,color:"#FFFFFF",accent:"#C7FF48",line_words:4});}catch{}
   // A single punch word gets a distinct oversized impact treatment; text is copied from the user's source lyric.
   const punch=words.filter(w=>normalizeWord(w.text).length>=4).sort((a,b)=>normalizeWord(b.text).length-normalizeWord(a.text).length)[0]||words[Math.floor(words.length/2)];
   if(punch){
     const punchPreset=pick(libs.text_presets,["giant","impact","slam","bold","word"],0)||phrasePreset;
     const punchAnim=pick(libs.text_animations,["slam","pop","drop","type"],0)||phraseAnim;
     if(punchPreset)try{await dcall("set_text",{scene:sh.scene,shot:sh.shot,op:"add",words:punch.text,preset:punchPreset,action:punchAnim,at:pct(punch.start),until:Math.max(pct(punch.start)+2,pct(punch.end)),x:50,y:48,size:2.1,color:"#C7FF48",accent:"#FFFFFF",line_words:1});}catch{}
   }
   emit("pipeline-progress",{stage:"Dinoctor",message:`Directing scene ${i+1}/${shots.length}: exact line, punch word, camera, light, transition${clip?" and moving footage":""}…`,percent:18+Math.round((i+1)/shots.length*65)});
 }
 if(audioPath){
   try{await dcall("music",{path:audioPath,name:"Original Genius Bug track",gain:0,duck:0});}
   catch(e){throw new Error("Dinoctor visuals were built, but the original song could not be attached as the soundtrack: "+e.message);}
 }
 await dcall("save_project");
 emit("pipeline-progress",{stage:"Draft render",message:"Rendering the directed draft in Dinoctor…",percent:90});
 await dcall("render",{action:"start",what:"film",quality:"draft",mark:false});
 for(let k=0;k<360;k++){
   await new Promise(r=>setTimeout(r,5000));
   const s=await dcall("render",{action:"status"});
   emit("pipeline-progress",{stage:"Draft render",message:`Dinoctor ${s.stage||"rendering"}…`,percent:90+Math.round((s.progress||0)*9)});
   if(s.error)throw new Error(s.error);
   if(s.done||s.file)return{ok:true,file:s.file||s.path||null,shots:shots.length,style,footageClips:allVideos.length};
 }
 throw new Error("Draft render is still running in Dinoctor. Check its render panel.");
});

ipcMain.handle("dinoctor:render-final",async()=>{await ensureDinoctor();await dcall("render",{action:"start",what:"film",quality:"final",size:"1080",fps:30,mark:false});for(let k=0;k<720;k++){await new Promise(r=>setTimeout(r,5000));const s=await dcall("render",{action:"status"});emit("pipeline-progress",{stage:"Final render",message:`Final render ${s.stage||"working"}`,percent:Math.round((s.progress||0)*100)});if(s.error)throw new Error(s.error);if(s.done||s.file)return{ok:true,file:s.file||s.path}}throw new Error("Final render still active in Dinoctor.")});
ipcMain.handle("video:probe",(_e,p)=>new Promise(resolve=>{const q=spawn("ffprobe",["-v","error","-show_entries","format=duration:stream=codec_type,width,height","-of","json",p]);let out="",err="";q.stdout.on("data",d=>out+=d);q.stderr.on("data",d=>err+=d);q.on("error",e=>resolve({ok:false,error:e.message}));q.on("close",c=>{if(c!==0)return resolve({ok:false,error:err||"ffprobe failed"});try{const j=JSON.parse(out);resolve({ok:true,duration:Number(j.format?.duration||0),streams:j.streams||[]})}catch(e){resolve({ok:false,error:e.message})}})}));
