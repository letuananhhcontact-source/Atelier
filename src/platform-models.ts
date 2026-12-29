import type {CatalogEntry} from './ModelPicker';
const labels:Record<string,string>={snowflake:'Snowflake',databricks:'Databricks',nvidia:'NVIDIA NIM',alibaba:'Alibaba Model Studio · Singapore',anthropic:'Anthropic',pollinations:'Pollinations · Miễn phí',llm7:'LLM7 · Miễn phí','local-coding':'Atelier Local'};
export function platformModels(catalog:CatalogEntry[],connectionId?:string,currentProvider?:string){
 const platforms=new Map<string,{id:string;name:string;models:CatalogEntry[]}>();
 const models=new Map<string,CatalogEntry[]>();
 for(const entry of catalog){const key=JSON.stringify([entry.provider,entry.id]);const entries=models.get(key)||[];entries.push(entry);models.set(key,entries);}
 for(const candidates of models.values()){
  // Keep the explicitly selected account whenever it offers this model.
  const entry=candidates.find(m=>m.connectionId===connectionId)||candidates.find(m=>!m.disabledReason)||candidates[0];
  let group=platforms.get(entry.provider);if(!group){group={id:entry.provider,name:labels[entry.provider]||entry.provider,models:[]};platforms.set(entry.provider,group);}group.models.push(entry);
 }
 return [...platforms.values()].toSorted((a,b)=>Number(b.id===currentProvider)-Number(a.id===currentProvider));
}
