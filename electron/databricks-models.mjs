// Explicit aliases only; a different model size/family or an unknown snapshot fails closed.
// Confirmed by real workspace API responses, 2026-11-07. This is not a
// general "strip the version suffix" rule: model family and size stay exact.
const snapshots=new Map([
 ['gpt-oss-120b-080525','gpt-oss-120b'],
 ['gpt-oss-20b-080525','gpt-oss-20b'],
 ['qwen3-next-instruct-091725','qwen3-next-80b-a3b-instruct'],
 ['meta-llama-4-maverick-040225','llama-4-maverick'],
 ['meta-llama-3.3-70b-instruct-121024','meta-llama-3-3-70b-instruct'],
 ['meta-llama-3.1-8b-instruct-110524','meta-llama-3-1-8b-instruct'],
 ['gemma-3-12b-it-060225','gemma-3-12b'],
]);
const withoutProvider=value=>String(value||'').replace(/^databricks-/,'');
export function databricksModelMatches(requested,returned){
 if(!requested||!returned)return false;
 const a=withoutProvider(requested),b=withoutProvider(returned);
 return (snapshots.get(a)||a)===(snapshots.get(b)||b);
}
export function databricksEffort(model){return /^databricks-gpt-oss-(120b|20b)(-080525)?$/.test(model)?['low','medium','high']:[];}
