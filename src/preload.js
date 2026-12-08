const{contextBridge,ipcRenderer}=require("electron");
contextBridge.exposeInMainWorld("studio",{
 info:()=>ipcRenderer.invoke("app:info"),getSettings:()=>ipcRenderer.invoke("settings:get"),saveSettings:v=>ipcRenderer.invoke("settings:save",v),
 pickFiles:k=>ipcRenderer.invoke("files:pick",k),importDrop:p=>ipcRenderer.invoke("files:import-drop",p),readText:p=>ipcRenderer.invoke("files:read-text",p),
 saveProject:p=>ipcRenderer.invoke("projects:save",p),listProjects:()=>ipcRenderer.invoke("projects:list"),loadProject:id=>ipcRenderer.invoke("projects:load",id),
 geminiTranscribe:p=>ipcRenderer.invoke("gemini:transcribe",p),visualAudit:p=>ipcRenderer.invoke("gemini:visual-audit",p),
 searchPexels:p=>ipcRenderer.invoke("pexels:search",p),downloadPexels:p=>ipcRenderer.invoke("pexels:download",p),
 searchPixabay:p=>ipcRenderer.invoke("pixabay:search",p),downloadPixabay:p=>ipcRenderer.invoke("pixabay:download",p),openMixkitCategory:c=>ipcRenderer.invoke("mixkit:open-category",c),
 dinoctorStatus:()=>ipcRenderer.invoke("dinoctor:status"),dinoctorStyles:()=>ipcRenderer.invoke("dinoctor:styles"),dinoctorBuild:p=>ipcRenderer.invoke("dinoctor:build",p),dinoctorRenderFinal:()=>ipcRenderer.invoke("dinoctor:render-final"),
 probeVideo:p=>ipcRenderer.invoke("video:probe",p),checkUpdates:()=>ipcRenderer.invoke("app:check-updates"),downloadUpdate:()=>ipcRenderer.invoke("app:download-update"),installUpdate:()=>ipcRenderer.invoke("app:install-update"),
 onProgress:cb=>{const f=(_e,v)=>cb(v);ipcRenderer.on("pipeline-progress",f);return()=>ipcRenderer.removeListener("pipeline-progress",f)},
 onUpdater:cb=>{const f=(_e,v)=>cb(v);ipcRenderer.on("updater-status",f);return()=>ipcRenderer.removeListener("updater-status",f)}
});
