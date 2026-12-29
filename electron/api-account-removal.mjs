import {isFreeApi} from './free-apis.mjs';
import {nvidiaProvider,nvidiaCredentialFile} from './nvidia.mjs';
import {alibabaProvider,alibabaCredentialFile} from './alibaba.mjs';
import fs from 'node:fs';import path from 'node:path';
export function removeApiAccount({store,connection}){
 const c=connection,s=store.state,dir=store.dir;
 if(c&&isFreeApi(c.provider)){s.freeApiConnections=(s.freeApiConnections||[]).filter(p=>p!==c.provider);s.hiddenApiConnections=[...new Set([...(s.hiddenApiConnections||[]),c.id])];if(s.modelCatalogCache)delete s.modelCatalogCache[c.id];let affected=0;for(const chat of s.sessions)if(chat.provider===c.provider){chat.apiAccountRemoved=true;affected++;for(const task of s.schedules||[])if(task.sessionId===chat.id)task.enabled=false;}store.save();return {affectedChats:affected};}
 if(!c||!['snowflake','anthropic','databricks',nvidiaProvider,alibabaProvider].includes(c.provider))throw new Error('Tài khoản API không hợp lệ.');
 const remove=file=>{for(const suffix of ['','.bak','.tmp'])if(fs.existsSync(file+suffix))fs.unlinkSync(file+suffix);};
 const matches=x=>x.provider===c.provider&&(c.provider==='snowflake'?(c.profileId?x.snowflakeProfileId===c.profileId:!x.snowflakeProfileId&&x.snowflakeHost===c.snowflakeHost):c.provider==='databricks'?x.databricksHost===c.databricksHost:c.provider===alibabaProvider?x.alibabaWorkspaceId===c.alibabaWorkspaceId:true);
 if(c.provider==='snowflake'&&c.profileId){if(!/^[a-z0-9-]{1,80}$/i.test(c.profileId)||!s.snowflakeProfiles.some(p=>p.id===c.profileId))throw new Error('Không tìm thấy hồ sơ.');remove(path.join(dir,'snowflake-accounts',c.profileId+'.enc'));s.snowflakeProfiles=s.snowflakeProfiles.filter(p=>p.id!==c.profileId);}
 else remove(path.join(dir,c.provider===alibabaProvider?alibabaCredentialFile:c.provider===nvidiaProvider?nvidiaCredentialFile:c.provider==='anthropic'?'api-key.enc':c.provider==='databricks'?'databricks-pat.enc':'snowflake-pat.enc'));
 // Legacy keys for this same host must not resurrect a deleted profile on restart.
 if(c.provider==='snowflake'&&s.settings.snowflakeHost===c.snowflakeHost)remove(path.join(dir,'snowflake-pat.enc'));
 const wasDefault=matches(s.settings);if(c.profileId===s.settings.snowflakeProfileId)delete s.settings.snowflakeProfileId;let affected=0;
 for(const chat of s.sessions)if(matches(chat)){chat.apiAccountRemoved=true;delete chat.snowflakeProfileId;affected++;for(const task of s.schedules||[])if(task.sessionId===chat.id)task.enabled=false;}
 if(wasDefault){Object.assign(s.settings,{provider:'anthropic',model:'claude-opus-5-5',webSearch:false});delete s.settings.snowflakeProfileId;}
 if(c.provider==='snowflake'&&s.settings.snowflakeHost===c.snowflakeHost&&(wasDefault||!s.settings.snowflakeProfileId))s.settings.snowflakeHost='';
 if(c.provider==='databricks')s.settings.databricksHost='';
 s.hiddenApiConnections=[...new Set([...(s.hiddenApiConnections||[]),c.id])];
 if(s.modelCatalogCache)delete s.modelCatalogCache[c.id];
 store.save();return {affectedChats:affected};
}
