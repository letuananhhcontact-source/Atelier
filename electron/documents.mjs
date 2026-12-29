// Native editable Office documents. This module creates bytes only; the caller
// owns workspace scoping, permission checks, backups and delivery to the user.
const MAX_JSON_BYTES=5*1024*1024;
const MAX_CELLS=100000;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const palette={ink:'243D35',green:'315B4D',pale:'EAF1EC',line:'CBD8CF',muted:'66766C'};
function text(value,max=100000){if(value===undefined||value===null)return '';if(typeof value!=='string'&&typeof value!=='number'&&typeof value!=='boolean')throw new Error('Nội dung văn bản không hợp lệ.');const out=String(value);if(out.length>max)throw new Error('Nội dung văn bản quá dài.');return out;}
function integer(value,min,max,label){const n=typeof value==='string'&&/^\d+$/.test(value)?Number(value):value;if(!Number.isInteger(n)||n<min||n>max)throw new Error(label+' không hợp lệ.');return n;}
function list(value,max,label){if(!Array.isArray(value)||value.length>max)throw new Error(label+' phải là mảng và không vượt '+max+' mục.');return value;}
function color(value,fallback){if(value===undefined)return fallback;const input=typeof value==='string'?value:value?.argb;if(typeof input!=='string'||!/^#?(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(input))throw new Error('Mã màu phải là RGB hoặc ARGB dạng hex.');return input.replace(/^#/,'').toUpperCase();}
function checkedData(data){if(!object(data))throw new Error('Dữ liệu tài liệu phải là object.');let json;try{json=JSON.stringify(data);}catch{throw new Error('Dữ liệu tài liệu không hợp lệ.');}if(Buffer.byteLength(json)>MAX_JSON_BYTES)throw new Error('Dữ liệu tài liệu vượt 5 MB.');return data;}
function bounds(value,max,label){if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>max)throw new Error(label+' không hợp lệ.');return value;}
function cellAddress(value){if(typeof value!=='string'||!/^\$?[A-Z]{1,3}\$?[1-9]\d{0,6}$/i.test(value))throw new Error('Địa chỉ ô không hợp lệ.');const address=value.replaceAll('$','').toUpperCase(),parts=/^([A-Z]+)(\d+)$/.exec(address);let col=0;for(const char of parts[1])col=col*26+char.charCodeAt(0)-64;if(col>256||Number(parts[2])>10000)throw new Error('Địa chỉ ô vượt giới hạn 256 cột hoặc 10.000 dòng.');return address;}
function cellRange(value){if(typeof value!=='string')throw new Error('Vùng ô không hợp lệ.');const parts=value.split(':');if(parts.length>2)throw new Error('Vùng ô không hợp lệ.');return parts.map(cellAddress).join(':');}
function applyStyle(cell,style){
  if(!style)return;if(!object(style))throw new Error('Định dạng ô không hợp lệ.');
  const font=style.font||{};if(!object(font))throw new Error('Font ô không hợp lệ.');
  if(style.bold!==undefined||style.color!==undefined||Object.keys(font).length)cell.font={...cell.font,...(font.name?{name:text(font.name,100)}:{}),...(font.size!==undefined?{size:bounds(font.size,72,'Cỡ chữ')}:{}),...(font.bold!==undefined||style.bold!==undefined?{bold:!!(font.bold??style.bold)}:{}),...(font.italic!==undefined?{italic:!!font.italic}:{}),...(font.color!==undefined||style.color!==undefined?{color:{argb:color(font.color??style.color)}}:{})};
  const fill=typeof style.fill==='string'?style.fill:style.fill?.fgColor;
  if(fill)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:color(fill)}};
  if(style.numFmt!==undefined)cell.numFmt=text(style.numFmt,200);
  if(style.alignment){const a=style.alignment;if(!object(a))throw new Error('Căn lề ô không hợp lệ.');const horizontal=a.horizontal||'left',vertical=a.vertical||'middle';if(!['left','center','right','justify','fill','centerContinuous','distributed'].includes(horizontal)||!['top','middle','bottom','distributed','justify'].includes(vertical))throw new Error('Căn lề ô không hợp lệ.');cell.alignment={horizontal,vertical,wrapText:!!a.wrapText};}
  if(style.border===true){const line={style:'thin',color:{argb:palette.line}};cell.border={top:line,left:line,bottom:line,right:line};}
}
function cellValue(value){
  if(value===undefined||value===null)return null;
  if(typeof value==='string')return text(value);
  if(typeof value==='number'){if(!Number.isFinite(value))throw new Error('Giá trị số của ô không hợp lệ.');return value;}
  if(typeof value==='boolean')return value;
  if(!object(value))throw new Error('Giá trị ô không hợp lệ.');
  if(value.formula!==undefined){const formula=text(value.formula,20000).replace(/^=/,'');if(!formula)throw new Error('Công thức ô không được trống.');const result=value.result;if(result!==undefined&&result!==null&&(!['string','number','boolean'].includes(typeof result)||(typeof result==='number'&&!Number.isFinite(result))))throw new Error('Kết quả công thức không hợp lệ.');if(typeof result==='string')text(result);return {formula,...(result!==undefined?{result}: {})};}
  if(value.date!==undefined){const str=text(value.date,40);if(!/^\d{4}-\d\d-\d\d(?:T[\d:.]+Z)?$/.test(str))throw new Error('Ngày của ô phải dùng ISO 8601.');const date=new Date(str);if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==str.slice(0,10))throw new Error('Ngày của ô không hợp lệ.');return date;}
  throw new Error('Dùng giá trị đơn giản, {formula,result}, {date}, hoặc {value,style} cho ô.');
}
function setCell(cell,value){if(object(value)&&Object.hasOwn(value,'value')){cell.value=cellValue(value.value);applyStyle(cell,value.style);if(value.numFmt!==undefined)cell.numFmt=text(value.numFmt,200);}else cell.value=cellValue(value);}
function headerCell(cell){cell.font={name:'Aptos',bold:true,color:{argb:'FFFFFFFF'},size:11};cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:palette.green}};cell.alignment={vertical:'middle',horizontal:'center',wrapText:true};}
function validateRule(rule){if(!object(rule)||!['list','whole','decimal','date','textLength','custom'].includes(rule.type))throw new Error('Quy tắc nhập liệu không hợp lệ.');const formulas=list(rule.formulae||[],2,'Công thức kiểm tra nhập liệu').map(x=>typeof x==='number'?x:text(x,10000));const operators=['between','notBetween','equal','notEqual','greaterThan','lessThan','greaterThanOrEqual','lessThanOrEqual'];if(rule.operator&&!operators.includes(rule.operator))throw new Error('Phép so sánh nhập liệu không hợp lệ.');return {type:rule.type,...(rule.operator?{operator:rule.operator}:{}),allowBlank:rule.allowBlank!==false,formulae:formulas,showErrorMessage:rule.showErrorMessage!==false,errorStyle:'stop',errorTitle:text(rule.errorTitle||'Giá trị không hợp lệ',100),error:text(rule.error||'Hãy nhập theo hướng dẫn của ô.',500)};}

async function genericWorkbook(data,ExcelJS){
  const wb=new ExcelJS.Workbook();wb.creator='Atelier';wb.subject=text(data.title||'');wb.calcProperties.fullCalcOnLoad=true;
  const sheets=list(data.sheets,20,'Danh sách sheet');if(!sheets.length)throw new Error('Cần ít nhất một sheet.');let count=0;
  for(const [index,spec]of sheets.entries()){
    if(!object(spec))throw new Error('Sheet không hợp lệ.');const name=text(spec.name||'Sheet '+(index+1),100).replace(/[\\/*?:\[\]]/g,'').slice(0,31)||'Sheet '+(index+1);
    if(wb.worksheets.some(s=>s.name.toLowerCase()===name.toLowerCase()))throw new Error('Tên sheet bị trùng: '+name);
    const sheet=wb.addWorksheet(name);sheet.properties.defaultRowHeight=20;
    const columns=spec.columns===undefined?[]:list(spec.columns,256,'Danh sách cột');
    if(columns.length)sheet.columns=columns.map(c=>{if(typeof c==='string')return{header:text(c,1000),width:22};if(!object(c))throw new Error('Cột không hợp lệ.');return{...(c.header!==undefined?{header:text(c.header,1000)}:{}),...(c.key?{key:text(c.key,100)}:{}),width:c.width===undefined?22:bounds(c.width,255,'Độ rộng cột'),...(c.numFmt?{style:{numFmt:text(c.numFmt,200)}}:{})};});
    const rows=list(spec.rows||[],5000,'Dòng dữ liệu');const hasHeaders=columns.some(c=>typeof c==='string'||c.header!==undefined);
    for(const [rowIndex,row]of rows.entries()){list(row,256,'Các ô trong dòng');count+=row.length;if(count>MAX_CELLS)throw new Error('Tài liệu vượt 100.000 ô.');for(const [colIndex,value]of row.entries())setCell(sheet.getCell(rowIndex+(hasHeaders?2:1),colIndex+1),value);}
    if(spec.cells!==undefined){if(!object(spec.cells))throw new Error('cells phải là object địa chỉ ô → giá trị.');for(const [address,value]of Object.entries(spec.cells)){if(++count>MAX_CELLS)throw new Error('Tài liệu vượt 100.000 ô.');setCell(sheet.getCell(cellAddress(address)),value);}}
    const headerRow=spec.headerRow===false?0:integer(spec.headerRow??1,1,5001,'Dòng tiêu đề');
    if(headerRow&&sheet.rowCount){const row=sheet.getRow(headerRow);row.height=30;row.eachCell(c=>headerCell(c));}
    for(const column of sheet.columns)if(!column.width)column.width=22;
    if(spec.columnWidths)list(spec.columnWidths,256,'Độ rộng các cột').forEach((width,i)=>sheet.getColumn(i+1).width=bounds(width,255,'Độ rộng cột'));
    if(spec.merges)for(const merge of list(spec.merges,500,'Vùng gộp ô')){const range=cellRange(merge),parts=range.split(':').map(address=>sheet.getCell(address));if(parts.length===2){const area=(Math.abs(parts[1].row-parts[0].row)+1)*(Math.abs(parts[1].col-parts[0].col)+1);count+=area;if(count>MAX_CELLS)throw new Error('Vùng gộp khiến tài liệu vượt 100.000 ô.');}sheet.mergeCells(range);}
    const freeze=spec.freeze??{rows:headerRow?1:0,columns:0};if(!object(freeze))throw new Error('freeze không hợp lệ.');const ySplit=integer(freeze.rows??0,0,5001,'Số dòng cố định'),xSplit=integer(freeze.columns??0,0,256,'Số cột cố định');if(xSplit||ySplit)sheet.views=[{state:'frozen',xSplit,ySplit}];
    if(spec.autoFilter!==false&&headerRow&&sheet.columnCount&&sheet.rowCount>=headerRow)sheet.autoFilter={from:{row:headerRow,column:1},to:{row:Math.max(headerRow,sheet.rowCount),column:sheet.columnCount}};
    if(spec.styles){if(!object(spec.styles))throw new Error('styles phải là object địa chỉ ô → định dạng.');for(const [address,style]of Object.entries(spec.styles))applyStyle(sheet.getCell(cellAddress(address)),style);}
    if(spec.validations)for(const item of list(spec.validations,500,'Quy tắc nhập liệu')){const range=cellRange(item.range);sheet.dataValidations.add(range,validateRule(item));}
    if(spec.conditionalFormats)for(const item of list(spec.conditionalFormats,100,'Định dạng có điều kiện')){
      const ref=cellRange(item.range);const formula=text(item.formula,10000);if(!formula)throw new Error('Cần công thức định dạng có điều kiện.');
      const fill=color(item.fill,palette.pale);sheet.addConditionalFormatting({ref,rules:[{type:'expression',formulae:[formula],style:{fill:{type:'pattern',pattern:'solid',bgColor:{argb:fill},fgColor:{argb:fill}}}}]});
    }
    sheet.pageSetup={orientation:spec.landscape?'landscape':'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:9};
  }
  return wb;
}

function employeeRows(data){
  if(data.employees===undefined||typeof data.employees==='number'){const count=integer(data.employees??20,1,500,'Số nhân viên');return Array.from({length:count},(_,i)=>({code:'NV'+String(i+1).padStart(3,'0'),name:'',department:'',days:{}}));}
  const values=list(data.employees,500,'Danh sách nhân viên');if(!values.length)throw new Error('Cần ít nhất một nhân viên.');
  return values.map((entry,index)=>{if(typeof entry==='string')return{code:'NV'+String(index+1).padStart(3,'0'),name:text(entry,1000),department:'',days:{}};if(!object(entry))throw new Error('Nhân viên không hợp lệ.');return{code:text(entry.code||entry.id||'NV'+String(index+1).padStart(3,'0'),100),name:text(entry.name,1000),department:text(entry.department,1000),days:entry.days||{}};});
}
async function timesheetWorkbook(data,ExcelJS){
  const now=new Date(),year=integer(data.year??now.getFullYear(),1900,2100,'Năm'),month=integer(data.month??now.getMonth()+1,1,12,'Tháng');const days=new Date(Date.UTC(year,month,0)).getUTCDate();
  const employees=employeeRows(data),wb=new ExcelJS.Workbook();wb.creator='Atelier';wb.subject=`Bảng chấm công ${month}/${year}`;wb.calcProperties.fullCalcOnLoad=true;
  const sheet=wb.addWorksheet('Chấm công');sheet.properties.defaultRowHeight=24;
  const firstDay=5,lastDay=firstDay+days-1,firstMetric=lastDay+1,lastColumn=lastDay+7;const letter=n=>sheet.getColumn(n).letter;
  sheet.mergeCells(1,1,1,lastColumn);sheet.getCell(1,1).value=text(data.title||`BẢNG CHẤM CÔNG THÁNG ${String(month).padStart(2,'0')}/${year}`,500);sheet.getCell(1,1).font={name:'Aptos Display',size:20,bold:true,color:{argb:palette.green}};sheet.getRow(1).height=35;
  sheet.mergeCells(2,1,2,lastColumn);sheet.getCell(2,1).value=text(data.company||'Đơn vị: ................................................',500);sheet.getCell(2,1).font={name:'Aptos',size:11,color:{argb:palette.muted}};
  const fixed=['STT','Mã NV','Họ và tên','Bộ phận'],metrics=['Đủ ngày (X)','Nửa ngày (N)','Nghỉ phép (P)','Không phép (KP)','Ngày lễ (L)','Công thực tế','Công tính lương'];
  fixed.forEach((label,index)=>{sheet.mergeCells(4,index+1,5,index+1);sheet.getCell(4,index+1).value=label;});
  metrics.forEach((label,index)=>{sheet.mergeCells(4,firstMetric+index,5,firstMetric+index);sheet.getCell(4,firstMetric+index).value=label;});
  const week=['CN','T2','T3','T4','T5','T6','T7'];
  for(let day=1;day<=days;day++){const col=firstDay+day-1,weekday=new Date(Date.UTC(year,month-1,day)).getUTCDay();sheet.getCell(4,col).value=day;sheet.getCell(5,col).value=week[weekday];sheet.getColumn(col).width=5;}
  for(const rowIndex of [4,5]){sheet.getRow(rowIndex).height=rowIndex===4?28:23;for(let col=1;col<=lastColumn;col++)headerCell(sheet.getCell(rowIndex,col));}
  [6,13,25,18].forEach((width,index)=>sheet.getColumn(index+1).width=width);for(let col=firstMetric;col<=lastColumn;col++)sheet.getColumn(col).width=13;
  const totals=Array(7).fill(0);const allowed=new Set(['X','N','P','KP','L']);
  employees.forEach((employee,index)=>{
    const row=index+6;[index+1,employee.code,employee.name,employee.department].forEach((value,col)=>sheet.getCell(row,col+1).value=value);const counts={X:0,N:0,P:0,KP:0,L:0};
    if(!object(employee.days)&&!Array.isArray(employee.days))throw new Error('days của nhân viên phải là object theo ngày hoặc mảng.');
    for(const key of Object.keys(employee.days)){const day=Number(key)+(Array.isArray(employee.days)?1:0);if(!Number.isInteger(day)||day<1||day>days||(!Array.isArray(employee.days)&&!/^[1-9]\d?$/.test(key)))throw new Error('Ngày chấm công không tồn tại trong tháng.');}
    for(let day=1;day<=days;day++){
      const cell=sheet.getCell(row,firstDay+day-1),value=Array.isArray(employee.days)?employee.days[day-1]:employee.days[day];
      if(value!==undefined&&value!==null&&value!==''){if(!allowed.has(value))throw new Error('Ký hiệu chấm công chỉ gồm X, N, P, KP, L.');cell.value=value;counts[value]++;}
      const weekday=new Date(Date.UTC(year,month-1,day)).getUTCDay();cell.alignment={horizontal:'center',vertical:'middle'};if(weekday===0||weekday===6)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:weekday===0?'F8E9E3':'F0F3EF'}};
    }
    const range=`${letter(firstDay)}${row}:${letter(lastDay)}${row}`,values=[counts.X,counts.N,counts.P,counts.KP,counts.L,counts.X+counts.N*.5,counts.X+counts.N*.5+counts.P+counts.L];
    ['X','N','P','KP','L'].forEach((code,i)=>sheet.getCell(row,firstMetric+i).value={formula:`COUNTIF(${range},"${code}")`,result:values[i]});
    sheet.getCell(row,firstMetric+5).value={formula:`${letter(firstMetric)}${row}+${letter(firstMetric+1)}${row}*0.5`,result:values[5]};
    sheet.getCell(row,firstMetric+6).value={formula:`${letter(firstMetric+5)}${row}+${letter(firstMetric+2)}${row}+${letter(firstMetric+4)}${row}`,result:values[6]};
    values.forEach((value,i)=>{totals[i]+=value;const cell=sheet.getCell(row,firstMetric+i);cell.numFmt='0.0';cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:palette.pale}};});
    for(let col=1;col<=lastColumn;col++)applyStyle(sheet.getCell(row,col),{border:true});
  });
  const endRow=employees.length+5,totalRow=endRow+1;sheet.mergeCells(totalRow,1,totalRow,lastDay);sheet.getCell(totalRow,1).value='TỔNG CỘNG';
  for(let col=1;col<=lastColumn;col++)headerCell(sheet.getCell(totalRow,col));
  for(let i=0;i<7;i++){sheet.getCell(totalRow,firstMetric+i).value={formula:`SUM(${letter(firstMetric+i)}6:${letter(firstMetric+i)}${endRow})`,result:totals[i]};sheet.getCell(totalRow,firstMetric+i).numFmt='0.0';}
  sheet.dataValidations.add(`${letter(firstDay)}6:${letter(lastDay)}${endRow}`,{type:'list',allowBlank:true,formulae:['"X,N,P,KP,L"'],showErrorMessage:true,errorStyle:'stop',errorTitle:'Ký hiệu không hợp lệ',error:'Chỉ nhập X, N, P, KP hoặc L.'});
  sheet.views=[{state:'frozen',xSplit:4,ySplit:5}];sheet.pageSetup={orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,printArea:`A1:${letter(lastColumn)}${totalRow}`,printTitlesRow:'1:5'};
  const instructions=wb.addWorksheet('Hướng dẫn');instructions.columns=[{width:24},{width:100}];instructions.addRows([['BẢNG CHẤM CÔNG',`${String(month).padStart(2,'0')}/${year}`],['Ký hiệu','Diễn giải'],['X','Đi làm đủ ngày: 1 công'],['N','Đi làm nửa ngày: 0,5 công'],['P','Nghỉ phép hưởng lương: 1 công'],['KP','Nghỉ không phép: 0 công'],['L','Ngày lễ hưởng lương: 1 công'],['Công thực tế','X + N × 0,5'],['Công tính lương','Công thực tế + P + L'],['Cách sử dụng','Điền họ tên/bộ phận và chọn ký hiệu ở từng ngày. Các cột tổng hợp có công thức tự tính khi mở/sửa bằng Excel.'],['Cuối tuần','Thứ bảy và chủ nhật có màu nền riêng; không tự chấm công hay tự quyết định ngày nghỉ.'],['Lưu ý','Quy ước nghỉ phép/ngày lễ là mẫu mặc định; điều chỉnh theo chính sách thực tế của đơn vị.']]);instructions.getRow(1).eachCell(c=>headerCell(c));instructions.getRow(2).eachCell(c=>headerCell(c));instructions.eachRow(row=>row.eachCell(c=>c.alignment={vertical:'middle',wrapText:true}));instructions.views=[{state:'frozen',ySplit:2}];
  return wb;
}

async function wordDocument(data){
  const {Document,Packer,Paragraph,TextRun,HeadingLevel,Table,TableRow,TableCell,WidthType,Footer,AlignmentType,PageNumber}=await import('docx');
  const children=[new Paragraph({text:text(data.title||'Tài liệu',1000),heading:HeadingLevel.TITLE})];
  if(data.subtitle)children.push(new Paragraph({children:[new TextRun({text:text(data.subtitle,5000),italics:true,color:palette.muted})],spacing:{after:260}}));
  for(const entry of list(data.paragraphs||[],2000,'Các đoạn văn')){
    if(typeof entry==='string'||typeof entry==='number'||typeof entry==='boolean')children.push(new Paragraph({children:[new TextRun(text(entry,20000))],spacing:{after:160}}));
    else if(object(entry)){if(!Object.hasOwn(entry,'text'))throw new Error('Đoạn văn cần có text.');const heading=entry.heading===undefined?undefined:[HeadingLevel.HEADING_1,HeadingLevel.HEADING_2,HeadingLevel.HEADING_3][integer(entry.heading,1,3,'Cấp tiêu đề')-1];children.push(new Paragraph({children:[new TextRun({text:text(entry.text,20000),bold:!!entry.bold})],...(heading?{heading}:{}),...(entry.bullet?{bullet:{level:0}}:{}),spacing:{after:160}}));}
    else throw new Error('Đoạn văn không hợp lệ.');
  }
  let cells=0;for(const spec of list(data.tables||[],20,'Các bảng')){const rows=Array.isArray(spec)?spec:spec?.rows;list(rows,500,'Các dòng bảng');if(!rows.length)throw new Error('Bảng phải có ít nhất một dòng.');const tableRows=rows.map((row,index)=>{list(row,50,'Các ô bảng');cells+=row.length;if(cells>20000)throw new Error('Tài liệu vượt 20.000 ô bảng.');return new TableRow({children:row.map(value=>new TableCell({...(index===0?{shading:{fill:palette.green}}:{}),children:[new Paragraph({children:[new TextRun({text:text(value,20000),bold:index===0,...(index===0?{color:'FFFFFF'}:{})})]})]}))});});children.push(new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:tableRows}));children.push(new Paragraph(''));}
  return Packer.toBuffer(new Document({creator:'Atelier',title:text(data.title||'Tài liệu',1000),styles:{default:{document:{run:{font:'Aptos',size:22},paragraph:{spacing:{line:280}}}},paragraphStyles:[{id:'Title',name:'Title',basedOn:'Normal',run:{font:'Aptos Display',size:42,bold:true,color:palette.green}},{id:'Heading1',name:'Heading 1',basedOn:'Normal',run:{size:30,bold:true,color:palette.green}},{id:'Heading2',name:'Heading 2',basedOn:'Normal',run:{size:26,bold:true,color:palette.ink}}]},sections:[{properties:{page:{margin:{top:1134,bottom:1134,left:1134,right:1134}}},footers:{default:new Footer({children:[new Paragraph({alignment:AlignmentType.RIGHT,children:[new TextRun({children:[PageNumber.CURRENT],color:palette.muted,size:18})]})]})},children}]}));
}
async function presentation(data){
  const PptxGenJS=(await import('pptxgenjs')).default,pptx=new PptxGenJS();pptx.layout='LAYOUT_WIDE';pptx.author='Atelier';pptx.subject=text(data.title||'',1000);pptx.title=text(data.title||'Bài trình bày',1000);pptx.lang='vi-VN';
  const slides=list(data.slides,100,'Danh sách slide');if(!slides.length)throw new Error('Cần ít nhất một slide.');
  for(const[index,spec]of slides.entries()){
    if(!object(spec))throw new Error('Slide không hợp lệ.');const slide=pptx.addSlide();slide.background={color:color(spec.background,'FAF9F5').slice(-6)};
    slide.addShape(pptx.ShapeType.rect,{x:.65,y:.55,w:.08,h:.72,line:{color:palette.green,transparency:100},fill:{color:palette.green}});
    slide.addText(text(spec.title||'',2000),{x:.92,y:.55,w:11.6,h:1,fontFace:'Aptos Display',fontSize:30,bold:true,color:palette.ink,margin:0,breakLine:false,fit:'shrink'});
    const body=Array.isArray(spec.body)?list(spec.body,100,'Các dòng slide').map(x=>text(x,10000)).join('\n'):text(spec.body||'',30000);
    slide.addText(body,{x:.92,y:1.9,w:11.4,h:4.4,fontFace:'Aptos',fontSize:20,color:'3F4742',valign:'top',breakLine:false,paraSpaceAfterPt:12,fit:'shrink',margin:0});
    slide.addText(`${index+1} / ${slides.length}`,{x:11.75,y:7.05,w:.85,h:.2,fontFace:'Aptos',fontSize:10,color:palette.muted,align:'right',margin:0});
    if(spec.notes)slide.addNotes(text(spec.notes,30000));
  }
  return Buffer.from(await pptx.write({outputType:'nodebuffer'}));
}

export async function documentBuffer(format,data){
  if(!['docx','xlsx','pptx'].includes(format))throw new Error('Định dạng tài liệu không được hỗ trợ.');checkedData(data);
  if(format==='docx')return wordDocument(data);
  if(format==='pptx')return presentation(data);
  const ExcelJS=(await import('exceljs')).default;
  if(data.template!==undefined&&data.template!=='timesheet')throw new Error('Mẫu bảng tính không được hỗ trợ.');
  const workbook=data.template==='timesheet'?await timesheetWorkbook(data,ExcelJS):await genericWorkbook(data,ExcelJS);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function spreadsheetEdits(changes){
  checkedData(changes);if(Object.keys(changes).some(key=>key!=='sheets'))throw new Error('Thay đổi bảng tính chỉ nhận sheets.');
  const sheets=list(changes.sheets,20,'Các sheet cần sửa');if(!sheets.length)throw new Error('Cần ít nhất một sheet để sửa.');const names=new Set();let count=0;
  return sheets.map(spec=>{
    if(!object(spec)||Object.keys(spec).some(key=>!['name','cells','columnWidths'].includes(key)))throw new Error('Thay đổi sheet không hợp lệ.');
    if(typeof spec.name!=='string'||!spec.name||spec.name.length>31)throw new Error('Tên sheet cần sửa không hợp lệ.');const lower=spec.name.toLowerCase();if(names.has(lower))throw new Error('Một sheet không được lặp lại trong cùng yêu cầu.');names.add(lower);
    if(spec.cells!==undefined&&!object(spec.cells))throw new Error('cells phải là object địa chỉ ô → giá trị.');
    const cells=Object.entries(spec.cells||{}).map(([address,value])=>{if(++count>MAX_CELLS)throw new Error('Vượt 100.000 ô cần sửa.');const normalized=cellAddress(address);const raw=object(value)&&Object.hasOwn(value,'value')?value.value:value;cellValue(raw);if(object(value)&&Object.hasOwn(value,'value')){applyStyle({font:{},set fill(_v){},set alignment(_v){},set border(_v){},set numFmt(_v){}},value.style);if(value.numFmt!==undefined)text(value.numFmt,200);}return[normalized,value];});
    const widths=spec.columnWidths===undefined?undefined:list(spec.columnWidths,256,'Độ rộng các cột').map(value=>bounds(value,255,'Độ rộng cột'));
    if(!cells.length&&!widths?.length)throw new Error('Sheet cần ít nhất một ô hoặc độ rộng cột để sửa.');return{name:spec.name,cells,widths};
  });
}

function formulaTokens(formula){
  if(formula.length>20000)throw new Error('Formula too long');const out=[];let position=0;
  while(position<formula.length){
    const rest=formula.slice(position);let match;if(/^\s/.test(rest)){position++;continue;}
    if('+-*/(),:'.includes(rest[0])){out.push({type:rest[0],value:rest[0]});position++;}
    else if(rest[0]==='"'){let value='',closed=false;position++;while(position<formula.length){const char=formula[position++];if(char==='"'){if(formula[position]==='"'){value+='"';position++;}else{closed=true;break;}}else value+=char;}if(!closed)throw new Error('Unclosed string');out.push({type:'string',value});}
    else if(match=/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest)){const value=Number(match[0]);if(!Number.isFinite(value))throw new Error('Invalid number');out.push({type:'number',value});position+=match[0].length;}
    else if(match=/^\$?[A-Za-z]{1,3}\$?[1-9]\d*/.exec(rest)){out.push({type:'cell',value:cellAddress(match[0])});position+=match[0].length;}
    else if(match=/^[A-Za-z_][A-Za-z_.]*/.exec(rest)){out.push({type:'identifier',value:match[0].toUpperCase()});position+=match[0].length;}
    else throw new Error('Unsupported formula token');
    if(out.length>5000)throw new Error('Too many tokens');
  }
  return out;
}

// This evaluator is deliberately not an Excel formula engine. Its whitelist is
// enough to refresh native timesheets and simple numeric tables. Everything
// else loses its cached result and is left to Excel's normal recalculation.
function refreshFormulaCaches(workbook){
  const formulas=new Map(),memo=new Map(),visiting=new Set();let operations=0;
  const budget=()=>{if(++operations>2000000)throw new Error('Formula operation budget');};
  const key=(sheet,address)=>sheet.id+':'+address;
  for(const sheet of workbook.worksheets)sheet.eachRow(row=>row.eachCell(cell=>{
    if(cell.formula){const original=cell.value;if(original.shareType==='array')throw new Error('Chưa thể sửa an toàn workbook có công thức mảng.');formulas.set(key(sheet,cell.address),{sheet,cell,formula:cell.formula,original});}
  }));
  for(const {cell,original}of formulas.values()){const value={...original};delete value.result;cell.value=value;}
  const scalar=value=>{if(value===null||value===undefined||value==='')return 0;if(typeof value==='boolean')return value?1:0;if(typeof value==='number'&&Number.isFinite(value))return value;if(typeof value==='string'&&value.trim()&&Number.isFinite(Number(value)))return Number(value);throw new Error('Non-numeric formula operand');};
  const position=address=>{const parts=/^([A-Z]+)(\d+)$/.exec(address);let col=0;for(const char of parts[1])col=col*26+char.charCodeAt(0)-64;return{row:Number(parts[2]),col};};
  const values=function*(sheet,arg,depth){if(object(arg)&&arg.kind==='range'){const from=position(arg.from),to=position(arg.to);if(from.row>to.row||from.col>to.col)throw new Error('Invalid range');for(let row=from.row;row<=to.row;row++)for(let col=from.col;col<=to.col;col++){budget();yield read(sheet,sheet.getCell(row,col).address,depth);}}else yield arg;};
  const read=(sheet,address,depth=0)=>{
    budget();if(depth>100)throw new Error('Formula depth exceeded');const id=key(sheet,address);
    if(formulas.has(id)){
      if(memo.has(id)){const cached=memo.get(id);if(cached.error)throw new Error('Unsupported formula dependency');return cached.value;}
      if(visiting.has(id))throw new Error('Circular formula');visiting.add(id);
      try{const result=evaluate(formulas.get(id).formula,sheet,depth+1);if(typeof result==='number'&&!Number.isFinite(result))throw new Error('Non-finite result');if(object(result))throw new Error('Non-scalar result');memo.set(id,{value:result});return result;}
      catch{memo.set(id,{error:true});throw new Error('Formula cannot be calculated safely');}
      finally{visiting.delete(id);}
    }
    const value=sheet.getCell(address).value;if(object(value)&&value.richText)return value.richText.map(run=>run.text).join('');if(object(value)&&typeof value.text==='string')return value.text;if(value instanceof Date||object(value))throw new Error('Unsupported cell value');return value;
  };
  const evaluate=(formula,sheet,depth)=>{
    const tokens=formulaTokens(formula);let index=0;
    const peek=type=>tokens[index]?.type===type;
    const take=type=>{budget();if(!peek(type))throw new Error('Unexpected formula syntax');return tokens[index++];};
    const primary=()=>{
      budget();if(peek('number'))return take('number').value;if(peek('string'))return take('string').value;
      if(peek('cell')){const from=take('cell').value;if(peek(':')){take(':');return{kind:'range',from,to:take('cell').value};}return read(sheet,from,depth);}
      if(peek('(')){take('(');const value=expression();take(')');return value;}
      if(peek('identifier')){const name=take('identifier').value;if(!['SUM','COUNTIF'].includes(name))throw new Error('Unsupported function');take('(');const args=[];if(!peek(')')){args.push(expression());while(peek(',')){take(',');args.push(expression());}}take(')');
        if(name==='SUM'){let total=0;for(const arg of args){if(!(object(arg)&&arg.kind==='range')&&arg!==null&&arg!==undefined&&typeof arg!=='number')throw new Error('Unsupported scalar SUM argument');for(const value of values(sheet,arg,depth))if(typeof value==='number')total+=value;}return total;}
        if(args.length!==2||!object(args[0])||args[0].kind!=='range'||object(args[1]))throw new Error('Unsupported COUNTIF');const criterion=String(args[1]??'');if(/[?*~]/.test(criterion)||/^[<>=]/.test(criterion))throw new Error('Unsupported criteria');let count=0;for(const value of values(sheet,args[0],depth))if(String(value??'').toUpperCase()===criterion.toUpperCase())count++;return count;
      }
      throw new Error('Unsupported formula expression');
    };
    let parseDepth=0;
    const unary=()=>{if(++parseDepth>100)throw new Error('Expression depth exceeded');try{if(peek('+')){take('+');return scalar(unary());}if(peek('-')){take('-');return -scalar(unary());}return primary();}finally{parseDepth--;}};
    const product=()=>{let value=unary();while(peek('*')||peek('/')){const op=tokens[index++].type,right=unary();value=op==='*'?scalar(value)*scalar(right):scalar(value)/scalar(right);if(!Number.isFinite(value))throw new Error('Invalid arithmetic result');}return value;};
    const expression=()=>{let value=product();while(peek('+')||peek('-')){const op=tokens[index++].type,right=product();value=op==='+'?scalar(value)+scalar(right):scalar(value)-scalar(right);}return value;};
    const result=expression();if(index!==tokens.length)throw new Error('Trailing formula input');return result;
  };
  for(const [id,{sheet,cell}]of formulas){try{const result=read(sheet,cell.address);cell.value={...cell.value,result};}catch{/* Preserve the formula, never its previous cached result. */}}
}

export async function editSpreadsheet(buffer,changes){
  if(!(Buffer.isBuffer(buffer)||buffer instanceof Uint8Array)||buffer.byteLength<4||buffer.byteLength>25*1024*1024)throw new Error('Workbook XLSX phải là dữ liệu nhị phân không vượt 25 MB.');
  const edits=spreadsheetEdits(changes),JSZip=(await import('jszip')).default;let zip;
  try{zip=await JSZip.loadAsync(buffer);}catch{throw new Error('Workbook không phải XLSX hợp lệ.');}
  if(!zip.file('xl/workbook.xml')||!zip.file('[Content_Types].xml'))throw new Error('Workbook không phải XLSX hợp lệ.');
  const files=Object.values(zip.files);if(files.length>5000||files.reduce((sum,file)=>sum+(file._data?.uncompressedSize||0),0)>100*1024*1024)throw new Error('Workbook giải nén quá lớn.');
  if(files.some(file=>/(?:^|\/)(?:vbaProject\.bin|charts|pivotTables|pivotCache|slicers)(?:\/|$)/i.test(file.name)))throw new Error('Workbook có macro, biểu đồ hoặc pivot chưa thể sửa mà bảo toàn đầy đủ; hãy dùng Excel cho file này.');
  const ExcelJS=(await import('exceljs')).default,workbook=new ExcelJS.Workbook();try{await workbook.xlsx.load(buffer);}catch{throw new Error('Không đọc được workbook XLSX.');}
  let count=0;for(const sheet of workbook.worksheets){if(sheet.rowCount>10000||sheet.columnCount>256)throw new Error('Workbook vượt 10.000 dòng hoặc 256 cột.');sheet.eachRow(row=>row.eachCell(()=>count++));}if(count>MAX_CELLS)throw new Error('Workbook vượt 100.000 ô.');
  const resolved=edits.map(edit=>{const sheet=workbook.worksheets.find(sheet=>sheet.name.toLowerCase()===edit.name.toLowerCase());if(!sheet)throw new Error('Không có sheet: '+edit.name);return{...edit,sheet};});
  for(const edit of resolved){for(const [address,value]of edit.cells)setCell(edit.sheet.getCell(address),value);edit.widths?.forEach((width,index)=>edit.sheet.getColumn(index+1).width=width);}
  refreshFormulaCaches(workbook);workbook.calcProperties.fullCalcOnLoad=true;
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
