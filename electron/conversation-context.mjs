export const turnFocusGuidance='Conversation turn handling: answer the latest user request directly and first. Earlier turns are context, not a backlog of requests to answer again. Do not repeat an earlier topic, table, or answer unless the latest request asks for it or it is necessary to resolve a follow-up reference. Preserve relevant earlier details for follow-up questions. A change of topic does not ask for a recap. When the latest message is a tool result, finish the current user task using that result.';

// Older transport errors could leave a fully displayed answer out of apiMessages.
// Repair request context only, retaining original data and all stored API indices.
// Never synthesize tool calls, tool results, or successful execution claims.
export function requestHistory(session){
 const history=session.apiMessages||[],visible=session.messages||[],inserts=new Map();
 const users=visible.map((m,i)=>({m,i})).filter(({m})=>m.role==='user'&&Number.isInteger(m.apiIndex));
 for(let n=0;n<users.length-1;n++){
  const previous=users[n],next=users[n+1];const start=previous.m.apiIndex,end=next.m.apiIndex;
  if(start<0||end<=start||end>history.length||history[start]?.role!=='user')continue;
  const gap=history.slice(start+1,end);
  if(gap.length)continue;
  const replies=visible.slice(previous.i+1,next.i).filter(m=>m.role==='assistant');
  if(!replies.length||replies.some(m=>m.tools?.length))continue;
  const answer=replies.map(m=>m.text||'').join('\n\n').trim();
  if(answer)inserts.set(end,{role:'assistant',content:[{type:'text',text:answer}]});
 }
 if(!inserts.size)return history;
 return history.flatMap((m,index)=>inserts.has(index)?[inserts.get(index),m]:[m]);
}
