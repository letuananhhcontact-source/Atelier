import type {Message,Session} from './types';
export type ConversationMessage=Message & {turn?:{parts:Message[];live:boolean;startedAt:number;approval:boolean}};
// Presentation only: retain all original messages and tool results in storage/API context.
export function conversationView(session:Session):ConversationMessage[]{
 const result:ConversationMessage[]=[];let parts:Message[]=[];let user:Message|undefined;
 const flush=(last:boolean)=>{
  const live=last&&['running','approval'].includes(session.status);
  if(!parts.length&&!live)return;
  const first=parts[0],tail=parts.at(-1);
  const final=tail&&!tail.tools?.length?tail:undefined;
  const text=!live?(final?.text||''):'';
  const records=parts.flatMap(m=>m.files||[]);
  const files=live?[]:[...new Map(records.map(f=>[f.id,f])).values()].filter(f=>session.mode!=='code'||/^(docx|xlsx|pptx|pdf|zip|png|jpg|jpeg|webp|mp3|mp4)$/i.test(f.format));
  if(!live&&!text&&!files.length){parts=[];return;}
  result.push({id:first?.id||'working-'+user?.id,role:'assistant',time:first?.time||user?.time||Date.now(),text,files,tools:[],turn:{parts:[...parts],live,startedAt:user?.time||first?.time||Date.now(),approval:session.status==='approval'}});
  parts=[];
 };
 for(const message of session.messages){if(message.role==='user'){flush(false);result.push(message);user=message;}else parts.push(message);}
 flush(true);return result;
}
