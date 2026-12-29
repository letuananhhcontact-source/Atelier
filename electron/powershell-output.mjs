import {StringDecoder} from 'node:string_decoder';
// Windows PowerShell serializes redirected error/progress streams as CLIXML.
// Only decode the known text records; never evaluate XML or external entities.
export function powerShellOutput(emit){
 const decoder=new StringDecoder('utf8');let buffer='',mode='unknown';
 const text=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&').replace(/_x([0-9a-f]{4})_/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
 const consume=final=>{
  if(mode==='unknown'){const t=buffer.trimStart();if(!final&&'#< CLIXML'.startsWith(t))return;mode=t.startsWith('#< CLIXML')?'xml':'text';}
  if(mode==='text'){if(buffer)emit(buffer);buffer='';return;}
  const re=/<S\b[^>]*\bS="(?:Error|Warning|Verbose|Debug|Information)"[^>]*>([\s\S]*?)<\/S>/g;let match,end=0;
  while((match=re.exec(buffer))){emit(text(match[1]));end=re.lastIndex;}
  if(end)buffer=buffer.slice(end);
  // Progress objects intentionally produce no terminal noise.
  if(final||buffer.length>2000000)buffer='';
 };
 return {write(chunk){buffer+=decoder.write(chunk);consume(false);},end(){buffer+=decoder.end();consume(true);}};
}
