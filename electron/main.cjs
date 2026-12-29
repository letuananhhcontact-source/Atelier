let databricksModels,databricksClient,modelCatalogModule,freeApiModule,localCodingModule,nvidia,alibaba;
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu, nativeImage,Tray, clipboard } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { AtelierBrowser } = require('./browser.cjs');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const {shortcutAction}=require('./shortcuts.cjs');
const distributionRuntime=require('./distribution-runtime.cjs');
const browser = new AtelierBrowser();

const testing = process.env.ATELIER_TEST_MODE === '1' && !app.isPackaged;
const canConfigureStartup=()=>app.isPackaged&&!testing&&!app.commandLine.hasSwitch('user-data-dir');
if (testing && process.env.ATELIER_TEST_DATA) app.setPath('userData',process.env.ATELIER_TEST_DATA);
app.setName('Atelier');
// Keep the installed profile location outside the system drive when configured.
if (app.isPackaged) {
  const storageConfig = path.join(path.dirname(app.getPath('exe')), 'user-data-path.json');
  if (fs.existsSync(storageConfig)) {
    const storagePath = JSON.parse(fs.readFileSync(storageConfig, 'utf8')).userData;
    if (typeof storagePath !== 'string' || !path.isAbsolute(storagePath)) throw new Error('Invalid Atelier user-data path.');
    fs.mkdirSync(storagePath, { recursive: true });
    app.setPath('userData', storagePath);
  }
}
if (!testing && !app.requestSingleInstanceLock()) app.quit();
let profiles, capabilities, quality,chatOrganization;
let window, store, engine, core, tools, credentialFile, snowflake, gatewayModule, gateway, runtimeModule, runtime, mcp, artifacts, usageService, tray,quitting=false;
const accountGateways=new Map();
const terminalJobs=new Map();
let dirtyTimer,shutdownReady=false;
let attachmentRegistry;
const send = data => { if (window && !window.isDestroyed()) window.webContents.send('atelier:event',data); };
const credentialPath = (provider=store.state.settings.provider) => {
  if(provider===nvidia.nvidiaProvider)return path.join(store.dir,nvidia.nvidiaCredentialFile);
  if(provider===alibaba.alibabaProvider)return path.join(store.dir,alibaba.alibabaCredentialFile);
  if(provider==='databricks')return path.join(store.dir,'databricks-pat.enc');
  if(provider==='snowflake')return path.join(store.dir,'snowflake-pat.enc');
  return credentialFile;
};
function savedAlibabaCredential() {
  const file=credentialPath(alibaba.alibabaProvider);
  for(const suffix of ['','.bak','.tmp']){
    try{
      const saved=JSON.parse(safeStorage.decryptString(fs.readFileSync(file+suffix)));
      return {workspaceId:alibaba.alibabaWorkspaceId(saved.workspaceId),token:alibaba.alibabaKey(saved.token)};
    }catch{}
  }
  return null;
}
const getKey = (session) => {
  if(session?.apiAccountRemoved)return '';
  const selected=session?.provider||store.state.settings.provider;
  if(selected===alibaba.alibabaProvider){
    const saved=savedAlibabaCredential(),workspaceId=session?session.alibabaWorkspaceId:store.state.settings.alibabaWorkspaceId;
    return saved&&saved.workspaceId===workspaceId?saved.token:'';
  }
  if(selected===localCodingModule?.localCodingProvider)return localCodingModule.installedLocalCodingModels().length?'anonymous':'';
  if(freeApiModule?.isFreeApi(selected))return store.state.freeApiConnections?.includes(selected)?'anonymous':'';
  const profileId=session?.snowflakeProfileId||(!session?store.state.settings.snowflakeProfileId:undefined);
  if(selected==='snowflake'&&profileId&&profiles)return profiles.key(profileId);
  if (testing && process.env.ATELIER_TEST_KEY && selected === 'anthropic') return process.env.ATELIER_TEST_KEY;
  const file = credentialPath(selected);
  for (const candidate of [file,file+'.bak',file+'.tmp']) {
    if(!fs.existsSync(candidate))continue;
    try {
      const value = safeStorage.decryptString(fs.readFileSync(candidate));
      if(selected==='databricks'){const v=JSON.parse(value);if(v.host===(session?.databricksHost||store.state.settings.databricksHost))return v.token;continue;}
      if (selected !== 'snowflake') return value;
      const saved = JSON.parse(value);
      if (saved.host === (session?.snowflakeHost||store.state.settings.snowflakeHost)) return saved.token;
    } catch {}
  }
  return '';
};
const state = () => {const all=modelData();return { ...store.publicState(!!getKey()),snowflakeProfiles:profiles?.list()||[],mcpServers:mcp?.public()||{},startup:{supported:canConfigureStartup(),enabled:canConfigureStartup()?app.getLoginItemSettings({path:app.getPath('exe'),args:['--background']}).openAtLogin:false}, gateway:gateway?.status()||{running:false}, approvals:engine.pending(), packaged:app.isPackaged, version:app.getVersion(), testing ,modelCatalog:all.catalog,modelConnections:all.connections};};
function databricksSavedHost(){
  for(const suffix of ['','.bak']){try{const v=JSON.parse(safeStorage.decryptString(fs.readFileSync(path.join(store.dir,'databricks-pat.enc'+suffix))));return v.host;}catch{}}
  return store.state.settings.databricksHost;
}
function connectionKey(c){return getKey({provider:c.provider,snowflakeProfileId:c.profileId,snowflakeHost:c.snowflakeHost,databricksHost:c.databricksHost,alibabaWorkspaceId:c.alibabaWorkspaceId});}
function rawModelData(){return modelCatalogModule?modelCatalogModule.buildModelCatalog({settings:store.state.settings,profiles:store.state.snowflakeProfiles,keyFor:connectionKey,databricksSavedHost:databricksSavedHost(),alibabaSavedWorkspaceId:savedAlibabaCredential()?.workspaceId,cache:store.state.modelCatalogCache||{},legacyModels:store.state.models,freeApiConnections:store.state.freeApiConnections||[]}):{catalog:[],connections:[]};}
function modelData(){const all=rawModelData(),hidden=new Set(store.state.hiddenApiConnections||[]);return {connections:all.connections.filter(c=>!hidden.has(c.id)),catalog:all.catalog.filter(c=>!hidden.has(c.connectionId))};}
function applyStartup(){if(canConfigureStartup())app.setLoginItemSettings({openAtLogin:store.state.settings.startAtLogin,path:app.getPath('exe'),args:['--background']});}
function syncMcp(){store.state.settings.mcpServers=mcp.public();store.save();send({type:'state'});}
function ensureFolder(s){if(!s.folder&&store.state.settings.autoFolders){s.folder=runtimeModule.allocateFolder(store.state.settings,s.id,s.mode);store.save();}if(s.folder)runtime.watch(s);return s.folder;}
async function startGateway() {
  if(store.state.settings.provider!=='snowflake'||!getKey())throw new Error('Lưu kết nối Snowflake và PAT trước.');
  if(store.state.settings.snowflakeTransport==='native')throw new Error('Hồ sơ chỉ Cortex REST không dùng bộ chuyển tiếp SQL.');
  if(!gateway){
    const boundProfileId=store.state.settings.snowflakeProfileId;
    const boundConfig=snowflake.connectionConfig(store.state.settings);
    const file=path.join(store.dir,'local-gateway.enc');let token;
    if(fs.existsSync(file))token=safeStorage.decryptString(fs.readFileSync(file));
    else{if(!safeStorage.isEncryptionAvailable())throw new Error('Windows không cung cấp mã hóa khóa.');token=randomBytes(32).toString('hex');fs.writeFileSync(file,safeStorage.encryptString(token));}
    gateway=new gatewayModule.LocalGateway({token,onChange:()=>send({type:'gateway'}),infer:async request=>{
      const config=boundProfileId?snowflake.connectionConfig(profiles.find(boundProfileId)):boundConfig,key=boundProfileId?profiles.key(boundProfileId):getKey({provider:'snowflake',snowflakeHost:boundConfig.snowflakeHost});
      if(config.snowflakeTransport==='native')throw new Error('Hồ sơ chỉ Cortex REST không chuyển sang SQL.');
      if(config.provider!=='snowflake'||!key)throw new Error('Snowflake chưa được cấu hình.');
      try{return await snowflake.sqlCompletion({...request,key,config,testBaseURL:testing?process.env.ATELIER_TEST_API:undefined});}
      catch(error){const safe=new Error(snowflake.snowflakeError(error,key));safe.status=error.status;throw safe;}
    }});
  }
  return gateway.start();
}
async function gatewayForSession(session) {
  if(!session?.snowflakeProfileId)return {instance:gateway,result:await startGateway()};
  const profile=profiles.find(session.snowflakeProfileId),id=profile.id;
  if(profile.snowflakeTransport==='native')throw new Error('Hồ sơ này chỉ dùng Cortex REST. Dùng Work / Code trong Atelier; không chuyển sang bộ chuyển tiếp SQL.');
  let instance=accountGateways.get(id);
  if(!instance){
    instance=new gatewayModule.LocalGateway({token:randomBytes(32).toString('hex'),infer:async request=>{
      const config=snowflake.connectionConfig(profiles.find(id)),key=profiles.key(id);
      if(!key)throw new Error('Hồ sơ Snowflake chưa có PAT.');
      try{return await snowflake.sqlCompletion({...request,key,config,testBaseURL:testing?process.env.ATELIER_TEST_API:undefined});}
      catch(error){const safe=new Error(snowflake.snowflakeError(error,key));safe.status=error.status;throw safe;}
    }});accountGateways.set(id,instance);
  }
  return {instance,result:await instance.start(0)};
}
const zod = async () => (await import('zod')).z;
const bounded = (value,max=200000) => { if (typeof value !== 'string' || value.length > max) throw new Error('Nội dung không hợp lệ.'); return value; };
const requireIdle = s => { if (engine.runs.has(s.id)) throw new Error('Dừng tác vụ trước khi thay đổi phiên.'); };
const requireConnectionIdle = () => { if (engine.runs.size) throw new Error('Dừng các tác vụ trước khi đổi kết nối hoặc khóa.'); };
function applyConnection(config) {
  const changed = config.alibabaWorkspaceId!==store.state.settings.alibabaWorkspaceId || config.databricksHost!==store.state.settings.databricksHost || config.provider !== store.state.settings.provider || config.snowflakeHost !== store.state.settings.snowflakeHost;
  Object.assign(store.state.settings, config);if(config.provider!=='snowflake')delete store.state.settings.snowflakeProfileId;
  const current=store.state.settings.snowflakeProfileId;
  if(config.provider==='snowflake'&&current&&profiles){const p=profiles.find(current);if(p.snowflakeHost===config.snowflakeHost)profiles.put({id:current,connection:config});else delete store.state.settings.snowflakeProfileId;}
  if (changed) {
    store.state.models = freeApiModule.isChatCompletionsApi(config.provider)?freeApiModule.chatCompletionsSpec(config.provider).models:config.provider==='databricks'?databricksModels:config.provider === 'snowflake' ? snowflake.snowflakeModels : core.modelList;
    store.state.settings.model = store.state.models[0].id;
    if(config.provider!=='anthropic')store.state.settings.webSearch=false;
  }
}
function saveCredential(key, config) {
  if(freeApiModule.isFreeApi(config.provider))throw new Error('API miễn phí này không dùng khóa; không lưu token của nhà cung cấp khác.');
  if(config.provider==='snowflake'&&store.state.settings.snowflakeProfileId&&profiles&&profiles.find(store.state.settings.snowflakeProfileId).snowflakeHost===config.snowflakeHost){profiles.put({id:store.state.settings.snowflakeProfileId,connection:config,key});return;}
  key = snowflake.validateCredential(key,config.provider);
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows không cung cấp mã hóa. Không lưu khóa dạng văn bản.');
  const file = credentialPath(config.provider);
  const value = config.provider===alibaba.alibabaProvider?JSON.stringify({workspaceId:config.alibabaWorkspaceId,token:key}):config.provider==='databricks'?JSON.stringify({host:config.databricksHost,token:key}):config.provider === 'snowflake' ? JSON.stringify({host:config.snowflakeHost,token:key}) : key;
  const temp=file+'.tmp'; fs.writeFileSync(temp,safeStorage.encryptString(value));
  if(fs.existsSync(file))fs.copyFileSync(file,file+'.bak');
  core.replaceFileSync(temp,file);
}
async function pickFolder() {
  if (testing && process.env.ATELIER_TEST_FOLDER) return process.env.ATELIER_TEST_FOLDER;
  const r = await dialog.showOpenDialog(window,{title:'Chọn thư mục cho Atelier',properties:['openDirectory','createDirectory']});
  if (r.canceled) return '';
  const folder = r.filePaths[0];
  if (path.parse(folder).root === folder || /\\(?:Windows|Program Files(?: \(x86\))?)$/i.test(folder)) throw new Error('Hãy chọn một thư mục dự án cụ thể.');
  return folder;
}
async function readAttachments(paths) { return attachmentRegistry.ingest({paths}); }

function usageScope(p={}) {
  const session=p.sessionId?store.session(p.sessionId):null;
  const id=session?session.snowflakeProfileId:p.profileId;
  const profile=id?profiles.find(id):null;
  const config=profile?snowflake.connectionConfig(profile):session?profiles.config(session):snowflake.connectionConfig(store.state.settings);
  return {config,key:profile?profiles.key(profile.id):getKey(session||undefined),profileId:profile?.id||null,accountName:profile?.name||(freeApiModule.isChatCompletionsApi(config.provider)?freeApiModule.chatCompletionsSpec(config.provider).name:config.provider==='snowflake'?new URL(config.snowflakeHost).hostname:config.provider==='databricks'?'Databricks':'Anthropic')};
}
async function testAuthenticatedChatApi(provider,key,workspaceId) {
  const spec=freeApiModule.chatCompletionsSpec(provider);
  if(!key)throw new Error('Chưa có API key cho '+spec.name+'.');
  const client=freeApiModule.freeApiClient(provider,{key,workspaceId,connectionTest:true,testBaseURL:testing?process.env.ATELIER_TEST_API:undefined});
  const model=spec.models[0];
  const response=await client.messages.stream({model:model.id,messages:[{role:'user',content:'Reply only OK'}],max_tokens:provider===alibaba.alibabaProvider?64:512}).finalMessage();
  return {ok:true,model:response.model,message:'Đã kết nối '+model.display_name+' qua '+spec.name+'. Chọn model trong thanh soạn tin.'};
}
const handlers = {
  freeApiAdd(p){const spec=freeApiModule.freeApiSpec(p.provider);store.state.freeApiConnections=[...new Set([...(store.state.freeApiConnections||[]),p.provider])];store.state.hiddenApiConnections=(store.state.hiddenApiConnections||[]).filter(id=>id!=='free:'+p.provider);store.save();send({type:'state'});return {state:state(),message:'Đã thêm '+spec.name+'. Kết nối mặc định và chat hiện có được giữ nguyên.'};},
  async freeApiTest(p){freeApiModule.freeApiSpec(p.provider);const spec=freeApiModule.freeApiSpec(p.provider),local=p.provider===localCodingModule.localCodingProvider;if(!spec.models.length||!local&&!store.state.freeApiConnections?.includes(p.provider))throw new Error('Hãy thêm kết nối trước.');const model=local&&spec.models.some(m=>m.id===store.state.settings.model)?store.state.settings.model:spec.models[0].id;const response=await freeApiModule.freeApiClient(p.provider,{testBaseURL:testing?process.env.ATELIER_TEST_API:undefined}).messages.stream({model,messages:[{role:'user',content:'Reply only OK'}],max_tokens:512}).finalMessage();return {ok:true,model:response.model,message:'API đã trả lời · model do máy chủ báo: '+response.model+(local?' · Chạy trên máy này.':'. Đây là GPT-OSS, không phải Claude/GPT thương mại.')};},
  modelSelect(p){const session=p.id?store.session(p.id):null;if(session)requireIdle(session);const all=modelData();modelCatalogModule.selectCatalogModel({state:store.state,...all,key:p.key,session});store.save();send({type:'state'});return state();},
  async modelCatalogRefresh(){
    const all=modelData();store.state.modelCatalogCache||={};
    const results=await Promise.all(all.connections.filter(c=>c.hasKey).map(async connection=>{
      try{const models=await modelCatalogModule.refreshCatalogConnection(connection,connectionKey(connection),{testBaseURL:testing?process.env.ATELIER_TEST_API:undefined,anthropicList:async key=>{const client=engineModule.clientFor(key,testing?process.env.ATELIER_TEST_API:undefined);const rows=[];for await(const model of client.models.list({limit:100})){rows.push({id:model.id,display_name:model.display_name});if(rows.length>=1000)break;}return rows;}});
        store.state.modelCatalogCache[connection.id]={models,source:'api',updatedAt:Date.now()};return {connectionId:connection.id,name:connection.name,count:models.length,ok:true};
      }catch{return {connectionId:connection.id,name:connection.name,ok:false,message:'API chưa trả danh sách; giữ bản đã lưu/cấu hình.'};}
    }));store.save();send({type:'state'});return {results};
  },
  async clipboardWrite(p) {if(typeof p.text!=='string'||Buffer.byteLength(p.text,'utf8')>5*1024*1024)throw new Error('Nội dung sao chép phải là văn bản, tối đa 5 MB.');await clipboard.writeText(p.text);return {copied:true};},
  profileSave(p) {
    const profile=profiles.put({id:p.id,name:p.name,connection:p.connection,key:p.key});
    if(p.select!==false){profiles.select(profile.id);store.state.models=snowflake.snowflakeModels;}
    store.save();send({type:'state'});return state();
  },
  profileSelect(p) {profiles.select(p.id);store.state.models=snowflake.snowflakeModels;store.save();send({type:'state'});return state();},
  async profileTest(p) {const profile=profiles.find(p.id),key=profiles.key(p.id);if(!key)throw new Error('Hồ sơ chưa có PAT.');return snowflake.testSnowflakeConnection(key,snowflake.connectionConfig(profile),p.model||'claude-sonnet-4-5',testing?process.env.ATELIER_TEST_API:undefined);},
  state: () => state(),
  async usage(p={}){const scope=usageScope(p);const data=await usageService.get({...scope,sessions:store.state.sessions,refresh:p.refresh===true,testBaseURL:testing?process.env.ATELIER_TEST_API:undefined});return {...data,profileId:scope.profileId,accountName:scope.accountName};},
  async usageOpen(p={}){const {config}=usageScope(p);if(config.provider===localCodingModule.localCodingProvider)return;await shell.openExternal(freeApiModule.isChatCompletionsApi(config.provider)?freeApiModule.chatCompletionsSpec(config.provider).site:config.provider==='databricks'?config.databricksHost:config.provider==='snowflake'?snowflake.snowflakeHost(config.snowflakeHost):'https://platform.claude.com/settings/billing');},
  async gatewayStart(){const result=await startGateway();store.state.settings.localGatewayEnabled=true;store.save();return result;},
  async gatewayStop(){await gateway?.stop();store.state.settings.localGatewayEnabled=false;store.save();return state();},
  async claudeCodeOpen(p){
    let executable=path.join(app.getPath('home'),'.local','bin','claude.exe');
    if(!fs.existsSync(executable)){
      const runtime=distributionRuntime.runtimePaths(),prefix=path.join(store.dir,'tool-cache','claude-code');
      executable=path.join(prefix,'node_modules','.bin','claude.cmd');
      if(!runtime.node)throw new Error('Chưa tìm thấy Claude Code. Cài Claude Code chính thức trước khi mở.');
      if(!fs.existsSync(executable)){
        const env={...process.env};for(const name of ['ANTHROPIC_API_KEY','ANTHROPIC_AUTH_TOKEN','CLAUDE_CODE_OAUTH_TOKEN','SNOWFLAKE_PAT'])delete env[name];
        await new Promise((resolve,reject)=>{
          const child=spawn(runtime.node,[path.join(path.dirname(runtime.node),'node_modules/npm/bin/npm-cli.js'),'install','--prefix',prefix,'--no-audit','--no-fund','@anthropic-ai/claude-code@2.1.318'],{env,windowsHide:true,stdio:['ignore','pipe','pipe']});let output='';
          const timer=setTimeout(()=>{if(child.pid)spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});},180000);
          child.stdout.on('data',b=>output=(output+b.toString()).slice(-1200));child.stderr.on('data',b=>output=(output+b.toString()).slice(-1200));child.on('error',error=>{clearTimeout(timer);reject(error);});child.on('close',code=>{clearTimeout(timer);code===0?resolve():reject(new Error('Không tải được Claude Code chính thức. Kiểm tra mạng rồi thử lại. '+output));});
        });
      }
    }
    const cwd=p.id?ensureFolder(store.session(p.id)):store.state.settings.workspaceRoot;
    if(!cwd)throw new Error('Chọn thư mục cho phiên Work / Code trước.');
    fs.mkdirSync(cwd,{recursive:true});
    const selectedGateway=await gatewayForSession(p.id?store.session(p.id):null);
    const profile=path.join(store.dir,'claude-code-profile',p.id?store.session(p.id).snowflakeProfileId||'legacy':'legacy');fs.mkdirSync(profile,{recursive:true});
    const selected=p.id?store.session(p.id):store.state.settings;
    const profileOptions=runtimeModule.responseProfile(selected.effort,selected.speed||store.state.settings.speed,store.state.settings.maxTokens);
    const permission=selected.permissionMode||store.state.settings.permissionMode;
    const settings={env:{ENABLE_TOOL_SEARCH:'false',CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS:'1'},model:selected.model||store.state.settings.model,effortLevel:profileOptions.effort,permissions:{defaultMode:permission},skipDangerousModePermissionPrompt:permission==='bypassPermissions'};
    fs.writeFileSync(path.join(profile,'settings.json'),JSON.stringify(settings,null,2));
    const mcpEnv={};const mcpConfig={mcpServers:Object.fromEntries(Object.entries(mcp.private()).filter(([,c])=>c.enabled!==false).map(([name,c])=>{const {enabled,...config}=c;for(const field of ['env','headers'])if(c[field])config[field]=Object.fromEntries(Object.entries(c[field]).map(([key,value],index)=>{const variable='ATELIER_MCP_'+Buffer.from(name).toString('hex')+'_'+field+'_'+index;mcpEnv[variable]=value;return[key,'${'+variable+'}'];}));return[name,config];}))};
    fs.writeFileSync(path.join(profile,'atelier-mcp.json'),JSON.stringify(mcpConfig,null,2),{mode:0o600});
    const env={...process.env,...mcpEnv,CLAUDE_CONFIG_DIR:profile,ANTHROPIC_BASE_URL:selectedGateway.instance.status().baseURL,ANTHROPIC_AUTH_TOKEN:selectedGateway.instance.token,ENABLE_TOOL_SEARCH:'false',CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS:'1',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1'};
    for(const k of ['ANTHROPIC_API_KEY','CLAUDE_CODE_OAUTH_TOKEN','CLAUDE_CODE_USE_BEDROCK','CLAUDE_CODE_USE_VERTEX','CLAUDE_CODE_USE_FOUNDRY','ANTHROPIC_CUSTOM_HEADERS','ANTHROPIC_DEFAULT_HAIKU_MODEL','ANTHROPIC_DEFAULT_SONNET_MODEL','ANTHROPIC_DEFAULT_OPUS_MODEL'])delete env[k];
    // The credential is inherited through the process environment, never written to a script or command line.
    const command="$Host.UI.RawUI.WindowTitle='Claude Code via Atelier'; & '"+executable.replaceAll("'","''")+"' --model '"+(selected.model||store.state.settings.model).replaceAll("'","''")+"' --effort '"+profileOptions.effort+"' --permission-mode '"+permission+"' --mcp-config '"+path.join(profile,'atelier-mcp.json').replaceAll("'","''")+"'";
    // Start-Process gives the interactive CLI real console handles. Direct spawning
    // with ignored stdio can exit before opening a usable terminal on Windows.
    const encoded=Buffer.from(command,'utf16le').toString('base64');
    const launcher="$ErrorActionPreference='Stop'; $p=Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoLogo','-NoProfile','-NoExit','-EncodedCommand','"+encoded+"') -WorkingDirectory '"+cwd.replaceAll("'","''")+"' -WindowStyle Normal -PassThru; $p.Id";
    const child=spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(launcher,'utf16le').toString('base64')],{cwd,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
    let output='',errors='';child.stdout.on('data',b=>{output+=b;});child.stderr.on('data',b=>{errors+=b;});
    const pid=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',code=>code===0&&Number(output.trim())?resolve(Number(output.trim())):reject(new Error('Không mở được terminal Claude Code. '+errors.slice(0,500))));});
    return {ok:true,baseURL:selectedGateway.instance.status().baseURL,folder:cwd,pid};
  },
  async settingsSave(p) {
    const z=await zod();
    const validated=z.object({model:z.string().min(1).max(150),effort:z.enum(['low','medium','high','xhigh','max']),maxTokens:z.number().int().min(1024).max(128000),maxSteps:z.number().int().min(1).max(100),theme:z.enum(['light','dark','system']),system:z.string().max(50000),webSearch:z.boolean(),userName:z.string().min(1).max(50),mcpServers:z.record(z.string().max(50),z.object({command:z.string().max(500).optional(),args:z.array(z.string().max(3000)).max(30).optional(),url:z.string().url().refine(s=>s.startsWith('https://')||s.startsWith('http://localhost')||s.startsWith('http://127.0.0.1')).optional(),enabled:z.boolean().optional()}).refine(c=>!!c.command!==!!c.url,'Chọn command hoặc URL, không đồng thời.'))});
    const config = snowflake.connectionConfig({...store.state.settings,...p});
    if(config.provider==='snowflake'&&p.snowflakeProfileId&&p.snowflakeProfileId!==store.state.settings.snowflakeProfileId){profiles.select(p.snowflakeProfileId);Object.assign(config,profiles.config());}
    if (Object.keys(config).some(k=>config[k]!==store.state.settings[k])) requireConnectionIdle();
    const next=validated.parse(p);
    if(freeApiModule.isAuthenticatedChatApi(config.provider)){
      const spec=freeApiModule.chatCompletionsSpec(config.provider);
      if(next.model!==spec.models[0].id)throw new Error('Kết nối này được cấu hình cho '+spec.models[0].display_name+'.');
      if(!getKey(config))throw new Error('Hãy lưu API key trước khi đặt model mặc định.');
    }
    const options=z.object({workspaceRoot:z.string().transform(runtimeModule.rootFolder),autoFolders:z.boolean(),permissionMode:z.enum(['default','acceptEdits','bypassPermissions','plan']),speed:z.enum(['standard','fast']),allowAppLaunch:z.boolean(),preferBackground:z.boolean(),startAtLogin:z.boolean(),runInBackground:z.boolean()}).parse({...runtimeModule.runtimeDefaults,...store.state.settings,...p});
    const providerChanged=config.provider!==store.state.settings.provider;
    applyConnection(config);
    store.state.settings={...store.state.settings,...next,...config,...options};applyStartup();browser.background=options.preferBackground;
    if(providerChanged&&config.provider!=='anthropic')store.state.settings.webSearch=false;
    if(config.provider==='snowflake'&&!store.state.models.some(m=>m.id===store.state.settings.model))store.state.models.push({id:store.state.settings.model,display_name:store.state.settings.model});
    store.save(); send({type:'state'}); return state();
  },
  async workspaceRootChoose(){const folder=await pickFolder();if(folder){store.state.settings.workspaceRoot=runtimeModule.rootFolder(folder);store.save();}return state();},
  async mcpSave(p){mcp.put(p.name,p.config);syncMcp();return state();},
  async mcpRemove(p){mcp.remove(p.name);syncMcp();return state();},
  async mcpImport(){const imported=mcp.importClaude(app.getPath('home'));syncMcp();return{imported,state:state()};},
  async mcpTest(p){const cwd=p.id?ensureFolder(store.session(p.id)):store.state.settings.workspaceRoot;fs.mkdirSync(cwd,{recursive:true});const result=await mcp.test(p.name,cwd);send({type:'state'});return result;},
  modelCapabilities(p={}){
    const session=p.id?store.session(p.id):null,config=session?profiles.config(session):store.state.settings;
    const provider=session?.provider||p.provider||config.provider;
    const transport=provider==='snowflake'?(p.transport||session?.transportUsed||config.snowflakeTransport||'auto'):'native';
    return capabilities.getModelCapabilities({model:p.model||session?.model||store.state.settings.model,mode:session?.mode||p.mode||'chat',provider,transport,effort:p.effort||session?.effort||store.state.settings.effort,maxTokens:p.maxTokens??store.state.settings.maxTokens});
  },
  async contextStatus(p={}){
    const s=p.id?store.session(p.id):{...store.state.settings,mode:['chat','work','code'].includes(p.mode)?p.mode:'chat',apiMessages:[]};
    const draft=bounded(p.draft||'',250000),items=Array.isArray(p.attachments)?p.attachments.slice(0,30):[];
    const attachments=await Promise.all(items.map(item=>attachmentRegistry.get(item.id)));
    return engine.contextStatus(s,{draft,attachments});
  },
  async previewState(p){return runtime.state(p.id);},
  async previewStart(p){const s=store.session(p.id);ensureFolder(s);return p.command?runtime.start(s,p):runtime.staticPreview(s,p.entry||'index.html');},
  async previewStop(p){await runtime.stop(p.id);return null;},
  async sessionWorkspace(p){return ensureFolder(store.session(p.id));},
  quit(){if(engine.runs.size)throw new Error('Còn tác vụ đang chạy.');quitting=true;app.quit();},
  async apiAccountRemove(p){
    requireConnectionIdle();const c=modelData().connections.find(c=>c.id===p.connectionId);if(!c)throw new Error('Không tìm thấy tài khoản API.');
    const choice=await dialog.showMessageBox(window,{type:'warning',title:'Xóa tài khoản API',message:'Xóa '+c.name+' khỏi Atelier?',detail:'Khóa và hồ sơ lưu trên máy sẽ bị xóa. Lịch sử chat được giữ lại; bạn cần chọn tài khoản khác để chạy tiếp. Lịch chạy liên quan sẽ được tắt. Tài khoản và số dư trên nhà cung cấp không bị thay đổi.',buttons:['Hủy','Xóa tài khoản'],defaultId:0,cancelId:0,noLink:true});
    if(choice.response!==1)return {canceled:true};requireConnectionIdle();
    if(!freeApiModule.isAuthenticatedChatApi(c.provider)&&!freeApiModule.isFreeApi(c.provider)&&gateway){await gateway.stop();gateway=null;store.state.settings.localGatewayEnabled=false;}if(c.profileId&&accountGateways.has(c.profileId)){await accountGateways.get(c.profileId).stop();accountGateways.delete(c.profileId);}
    const {removeApiAccount}=await import('./api-account-removal.mjs');removeApiAccount({store,connection:c});send({type:'state'});return {state:state()};
  },
  async connectionSave(p) {
    requireConnectionIdle();
    const config=snowflake.connectionConfig({...store.state.settings,...p.connection});
    if(freeApiModule.isAuthenticatedChatApi(config.provider)){
      const key=snowflake.validateCredential(p.key,config.provider);
      const result=await testAuthenticatedChatApi(config.provider,key,config.alibabaWorkspaceId);
      requireConnectionIdle();
      saveCredential(key,config);
      store.state.hiddenApiConnections=(store.state.hiddenApiConnections||[]).filter(id=>id!==config.provider);
      store.save();send({type:'state'});
      return {...state(),connectionResult:result};
    }
    if(p.model && config.provider==='snowflake' && !/^claude-[a-z0-9.-]+$/.test(p.model))throw new Error('Model Snowflake phải là ID Claude hợp lệ.');
    if(config.provider==='snowflake'){
      const current=store.state.settings.snowflakeProfileId;
      const id=current&&profiles.find(current).snowflakeHost===config.snowflakeHost?current:undefined;
      const profile=profiles.put({id,connection:config,key:p.key});profiles.select(profile.id);
    }else if(p.key?.trim())saveCredential(p.key,config);
    store.state.hiddenApiConnections=(store.state.hiddenApiConnections||[]).filter(id=>config.provider==='snowflake'?!id.startsWith('snowflake:'):!id.startsWith(config.provider));
    applyConnection(config);
    if(p.model && config.provider==='snowflake') {
      if(!/^claude-[a-z0-9.-]+$/.test(p.model))throw new Error('Model Snowflake phải là ID Claude hợp lệ.');
      store.state.settings.model=p.model;
      if(!store.state.models.some(m=>m.id===p.model))store.state.models.push({id:p.model,display_name:p.model});
    }
    store.save();return state();
  },
  async keySave(p) {
    requireConnectionIdle();
    saveCredential(p.key,snowflake.connectionConfig(store.state.settings));
    return {hasKey:true};
  },
  keyRemove(p={}) { requireConnectionIdle();const provider=freeApiModule.isAuthenticatedChatApi(p.provider)?p.provider:store.state.settings.provider;if(freeApiModule.isFreeApi(provider))throw new Error('API miễn phí không có khóa để xóa. Dùng Xóa kết nối.');if(provider==='snowflake'&&store.state.settings.snowflakeProfileId){profiles.removeKey(store.state.settings.snowflakeProfileId);return {hasKey:false};}const credential=credentialPath(provider);for(const file of [credential,credential+'.bak',credential+'.tmp'])if(fs.existsSync(file))fs.unlinkSync(file); return {hasKey:false}; },
  async connectionTest(p={}) {
    requireConnectionIdle();
    const provider=p.provider||store.state.settings.provider;
    if(freeApiModule.isAuthenticatedChatApi(provider)){
      const workspaceId=provider===alibaba.alibabaProvider?alibaba.alibabaWorkspaceId(p.alibabaWorkspaceId||store.state.settings.alibabaWorkspaceId):undefined;
      return testAuthenticatedChatApi(provider,getKey({provider,alibabaWorkspaceId:workspaceId}),workspaceId);
    }
    const key=getKey(); if(!key) throw new Error('Chưa có API key.');
    if(freeApiModule.isFreeApi(store.state.settings.provider))return handlers.freeApiTest({provider:store.state.settings.provider});
    if(store.state.settings.provider==='snowflake') {
      const config=snowflake.connectionConfig(store.state.settings);
      return snowflake.testSnowflakeConnection(key,config,store.state.settings.model,testing?process.env.ATELIER_TEST_API:undefined);
    }
    if(store.state.settings.provider==='databricks'){const client=databricksClient(key,store.state.settings);await client.messages.stream({model:store.state.settings.model,system:'Reply only OK',messages:[{role:'user',content:'Reply only OK'}],max_tokens:1024}).finalMessage();return {ok:true,count:1,message:'Đã kiểm tra thành công model '+store.state.settings.model+'. Danh sách 8 model là cấu hình ban đầu; quyền truy cập từng model cần được kiểm tra riêng.'};}
    const client=engineModule.clientFor(key,testing?process.env.ATELIER_TEST_API:undefined);
    try { const list=await client.models.list({limit:100}); store.state.models=list.data;store.state.modelCatalogCache||={};store.state.modelCatalogCache.anthropic={models:list.data.map(m=>({id:m.id,display_name:m.display_name})),source:'api',updatedAt:Date.now()}; store.save(); return {ok:true,count:list.data.length}; }
    catch(e) { throw new Error(engineModule.friendlyError(e)); }
  },
  sessionCreate(p={}) { if(!['chat','work','code'].includes(p.mode || 'chat')) throw new Error('Chế độ không hợp lệ.');const s=store.createSession(p.mode||'chat',p.projectId||'');if(s.folder)runtime.watch(s);return s; },
  sessionUpdate(p) {
    const s=store.session(p.id);if(Object.keys(p).some(k=>!['id','permissionMode'].includes(k)))requireIdle(s);
    if(p.connectionId!==undefined){const all=modelData();const choices=all.catalog.filter(m=>m.connectionId===p.connectionId&&!m.disabledReason);const choice=choices.find(m=>m.id===s.model)||choices[0];if(!choice)throw new Error('Kết nối chưa có model/khóa khả dụng.');modelCatalogModule.selectCatalogModel({state:store.state,...all,key:choice.key,session:s});}
    if(p.permissionMode!==undefined){if(!['default','acceptEdits','bypassPermissions','plan'].includes(p.permissionMode))throw new Error('Quyền thực thi không hợp lệ.');s.permissionMode=p.permissionMode;for(const a of engine.pending().filter(a=>a.sessionId===s.id))if(runtimeModule.approvalDecision(s,a,store.state.settings)==='allow')engine.resolve(a.id,true);}
    if(p.snowflakeProfileId!==undefined){const profile=profiles.find(p.snowflakeProfileId);s.snowflakeProfileId=profile.id;s.provider='snowflake';s.snowflakeHost=profile.snowflakeHost;delete s.transportUsed;delete s.connectionNote;}
    if(p.speed!==undefined){if(!['standard','fast'].includes(p.speed))throw new Error('Speed không hợp lệ.');s.speed=p.speed;}
    if(p.mode!==undefined){if(!['chat','work','code'].includes(p.mode))throw new Error('Chế độ không hợp lệ.');s.mode=p.mode;if(s.mode!=='chat')ensureFolder(s);}
    if(p.composerTool!==undefined){if(p.composerTool!==''&&!composerFeatures.composerPresets.some(item=>item.id===p.composerTool))throw new Error('Công cụ soạn thảo không hợp lệ.');s.composerTool=p.composerTool;}
    if(p.goal!==undefined){if(p.goal===null)delete s.goal;else{if(typeof p.goal.objective!=='string'||!p.goal.objective.trim()||p.goal.objective.length>10000||!['active','done'].includes(p.goal.status))throw new Error('Mục tiêu không hợp lệ.');s.goal={objective:p.goal.objective.trim(),status:p.goal.status,createdAt:s.goal?.createdAt||Date.now(),updatedAt:Date.now()};}}
    if(p.title!==undefined)s.title=bounded(p.title,150).trim()||'Không có tiêu đề';
    for(const key of ['pinned','archived']) if(typeof p[key]==='boolean')s[key]=p[key];
    if(p.model!==undefined)s.model=bounded(p.model,150);
    if(p.effort!==undefined){if(!['low','medium','high','xhigh','max'].includes(p.effort))throw new Error('Mức suy nghĩ không hợp lệ.');s.effort=p.effort;}
    store.save(); send({type:'state'}); return state();
  },
  async folderChoose(p) { const s=store.session(p.id); requireIdle(s); const folder=await pickFolder();if(folder)s.folder=folder;store.save();return s.folder; },
  sessionMove(p){chatOrganization.moveChat(store,p,id=>engine.runs.has(id));send({type:'state'});return state();},
  async sessionDelete(p){
    chatOrganization.checkDeleteChat(store,p.id,id=>engine.runs.has(id));
    await runtime.stop(p.id);runtime.unwatch(p.id);
    chatOrganization.deleteChat(store,p.id,id=>engine.runs.has(id));terminalJobs.delete(p.id);
    send({type:'state'});return state();
  },
  projectDelete(p){const result=chatOrganization.deleteProject(store,p.id,id=>engine.runs.has(id));send({type:'state'});return result;},
  projectStar(p){const project=store.state.projects.find(x=>x.id===p.id);if(!project)throw new Error('Không tìm thấy dự án.');if(typeof p.starred!=='boolean')throw new Error('Trạng thái ghim không hợp lệ.');project.starred=p.starred;store.save();send({type:'state'});return state();},
  async projectSave(p) {
    let item=store.state.projects.find(x=>x.id===p.id);
    if(!item){const id=core.uid();const folder=runtimeModule.allocateFolder(store.state.settings,id,bounded(p.name||'project',100));item={id,folder,starred:true,createdAt:Date.now()};store.state.projects.push(item);}
    item.name=bounded(p.name,100).trim()||path.basename(item.folder);item.instructions=bounded(p.instructions||'',30000);item.updatedAt=Date.now();store.save();send({type:'state'});return item;
  },
  async attachmentsChoose(p={}) {
    const result=await dialog.showOpenDialog(window,{title:p.folder?'Đính kèm thư mục':'Đính kèm file',properties:p.folder?['openDirectory','multiSelections']:['openFile','multiSelections'],filters:p.folder?undefined:[{name:'Tất cả file',extensions:['*']}]});
    return result.canceled?{attachments:[],errors:[]}:readAttachments(result.filePaths);
  },
  async attachmentsDrop(p) {return readAttachments(p.paths);},
  async attachmentsBuffers(p) {return attachmentRegistry.ingest({buffers:p.files});},
  async attachmentOpen(p) {return attachmentRegistry.open(p.id,file=>shell.openPath(file));},
  async run(p) {
    const z=await zod();const checked=z.object({id:z.string().uuid(),prompt:z.string().max(250000),attachments:z.array(z.object({id:z.string().uuid(),name:z.string().max(500),kind:z.enum(['image','pdf','text']),size:z.number().max(200*1024*1024)})).max(30),retry:z.boolean().optional()}).parse(p);
    if(!getKey(store.session(p.id)))throw new Error('Chưa có API key cho phiên này. Mở Cài đặt → Kết nối để thiết lập.');
    if(engine.runs.has(p.id))throw new Error('Phiên này đang chạy.');
    const s=store.session(p.id);if(s.mode!=='chat'&&!ensureFolder(s))throw new Error('Chọn thư mục làm việc trước.');
    const prepared=await attachmentRegistry.prepare(checked.attachments,s,{ensureFolder:async session=>{if(!session.folder){session.folder=runtimeModule.allocateFolder(store.state.settings,session.id,session.mode);runtime.watch(session);store.save();}},scopedPath:tools.scopedPath});
    engine.validateRun(p.id,prepared);
    engine.run(p.id,p.prompt,prepared,p.retry).catch(e=>send({type:'fatal',sessionId:p.id,error:e.message}));
    return {started:true};
  },
  cancel(p) { engine.cancel(p.id);return true; },
  approval(p) { if(typeof p.allowed!=='boolean')throw new Error('Quyết định không hợp lệ.');engine.resolve(p.id,p.allowed);return true; },
  async files(p) { const s=store.session(p.id);if(!s.folder)return [];runtime.watch(s);return tools.walk(s.folder,p.path||'.',true,1000); },
  async fileRead(p) {
    const s=store.session(p.id);const file=await tools.scopedPath(s.folder,p.path);
    if((await fs.promises.stat(file)).size>25*1024*1024)throw new Error('File quá lớn để xem trong trình soạn thảo.');
    return {path:p.path,text:(await tools.extractText(file)).slice(0,500000),editable:!(/\.(?:docx|xlsx|pptx|pdf)$/i.test(file))};
  },
  async fileSave(p) {
    const s=store.session(p.id);requireIdle(s);const file=await tools.scopedPath(s.folder,p.path,true);
    if(/\.(?:docx|xlsx|pptx|pdf|png|jpg|jpeg|gif|webp)$/i.test(file))throw new Error('Trình soạn thảo này chỉ lưu file văn bản. Mở tài liệu bằng ứng dụng phù hợp.');
    return tools.backupWrite(store,s,file,Buffer.from(bounded(p.text,500000)));
  },
  async fileOpen(p) {
    const s=store.session(p.id);const file=await tools.scopedPath(s.folder,p.path);
    if(/\.(?:exe|bat|cmd|ps1|vbs|msi|lnk|scr|com)$/i.test(file)) {shell.showItemInFolder(file);return;}
    return shell.openPath(file);
  },
  async artifactPreview(p){return artifacts.inspectArtifact(store.session(p.id),p.fileId);},
  async artifactLink(p){return artifacts.artifactForLink(store.session(p.id),p.href);},
  async artifactOpen(p){const {file,record}=await artifacts.artifactPath(store.session(p.id),p.fileId);if(!['xlsx','docx','pptx','pdf','txt','md','csv','png','jpg','jpeg','gif','webp'].includes(record.format)){shell.showItemInFolder(file);return;}const error=await shell.openPath(file);if(error){const portable=distributionRuntime.runtimePaths().libreoffice;if(!portable||!['xlsx','docx','pptx'].includes(record.format))throw new Error(error);await new Promise((resolve,reject)=>{const child=spawn(portable,[file],{detached:true,stdio:'ignore',windowsHide:false});child.once('error',reject);child.once('spawn',()=>{child.unref();resolve();});});}return{opened:true};},
  async artifactReveal(p){const {file}=await artifacts.artifactPath(store.session(p.id),p.fileId);shell.showItemInFolder(file);return{revealed:true};},
  async artifactExport(p){const {file,record}=await artifacts.artifactPath(store.session(p.id),p.fileId);const chosen=await dialog.showSaveDialog(window,{title:'Lưu bản sao',defaultPath:record.name});if(chosen.canceled)return{canceled:true};if(path.resolve(chosen.filePath)!==path.resolve(file))await fs.promises.copyFile(file,chosen.filePath);return{saved:true,path:chosen.filePath};},
  async folderOpen(p) {const s=store.session(p.id);if(s.folder)return shell.openPath(await tools.scopedPath(s.folder,'.'));},
  async revisionRestore(p) {
    const s=store.session(p.id);requireIdle(s);const r=s.revisions.find(x=>x.id===p.revisionId);if(!r||!r.existed)throw new Error('Bản này tạo file mới, không có nội dung cũ để phục hồi.');
    if(r.folder&&r.folder!==s.folder)throw new Error('Chọn lại thư mục gốc của thay đổi trước khi phục hồi.');
    const answer=await dialog.showMessageBox(window,{type:'question',message:`Phục hồi phiên bản trước của ${r.path}?`,buttons:['Hủy','Phục hồi'],defaultId:0,cancelId:0});
    if(answer.response!==1)return false;
    const file=await tools.scopedPath(s.folder,r.path,true);const original=fs.readFileSync(path.join(store.dir,'revisions',r.id));
    await tools.backupWrite(store,s,file,original);return true;
  },
  terminalStatus(p){return terminalJobs.get(store.session(p.id).id)||{running:false};},
  async terminal(p) {
    const s=store.session(p.id);if(engine.runs.has(s.id))throw new Error('Dừng agent trước khi dùng terminal thủ công.');
    const cwd=await tools.scopedPath(s.folder,'.');const controller=new AbortController();engine.runs.set(s.id,controller);
    terminalJobs.set(s.id,{running:true,command:p.command});send({type:'terminal-state',sessionId:s.id});
    try{send({type:'terminal',sessionId:s.id,text:'\n❯ '+bounded(p.command,10000)+'\n'});const result=await tools.runCommand(p.command,cwd,controller.signal,120,text=>send({type:'terminal',sessionId:s.id,text}));send({type:'terminal',sessionId:s.id,text:'\n[exit '+result.exitCode+(result.interrupted?' · đã dừng':'')+']\n'});terminalJobs.set(s.id,{running:false,...result});return result;}
    catch(error){terminalJobs.set(s.id,{running:false,error:error.message});throw error;}
    finally{engine.runs.delete(s.id);send({type:'terminal-state',sessionId:s.id});send({type:'complete',sessionId:s.id});}
  },
  sessionFork(p) {
    const source=store.session(p.id);const index=source.messages.findIndex(m=>m.id===p.messageId);if(index<0)throw new Error('Không tìm thấy tin nhắn.');
    const target=store.createSession(source.mode,source.projectId);target.folder=source.folder;target.artifacts=structuredClone(source.artifacts||[]);target.title=source.title+' · nhánh';target.model=source.model;target.effort=source.effort;target.speed=source.speed||store.state.settings.speed;target.permissionMode=source.permissionMode||store.state.settings.permissionMode;target.databricksHost=source.databricksHost;target.provider=source.provider||'anthropic';target.snowflakeHost=source.snowflakeHost||'';target.snowflakeProfileId=source.snowflakeProfileId;target.composerTool=source.composerTool;if(source.goal)target.goal=structuredClone(source.goal);
    const upto=source.messages[index];const apiEnd=upto.role==='user'?upto.apiIndex:source.apiMessages.length;
    target.apiMessages=structuredClone(source.apiMessages.slice(0,apiEnd));target.messages=structuredClone(source.messages.slice(0,upto.role==='user'?index:index+1));store.save();return target;
  },
  async exportSession(p) {
    const s=store.session(p.id);const format=p.format==='json'?'json':'md';
    const r=await dialog.showSaveDialog(window,{defaultPath:s.title.replace(/[<>:"/\\|?*]/g,'_')+'.'+format,filters:[{name:format,extensions:[format]}]});
    if(r.canceled)return false;
    const text=format==='json'?JSON.stringify({version:1,session:{...s,sqlPending:undefined,lastSQL:undefined}},null,2):`# ${s.title}\n\n`+s.messages.map(m=>`## ${m.role==='user'?'Bạn':'Atelier'}\n\n${m.text}\n`).join('\n');
    fs.writeFileSync(r.filePath,text);return true;
  },
  async importSession() {
    const r=await dialog.showOpenDialog(window,{filters:[{name:'Atelier session',extensions:['json']}],properties:['openFile']});if(r.canceled)return null;
    const file=r.filePaths[0];if(fs.statSync(file).size>60*1024*1024)throw new Error('File vượt 60 MB.');
    const data=JSON.parse(fs.readFileSync(file,'utf8'));const z=await zod();
    const s=z.object({title:z.string().max(150),mode:z.enum(['chat','work','code']),messages:z.array(z.object({id:z.string(),role:z.enum(['user','assistant']),text:z.string(),time:z.number()}).passthrough()),apiMessages:z.array(z.object({role:z.enum(['user','assistant']),content:z.union([z.string(),z.array(z.any())])}))}).passthrough().parse(data.session);
    // Imported content never grants filesystem access, starts commands, or restores approvals.
    const target={...s,id:core.uid(),provider:['snowflake','databricks',localCodingModule.localCodingProvider].includes(s.provider)?s.provider:'anthropic',snowflakeHost:s.provider==='snowflake'?snowflake.snowflakeHost(s.snowflakeHost):'',folder:'',projectId:'',permissionMode:store.state.settings.permissionMode,speed:store.state.settings.speed,status:'idle',artifacts:[],revisions:[],todos:[],error:'',pinned:false,archived:false,usage:{input:0,output:0},createdAt:Date.now(),updatedAt:Date.now()};
    delete target.sqlPending;delete target.lastSQL;
    target.messages=target.messages.map(({files,...message})=>message);store.state.sessions.unshift(target);store.save();return target;
  },
  scheduleSave(p) {
    const z=engine.z;const s=store.session(p.sessionId);
    if(!['daily','hourly','once'].includes(p.cadence)||!Number.isFinite(p.nextRun)||p.nextRun<Date.now()-60000)throw new Error('Lịch chạy không hợp lệ.');
    const item={id:core.uid(),sessionId:s.id,prompt:bounded(p.prompt,50000),cadence:p.cadence,nextRun:p.nextRun,enabled:true,running:false};
    if(!item.prompt.trim())throw new Error('Cần yêu cầu cho tác vụ.');store.state.schedules.push(item);store.save();return item;
  },
  scheduleToggle(p) {const s=store.state.schedules.find(x=>x.id===p.id);if(!s)throw new Error('Không tìm thấy lịch.');s.enabled=!!p.enabled;if(s.enabled&&s.nextRun<Date.now())s.nextRun=Date.now()+60000;store.save();return state();},
  async external(p) {const url=new URL(p.url);if(!['https:','http:'].includes(url.protocol))throw new Error('Liên kết không hợp lệ.');await shell.openExternal(url.href);},
  async dataOpen() {await shell.openPath(store.dir);},
};
let engineModule,composerFeatures;
app.whenReady().then(async()=>{
  distributionRuntime.bootstrapRuntime();
  capabilities=await import('./model-capabilities.mjs');quality=await import('./artifact-quality.mjs');chatOrganization=await import('./chat-organization.mjs');
  core=await import('./store.mjs');tools=await import('./tools.mjs');engineModule=await import('./engine.mjs');composerFeatures=await import('./composer-features.mjs');snowflake=await import('./snowflake.mjs');
  gatewayModule=await import('./gateway.mjs');
  artifacts=await import('./artifacts.mjs');
  usageService=new (await import('./usage.mjs')).UsageService();
  localCodingModule=await import('./local-coding.mjs');
  const localDirectory=app.isPackaged?path.resolve(process.resourcesPath,'..','..','LocalCoding'):process.env.ATELIER_LOCAL_CODING_DIR;
  try{localCodingModule.configureLocalCoding(localDirectory);}catch(error){console.warn(error.message);}
  nvidia=await import('./nvidia.mjs');alibaba=await import('./alibaba.mjs');freeApiModule=await import('./free-apis.mjs');({databricksModels,databricksClient}=await import('./databricks.mjs'));modelCatalogModule=await import('./model-catalog.mjs');
  runtimeModule=await import('./workspace-runtime.mjs');const {MCPRegistry}=await import('./mcp-registry.mjs');
  const freshProfile=!['workspace.json','workspace.json.bak','workspace.json.tmp'].some(name=>fs.existsSync(path.join(app.getPath('userData'),name)));
  const newTestProfile=testing&&freshProfile;
  store=new core.Store(app.getPath('userData'));if(!testing&&!Array.isArray(store.state.freeApiConnections)){store.state.freeApiConnections=['pollinations','llm7'];store.save();}credentialFile=path.join(store.dir,'api-key.enc');
  const attachmentModule=await import('./attachments.mjs');const {AttachmentRegistry}=attachmentModule;attachmentRegistry=new AttachmentRegistry({dir:store.dir,extractText:tools.extractText,onProgress:progress=>send({type:'attachment-progress',...progress})});
  const {SnowflakeProfiles}=await import('./snowflake-profiles.mjs');
  profiles=new SnowflakeProfiles({store,encrypt:text=>{if(!safeStorage.isEncryptionAvailable())throw new Error('Windows không cung cấp mã hóa.');return safeStorage.encryptString(text);},decrypt:b=>safeStorage.decryptString(b)});profiles.migrate();
  if(!testing&&store.state.settings.runtimeSetupVersion!==1){Object.assign(store.state.settings,{...runtimeModule.runtimeDefaults,runtimeSetupVersion:1});if(store.state.settings.provider==='snowflake'&&getKey())store.state.settings.localGatewayEnabled=true;store.save();}
  const distributionPreset=freshProfile?distributionRuntime.readPreset(process.resourcesPath,app.getPath('documents')):null;
  if(freshProfile){store.state.settings.workspaceRoot=path.join(app.getPath('documents'),'Atelier','Workspace');if(distributionPreset){Object.assign(store.state.settings,distributionPreset.settings);snowflake.connectionConfig(store.state.settings);if(store.state.settings.provider==='snowflake')store.state.models=snowflake.snowflakeModels;}store.save();}
  if(testing){Object.assign(store.state.settings,{startAtLogin:false,runInBackground:false});if(newTestProfile)Object.assign(store.state.settings,{autoFolders:false,permissionMode:'default',workspaceRoot:path.join(store.dir,'workspaces')});}
  mcp=new MCPRegistry({dir:store.dir,encrypt:text=>{if(!safeStorage.isEncryptionAvailable())throw new Error('Không có mã hóa Windows.');return safeStorage.encryptString(text);},decrypt:b=>safeStorage.decryptString(b),legacy:store.state.settings.mcpServers});
  const previousRuntime=store.state.settings.distributionRuntimeRoot;
  if(previousRuntime&&previousRuntime!==process.resourcesPath){const relocate=value=>typeof value==='string'&&value.toLowerCase().startsWith(path.join(previousRuntime,'runtime').toLowerCase()+path.sep)?path.join(process.resourcesPath,path.relative(previousRuntime,value)):value;for(const[name,config]of Object.entries(mcp.private())){const command=relocate(config.command),args=(config.args||[]).map(relocate);if(command!==config.command||JSON.stringify(args)!==JSON.stringify(config.args||[]))mcp.put(name,{...config,command,args});}}
  if(distributionPreset){for(const[name,server]of Object.entries(distributionPreset.servers)){const expand=value=>distributionRuntime.expandRuntime(value,process.resourcesPath,store.dir);const config={...server,args:(server.args||[]).map(expand)};if(config.command)config.command=expand(config.command);if(config.env)config.env=Object.fromEntries(Object.entries(config.env).map(([key,value])=>[key,expand(value)]));mcp.put(name,config);}}
  if(distributionRuntime.runtimePaths().root){store.state.settings.distributionRuntimeRoot=process.resourcesPath;store.save();}
  runtime=new runtimeModule.WorkspaceRuntime({emit:send});syncMcp();browser.background=store.state.settings.preferBackground;
  const qualityCheck=async({session,files,signal,sqlMode})=>{
    const reports=[];
    for(const artifact of files.slice(-10)){
      signal.throwIfAborted();const report={path:artifact.path,visualReview:'not_performed',transportCanReadImages:!sqlMode};
      try{if(/^(pptx|docx|pdf)$/.test(artifact.format))report.inspection=await quality.inspectQuality(session,artifact.path,{signal});}catch(error){report.inspectionError=error.message;}
      try{await engine.approve(session,{name:'render_artifact',input:{path:artifact.path},description:'Render sản phẩm vừa tạo để kiểm tra trước khi báo hoàn tất.'});report.render=await quality.renderQuality(session,artifact.path,{maxPages:100,signal});}catch(error){signal.throwIfAborted();report.renderError=error.message;}
      reports.push(report);
    }
    if(files.length>10)reports.push({note:'Chỉ kiểm tra tự động 10 sản phẩm cuối; các file khác cần kiểm tra riêng.',partial:true});
    return reports;
  };
  engine=new engineModule.Engine({store,getKey,qualityCheck,readAttachment:async(file,sqlMode)=>{const kind=attachmentModule.attachmentKind(file);if(['audio','video'].includes(kind)||sqlMode&&['image','pdf'].includes(kind)){if((await fs.promises.stat(file)).size>200*1024*1024)throw new Error('File vượt 200 MB.');const data=await attachmentRegistry.describe(file,kind);return {text:data.text||'[No readable content extracted.]',notes:data.notes||[],partial:true,method:'local extraction; not full visual understanding'};}return null;},getConnection:session=>profiles.config(session),emit:data=>{if(data.type==='mcp-status')mcp.statuses[data.name]=data.status;send(data);},getMcpServers:()=>mcp.private(),redactMcp:text=>mcp.redact(text),preview:runtime,launchApp:runtimeModule.launchWindowsApp,createPDF:require('./pdf.cjs').createPDF,testBaseURL:testing?process.env.ATELIER_TEST_API:undefined,browser:(name,args)=>browser.act(name,args)});
  Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'Atelier',submenu:[{label:'Cuộc trò chuyện mới',accelerator:'CmdOrCtrl+N',click:()=>send({type:'shortcut',action:'new-chat'})},{label:'Tìm kiếm',accelerator:'CmdOrCtrl+K',click:()=>send({type:'shortcut',action:'search'})}]},{label:'Edit',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]}]));
  const source=pathToFileURL(path.join(__dirname,'../dist/index.html')).href;
  async function createMainWindow(background=false){
    if(window&&!window.isDestroyed())return window;
    const created=new BrowserWindow({show:!background,width:1440,height:940,minWidth:940,minHeight:680,title:'Atelier',backgroundColor:store.state.settings.theme==='dark'?'#080b16':'#edf1fc',icon:path.join(__dirname,'../assets/atelier.ico'),autoHideMenuBar:true,webPreferences:{backgroundThrottling:false,preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
    window=created;
    created.setMenuBarVisibility(false);
    created.webContents.on('before-input-event',(event,input)=>{
      const action=shortcutAction(input);if(!action)return;
      event.preventDefault();created.webContents.send('atelier:event',{type:'shortcut',action});
    });
    created.webContents.setWindowOpenHandler(({url})=>{if(/^https?:/.test(url))shell.openExternal(url);return{action:'deny'};});
    created.webContents.on('will-navigate',(event,url)=>{if(url!==created.webContents.getURL())event.preventDefault();});
    created.webContents.session.setPermissionRequestHandler((wc,permission,callback,details)=>callback(wc===created.webContents&&permission==='media'&&details.isMainFrame===true&&details.mediaTypes?.length>0&&details.mediaTypes.every(type=>type==='audio')));
    created.webContents.session.setPermissionCheckHandler((wc,permission,_origin,details)=>wc===created.webContents&&permission==='media'&&details.isMainFrame===true&&details.requestingUrl===created.webContents.getURL()&&details.mediaType==='audio');
    created.webContents.session.webRequest.onHeadersReceived((details,callback)=>callback({responseHeaders:{...details.responseHeaders,...(details.resourceType==='mainFrame'&&details.url.startsWith('file:')?{'Content-Security-Policy':["default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self' data: blob: http://127.0.0.1:* http://localhost:*; object-src 'none'; base-uri 'none'"]}:{})}}));
    created.on('close',event=>{if(!quitting&&store.state.settings.runInBackground&&!testing){event.preventDefault();created.hide();return;}for(const id of engine.runs.keys())engine.cancel(id);browser.close();});
    created.on('closed',()=>{if(window===created)window=null;});
    if(testing&&process.env.ATELIER_DEV_URL)await created.loadURL(process.env.ATELIER_DEV_URL);else await created.loadURL(source);
    return created;
  }
  const showMain=async()=>{const current=await createMainWindow();if(current.isMinimized())current.restore();current.show();current.focus();};
  ipcMain.handle('atelier:invoke',async(event,action,payload)=>{
    if(!window||window.isDestroyed()||event.sender!==window.webContents||(event.senderFrame.url!==source&&!(testing&&event.senderFrame.url.startsWith('http://127.0.0.1:5187'))))throw new Error('Nguồn IPC không hợp lệ.');
    if(!Object.hasOwn(handlers,action))throw new Error('Thao tác không được hỗ trợ.');
    try{return await handlers[action](payload||{});}catch(error){throw new Error(mcp.redact(engineModule.friendlyError(error,payload?.id&&store.state.sessions.some(s=>s.id===payload.id)?getKey(store.session(payload.id)):getKey())));}
  });
  await createMainWindow(process.argv.includes('--background'));
  app.on('second-instance',(_event,argv)=>{if(!argv.includes('--background'))showMain().catch(e=>send({type:'fatal',error:e.message}));});
  if(!testing){tray=new Tray(nativeImage.createFromPath(path.join(__dirname,'../assets/atelier.ico')));tray.setToolTip('Atelier · đang chạy nền');tray.on('double-click',()=>showMain());tray.setContextMenu(Menu.buildFromTemplate([{label:'Mở Atelier',click:()=>showMain()},{label:'Thoát hoàn toàn',click:()=>{quitting=true;app.quit();}}]));}applyStartup();
  if(store.state.settings.localGatewayEnabled)startGateway().catch(error=>send({type:'fatal',error:error.message}));
  // Missed tasks wait for the next start; never pretend schedules run while the PC/app is off.
  dirtyTimer=setInterval(()=>{
    for(const task of store.state.schedules){
      if(!task.enabled||task.running||task.nextRun>Date.now()||engine.runs.has(task.sessionId)||!getKey(store.session(task.sessionId)))continue;
      task.running=true;task.lastRun=Date.now();task.lastError='';
      if(task.cadence==='once')task.enabled=false;else task.nextRun=Date.now()+(task.cadence==='hourly'?3600000:86400000);
      store.save();send({type:'state'});
      engine.run(task.sessionId,task.prompt).catch(e=>{task.lastError=e.message;}).finally(()=>{task.running=false;task.lastError=store.session(task.sessionId).error||task.lastError;store.save();send({type:'state'});});
    }
  },15000);
}).catch(error=>{const detail=String(error.stack||error).replace(/sk-ant-[\w-]+/g,'[đã ẩn khóa]');try{fs.writeFileSync(path.join(app.getPath('userData'),'startup-error.log'),detail);}catch{}dialog.showErrorBox('Atelier không thể khởi động',detail);app.quit();});
app.on('before-quit',event=>{quitting=true;clearInterval(dirtyTimer);if(shutdownReady)return;event.preventDefault();if(engine)for(const id of engine.runs.keys())engine.cancel(id);Promise.allSettled([localCodingModule?.stopLocalCoding(),gateway?.stop(),runtime?.close(),...[...accountGateways.values()].map(g=>g.stop())]).finally(()=>{shutdownReady=true;app.quit();});});
app.on('window-all-closed',()=>{if(quitting||!store?.state.settings.runInBackground)app.quit();});
