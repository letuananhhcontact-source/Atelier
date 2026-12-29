const fs=require('node:fs');
const path=require('node:path');
function runtimePaths(resourcesPath=process.resourcesPath){
 const root=resourcesPath&&path.join(resourcesPath,'runtime');
 if(!root||!fs.existsSync(root))return {};
 const file=relative=>{const p=path.join(root,relative);return fs.existsSync(p)?p:undefined;};
 return {root,node:file('node/node.exe'),python:file('python/python.exe'),mediaPython:file('media-python/python.exe'),whisperModel:file('models/whisper-base'),mcpPython:file('mcp-python/python.exe'),git:file('git/cmd/git.exe'),libreoffice:file('libreoffice/program/soffice.com')||file('libreoffice/program/soffice.exe'),browsers:file('browsers')};
}
function runtimeEnvironment(env=process.env,resourcesPath=process.resourcesPath){
 const paths=runtimePaths(resourcesPath),next={...env};if(!paths.root)return next;
 const previous=next.Path||next.PATH||'';delete next.Path;delete next.PATH;
 next.Path=[paths.node&&path.dirname(paths.node),paths.python&&path.dirname(paths.python),paths.git&&path.dirname(paths.git),path.join(paths.root,'tools/node_modules/.bin'),previous].filter(Boolean).join(path.delimiter);
 if(paths.python)next.ATELIER_PYTHON=paths.python;
 if(paths.mediaPython)next.ATELIER_MEDIA_PYTHON=paths.mediaPython;
 if(paths.whisperModel)next.ATELIER_WHISPER_MODEL=paths.whisperModel;
 if(paths.libreoffice)next.ATELIER_LIBREOFFICE=paths.libreoffice;
 if(paths.browsers)next.PLAYWRIGHT_BROWSERS_PATH=paths.browsers;
 next.PYTHONUTF8='1';next.PYTHONIOENCODING='utf-8';return next;
}
function bootstrapRuntime(resourcesPath=process.resourcesPath){for(const [key,value]of Object.entries(runtimeEnvironment(process.env,resourcesPath)))process.env[key]=value;}
function readPreset(resourcesPath,documents){
 const filename=path.join(resourcesPath,'distribution-preset.json');if(!fs.existsSync(filename))return null;
 if(fs.statSync(filename).size>200000)throw new Error('Cấu hình phân phối quá lớn.');
 const preset=JSON.parse(fs.readFileSync(filename,'utf8'));if(preset.version!==1)throw new Error('Phiên bản cấu hình phân phối không hợp lệ.');
 const p=preset.settings||{},settings={workspaceRoot:path.join(documents,'Atelier','Workspace')};
 const enums={effort:['low','medium','high','xhigh','max'],theme:['light','dark','system'],provider:['anthropic','snowflake'],snowflakeTransport:['auto','sql','native'],speed:['standard','fast'],permissionMode:['default','acceptEdits','bypassPermissions','plan']};
 for(const [key,values]of Object.entries(enums))if(p[key]!==undefined){if(!values.includes(p[key]))throw new Error('Cấu hình '+key+' không hợp lệ.');settings[key]=p[key];}
 for(const key of ['model','system','snowflakeHost','snowflakeRole','snowflakeWarehouse'])if(p[key]!==undefined){if(typeof p[key]!=='string'||p[key].length>(key==='system'?50000:500))throw new Error('Cấu hình '+key+' không hợp lệ.');settings[key]=p[key];}
 for(const [key,min,max]of [['maxTokens',1024,128000],['maxSteps',1,100]])if(p[key]!==undefined){if(!Number.isInteger(p[key])||p[key]<min||p[key]>max)throw new Error('Cấu hình '+key+' không hợp lệ.');settings[key]=p[key];}
 if(typeof p.webSearch==='boolean')settings.webSearch=p.webSearch;
 return {settings,servers:preset.servers||{}};
}
function expandRuntime(value,resourcesPath,userData){
 if(typeof value!=='string'||!value.startsWith('@runtime/')&&!value.startsWith('@data/'))return value;
 const data=value.startsWith('@data/');if(data&&!userData)throw new Error('Chưa có thư mục dữ liệu cho công cụ.');
 const root=path.resolve(data?userData:path.join(resourcesPath,'runtime')),resolved=path.resolve(root,value.slice(data?6:9));
 if(!resolved.startsWith(root+path.sep))throw new Error('Đường dẫn runtime không hợp lệ.');return resolved;
}
module.exports={runtimePaths,runtimeEnvironment,bootstrapRuntime,readPreset,expandRuntime};
