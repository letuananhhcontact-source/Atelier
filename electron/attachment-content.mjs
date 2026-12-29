export function attachmentBlocks(attachments,sqlMode=false){
  const blocks=[];
  for(const a of attachments){
    const header=`<attachment name=${JSON.stringify(a.name)}${a.workspacePath?' workspace_path='+JSON.stringify(a.workspacePath):''}>`;
    if(sqlMode&&(a.kind==='image'||a.kind==='pdf')){
      if(!a.sqlText)throw new Error('File này cần trích xuất văn bản trước khi gửi qua SQL.');
      blocks.push({type:'text',text:header+'\n'+a.sqlText+'\n</attachment>'});continue;
    }
    if(a.kind==='image')blocks.push({type:'image',source:{type:'base64',media_type:a.mime,data:a.data}});
    else if(a.kind==='pdf')blocks.push({type:'document',source:{type:'base64',media_type:'application/pdf',data:a.data}});
    if(a.kind==='text'||a.text)blocks.push({type:'text',text:header+'\n'+(a.text||'')+'\n</attachment>'});
    if(!sqlMode)for(const image of a.images||[])blocks.push({type:'image',source:{type:'base64',media_type:image.mime,data:image.data}});
  }return blocks;
}
