const {BrowserWindow}=require('electron');
const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
exports.createPDF=async function(data){
  if(!data||typeof data!=='object'||JSON.stringify(data).length>2000000)throw new Error('Dữ liệu PDF không hợp lệ hoặc quá dài.');
  const paragraphs=(data.paragraphs||[]).map(p=>typeof p==='string'?'<p>'+escape(p)+'</p>':p.heading?'<h2>'+escape(p.text)+'</h2>':'<p>'+escape(p.text)+'</p>').join('');
  const tables=(data.tables||[]).map(t=>'<table>'+ (t.rows||[]).map((row,i)=>'<tr>'+row.map(v=>'<'+(i?'td':'th')+'>'+escape(v)+'</'+(i?'td':'th')+'>').join('')+'</tr>').join('')+'</table>').join('');
  const html='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><style>@page{margin:18mm}body{font:12pt Arial,sans-serif;color:#26352d;line-height:1.55}h1{font-size:25pt;color:#315b4d}h2{font-size:17pt}table{border-collapse:collapse;width:100%;margin:18px 0}td,th{border:1px solid #cbd3cd;padding:8px;text-align:left}th{background:#315b4d;color:white}p{white-space:pre-wrap;overflow-wrap:anywhere}</style></head><body><h1>'+escape(data.title||'Tài liệu')+'</h1>'+paragraphs+tables+'</body></html>';
  const window=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:false}});
  try{await window.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));return await window.webContents.printToPDF({printBackground:true,pageSize:'A4',preferCSSPageSize:true});}finally{window.destroy();}
};
