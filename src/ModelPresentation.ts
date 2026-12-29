// Presentation only: API model IDs and account selection keys remain unchanged.
const labels:Record<string,string>={
 'gpt-oss-120b':'GPT OSS 120B','gpt-oss-20b':'GPT OSS 20B',
 'qwen35-122b-a10b':'Qwen 3.5 122B · A10B','qwen3-next-80b-a3b-instruct':'Qwen 3 Next 80B · A3B',
 'llama-4-maverick':'Llama 4 Maverick','meta-llama-3-3-70b-instruct':'Llama 3.3 70B',
 'meta-llama-3-1-8b-instruct':'Llama 3.1 8B','gemma-3-12b':'Gemma 3 12B'
};
export function modelName(id:string,name?:string){return labels[id.replace(/^databricks-/,'')]||(name||id||'Chọn model').replace(/\s*·\s*(Databricks|Snowflake).*$/i,'');}
export function modelMark(id:string){return /claude/i.test(id)?'A':/gpt|^o[134]-/i.test(id)?'O':/qwen|^atelier-coder/i.test(id)?'Q':/llama/i.test(id)?'M':/gemma|gemini/i.test(id)?'G':'AI';}
