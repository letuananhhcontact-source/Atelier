import fs from 'node:fs';
import path from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {SSEClientTransport} from '@modelcontextprotocol/sdk/client/sse.js';
import {cleanEnv} from './workspace-runtime.mjs';
import {replaceFileSync} from './store.mjs';

export function mcpConfig(value){
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Cấu hình MCP phải là object.');
  const out={enabled:value.enabled!==false,type:value.type|| (value.url?'http':'stdio')};
  if(value.url){const url=new URL(value.url);if(!['https:','http:'].includes(url.protocol)||(url.protocol==='http:'&&!['127.0.0.1','localhost'].includes(url.hostname))||url.username||url.password)throw new Error('MCP từ xa cần HTTPS hoặc localhost.');out.url=url.href;if(!['http','sse'].includes(out.type))throw new Error('Kiểu MCP không hợp lệ.');}
  else{if(typeof value.command!=='string'||!value.command.trim()||value.command.length>1000)throw new Error('MCP stdio cần command.');out.command=value.command;out.args=value.args||[];if(!Array.isArray(out.args)||out.args.length>100||out.args.some(x=>typeof x!=='string'||x.length>10000))throw new Error('Tham số MCP không hợp lệ.');out.type='stdio';}
  for(const key of ['env','headers'])if(value[key]!==undefined){if(!value[key]||typeof value[key]!=='object'||Array.isArray(value[key])||Object.entries(value[key]).some(([k,v])=>!k||typeof v!=='string'||v.length>16000||/[\x00\r\n]/.test(k)))throw new Error('MCP '+key+' không hợp lệ.');out[key]={...value[key]};}
  return out;
}
export async function connectMcp(name,config,cwd,signal){
  const client=new Client({name:'Atelier',version:'1.4.0'});
  const transport=config.url?(config.type==='sse'?new SSEClientTransport(new URL(config.url),{requestInit:{headers:config.headers||{},redirect:'error'}}):new StreamableHTTPClientTransport(new URL(config.url),{requestInit:{headers:config.headers||{},redirect:'error'}})):new StdioClientTransport({command:config.command,args:config.args||[],cwd,env:config.env||{},stderr:'pipe'});
  try{await client.connect(transport,{signal,timeout:20000});return client;}catch(e){await client.close().catch(()=>{});throw e;}
}
export class MCPRegistry{
  constructor({dir,encrypt,decrypt,legacy={}}){Object.assign(this,{dir,encrypt,decrypt});this.file=path.join(dir,'mcp-servers.enc');this.configs={};this.statuses={};let loaded=false,found=false;for(const f of [this.file,this.file+'.bak',this.file+'.tmp']){if(!fs.existsSync(f))continue;found=true;try{this.configs=JSON.parse(decrypt(fs.readFileSync(f)));loaded=true;break;}catch{}}if(found&&!loaded)throw new Error('Không đọc được MCP đã mã hóa. Bản cũ được giữ nguyên.');if(!loaded&&Object.keys(legacy).length){for(const[name,c]of Object.entries(legacy))this.configs[name]=mcpConfig(c);this.save();}}
  save(){const temp=this.file+'.tmp';fs.writeFileSync(temp,this.encrypt(JSON.stringify(this.configs)));if(fs.existsSync(this.file))fs.copyFileSync(this.file,this.file+'.bak');replaceFileSync(temp,this.file);}
  public(){return Object.fromEntries(Object.entries(this.configs).map(([name,c])=>[name,{...c,env:undefined,headers:undefined,envKeys:Object.keys(c.env||{}),headerKeys:Object.keys(c.headers||{}),status:this.statuses[name]||'untested'}]));}
  private(){return this.configs;}
  put(name,value){if(!/^[\w-]{1,50}$/.test(name)||['__proto__','constructor','prototype'].includes(name))throw new Error('Tên MCP dùng chữ, số, dấu gạch ngang, tối đa 50 ký tự.');const old=this.configs[name]||{};this.configs[name]=mcpConfig({...old,...value,env:value.env===undefined?old.env:value.env,headers:value.headers===undefined?old.headers:value.headers});this.statuses[name]='untested';this.save();return this.public();}
  remove(name){delete this.configs[name];delete this.statuses[name];this.save();}
  importClaude(home){
    const file=path.join(home,'.claude.json');if(!fs.existsSync(file))throw new Error('Không có cấu hình MCP Claude Code trong '+file+'.');
    const values=JSON.parse(fs.readFileSync(file,'utf8')).mcpServers||{};const imported=[];
    for(const [name,value]of Object.entries(values)){
      if(this.configs[name])continue;
      try{const next={...value,enabled:!['windows-mcp','figma','chrome-devtools'].includes(name)};
        if(name==='playwright'&&!next.args?.includes('--headless'))next.args=[...(next.args||[]),'--headless'];
        this.put(name,next);imported.push(name);
      }catch(e){this.statuses[name]='Không nhập được: '+e.message;}
    }return imported;
  }
  redact(text){let output=String(text);for(const c of Object.values(this.configs))for(const v of [...Object.values(c.env||{}),...Object.values(c.headers||{})])if(v.length>4)output=output.replaceAll(v,'[đã ẩn MCP secret]');return output;}
  async test(name,cwd){const config=this.configs[name];if(!config)throw new Error('MCP không tồn tại.');let client;try{client=await connectMcp(name,config,cwd,AbortSignal.timeout(25000));const list=await client.listTools(undefined,{timeout:15000});this.statuses[name]='ready';return{ok:true,count:list.tools.length,tools:list.tools.map(t=>({name:t.name,description:t.description?.slice(0,150)}))};}catch(e){this.statuses[name]='error';throw new Error(this.redact(e.message));}finally{await client?.close().catch(()=>{});}}
}
