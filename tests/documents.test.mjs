import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {documentBuffer,editSpreadsheet} from '../electron/documents.mjs';

async function workbook(data){const buffer=await documentBuffer('xlsx',data);assert.ok(Buffer.isBuffer(buffer));assert.ok(buffer.length>3000);const wb=new ExcelJS.Workbook();await wb.xlsx.load(buffer);return{wb,buffer};}

test('Generic XLSX reopens with editable formulas, headers, styles, validation and fixed panes',async()=>{
  const{wb,buffer}=await workbook({title:'Báo cáo bán hàng',sheets:[{name:'Doanh thu',columns:[{header:'Mặt hàng',key:'name',width:30},{header:'Số lượng',width:14},{header:'Đơn giá',width:18,numFmt:'#,##0 "₫"'},{header:'Thành tiền',width:22}],rows:[['Trà',2,150000,{formula:'B2*C2',result:300000}],['Hộp quà',3,200000,{value:{formula:'B3*C3',result:600000},style:{bold:true,fill:'EAF1EC'},numFmt:'#,##0'}]],freeze:{rows:1,columns:1},cells:{A5:'Tổng',D5:{formula:'SUM(D2:D3)',result:900000}},styles:{D5:{bold:true,fill:'315B4D',color:'FFFFFF',numFmt:'#,##0'}},validations:[{range:'B2:B3',type:'whole',operator:'between',formulae:[0,1000]}],conditionalFormats:[{range:'D2:D3',formula:'D2>500000',fill:'DFF2DF'}]}]});
  const sheet=wb.getWorksheet('Doanh thu');assert.equal(sheet.getCell('A1').value,'Mặt hàng');assert.equal(sheet.getCell('A2').value,'Trà');assert.equal(sheet.getCell('D2').formula,'B2*C2');assert.equal(sheet.getCell('D2').result,300000);assert.equal(sheet.getCell('D5').result,900000);assert.equal(sheet.getColumn(1).width,30);assert.equal(sheet.views[0].xSplit,1);assert.equal(sheet.views[0].ySplit,1);assert.equal(sheet.getCell('D5').font.bold,true);assert.equal(sheet.getCell('D5').fill.fgColor.argb,'315B4D');assert.equal(sheet.getCell('D5').numFmt,'#,##0');assert.equal(sheet.getCell('B2').dataValidation.type,'whole');assert.equal(sheet.getCell('B2').dataValidation.formulae[1],1000);const zip=await JSZip.loadAsync(buffer);assert.match(await zip.file('xl/worksheets/sheet1.xml').async('string'),/conditionalFormatting sqref="D2:D3"/);assert.match(await zip.file('xl/workbook.xml').async('string'),/fullCalcOnLoad="1"/);
});

test('Legacy simple XLSX rows stay in the same cells and formula-like text remains literal',async()=>{
  const{wb}=await workbook({sheets:[{name:'Dữ liệu',rows:[['Tên','Giá'],['Trà',100],['=SUM(1,2)',7]]}]});const s=wb.worksheets[0];assert.equal(s.getCell('A1').value,'Tên');assert.equal(s.getCell('A2').value,'Trà');assert.equal(s.getCell('A3').value,'=SUM(1,2)');assert.equal(s.getCell('A3').formula,undefined);assert.equal(s.getCell('A1').font.bold,true);
});

test('Timesheet supports leap February, real calendar headings and cached formula totals',async()=>{
  const{wb}=await workbook({template:'timesheet',year:2024,month:2,company:'DELTA D’ASIA',employees:[{name:'Nguyễn An',code:'A01',department:'Kinh doanh',days:{1:'X',2:'N',3:'P',4:'L',5:'KP'}},{name:'Lê Bình',days:{1:'X',29:'X'}}]});const s=wb.getWorksheet('Chấm công');assert.equal(s.getCell('AG4').value,29);assert.equal(s.getCell('AG5').value,'T5');assert.equal(s.getCell('E5').value,'T5');assert.equal(s.getCell('C6').value,'Nguyễn An');assert.equal(s.getCell('AG7').value,'X');assert.equal(s.getCell('AH6').formula,'COUNTIF(E6:AG6,"X")');assert.equal(s.getCell('AH6').result,1);assert.equal(s.getCell('AI6').result,1);assert.equal(s.getCell('AM6').result,1.5);assert.equal(s.getCell('AN6').result,3.5);assert.equal(s.getCell('AM7').result,2);assert.equal(s.getCell('AM8').formula,'SUM(AM6:AM7)');assert.equal(s.getCell('AM8').result,3.5);assert.equal(s.getCell('AN8').result,5.5);assert.equal(s.getCell('H6').fill.fgColor.argb,'F8E9E3');assert.equal(s.getCell('E6').dataValidation.formulae[0],'"X,N,P,KP,L"');assert.equal(s.views[0].ySplit,5);assert.equal(s.views[0].xSplit,4);assert.match(wb.getWorksheet('Hướng dẫn').getCell('B10').value,/Điền họ tên/);
});

test('Timesheet defaults to 20 editable employee rows and excludes invalid dates',async()=>{
  const{wb}=await workbook({template:'timesheet',year:2026,month:11});const s=wb.getWorksheet('Chấm công');assert.equal(s.getCell('C25').value,'');assert.equal(s.getCell('A25').value,20);assert.equal(s.getCell('AH4').value,30);assert.equal(s.getCell('AI4').value,'Đủ ngày (X)');assert.equal(s.getCell('A26').value,'TỔNG CỘNG');assert.equal(s.getCell('AI26').result,0);
  await assert.rejects(documentBuffer('xlsx',{template:'timesheet',year:2025,month:2,employees:[{name:'Invalid',days:{29:'X'}}]}),/không tồn tại/);
  await assert.rejects(documentBuffer('xlsx',{template:'timesheet',year:2024,month:2,employees:[{name:'Invalid',days:{'01':'X'}}]}),/không tồn tại/);
  await assert.rejects(documentBuffer('xlsx',{template:'timesheet',month:13}),/Tháng/);
});

test('DOCX native package contains editable formatted paragraphs, headings and table cells',async()=>{
  const buffer=await documentBuffer('docx',{title:'Báo cáo chấm công',subtitle:'Tháng 11/2026',paragraphs:['Tổng hợp dữ liệu nhân sự.',{heading:1,text:'Kết quả'},{text:'Đã đối chiếu số ngày làm việc.',bullet:true}],tables:[{rows:[['Họ tên','Ngày công'],['Nguyễn An',20]]}]});const zip=await JSZip.loadAsync(buffer);const document=await zip.file('word/document.xml').async('string');assert.match(document,/Báo cáo chấm công/);assert.match(document,/Tổng hợp dữ liệu nhân sự/);assert.match(document,/Heading1/);assert.match(document,/<w:tbl>/);assert.match(document,/Nguyễn An/);assert.ok(zip.file('word/styles.xml'));assert.ok(zip.file('word/footer1.xml'));
});

test('PPTX creates actual editable slides with Vietnamese content and speaker notes',async()=>{
  const buffer=await documentBuffer('pptx',{title:'Báo cáo',slides:[{title:'Kết quả kinh doanh',body:['Doanh thu tăng','Khách hàng quay lại'],notes:'Nêu số liệu kiểm chứng.'},{title:'Kế hoạch',body:'Tiếp tục cải thiện sản phẩm.'}]});const zip=await JSZip.loadAsync(buffer);assert.ok(zip.file('ppt/slides/slide1.xml'));assert.ok(zip.file('ppt/slides/slide2.xml'));assert.equal(zip.file('ppt/slides/slide3.xml'),null);assert.match(await zip.file('ppt/slides/slide1.xml').async('string'),/Kết quả kinh doanh/);assert.match(await zip.file('ppt/slides/slide1.xml').async('string'),/Khách hàng quay lại/);assert.match(await zip.file('ppt/notesSlides/notesSlide1.xml').async('string'),/Nêu số liệu kiểm chứng/);
});

test('Malformed or oversized input cannot allocate enormous Office documents',async()=>{
  for(const args of [['pdf',{}],['xlsx',{}],['xlsx',{sheets:[]}],['xlsx',{sheets:[{rows:[[{}]]}]}],['xlsx',{sheets:[{cells:{A9999999:'x'}}]}],['xlsx',{sheets:[{cells:{ZZZ1:'x'}}]}],['xlsx',{sheets:[{rows:[['x']],merges:['A1:IV10000']}]}],['docx',{paragraphs:[{}]}],['pptx',{slides:[]}],['xlsx',{template:'untrusted'}]])await assert.rejects(documentBuffer(...args));
  await assert.rejects(documentBuffer('docx',{title:'x'.repeat(5*1024*1024+1)}),/5 MB/);
});

test('Editing an existing timesheet updates real formula totals while preserving styling, validation and employee data',async()=>{
  const original=await documentBuffer('xlsx',{template:'timesheet',year:2026,month:11,employees:[{code:'NV001',name:'Nguyễn An',department:'Marketing',days:{2:'N',3:'P'}},{code:'NV002',name:'Lê Bình',days:{1:'X'}}]});
  const changed=await editSpreadsheet(original,{sheets:[{name:'Chấm công',cells:{E6:'X'}}]});const wb=new ExcelJS.Workbook();await wb.xlsx.load(changed);const s=wb.getWorksheet('Chấm công');
  assert.equal(s.getCell('E6').value,'X');assert.equal(s.getCell('F6').value,'N');assert.equal(s.getCell('G6').value,'P');assert.equal(s.getCell('C6').value,'Nguyễn An');assert.equal(s.getCell('D6').value,'Marketing');assert.equal(s.getCell('C7').value,'Lê Bình');
  assert.equal(s.getCell('AI6').formula,'COUNTIF(E6:AH6,"X")');assert.equal(s.getCell('AI6').result,1);assert.equal(s.getCell('AJ6').result,1);assert.equal(s.getCell('AN6').result,1.5);assert.equal(s.getCell('AO6').result,2.5);assert.equal(s.getCell('AN8').result,2.5);assert.equal(s.getCell('AO8').result,3.5);
  assert.equal(s.getCell('E6').fill.fgColor.argb,'F8E9E3');assert.equal(s.getCell('E6').dataValidation.type,'list');assert.equal(s.getCell('E6').dataValidation.formulae[0],'"X,N,P,KP,L"');assert.equal(s.getCell('AI4').font.bold,true);assert.equal(s.getCell('AI4').fill.fgColor.argb,'315B4D');assert.equal(s.views[0].ySplit,5);assert.equal(s.getColumn(3).width,25);assert.equal(wb.worksheets.length,2);assert.equal(wb.getWorksheet('Hướng dẫn').getCell('B3').value,'Đi làm đủ ngày: 1 công');
  const before=new ExcelJS.Workbook();await before.xlsx.load(original);assert.equal(before.getWorksheet('Chấm công').getCell('E6').value,null);
});

test('Generic spreadsheet edits preserve other sheets and recalculate safe arithmetic without stale unsupported results',async()=>{
  const original=await documentBuffer('xlsx',{sheets:[{name:'Values',rows:[['A','B','Formula'],[4,2,{formula:'A2/B2+1',result:3}],[null,null,{formula:'IF(A2>0,99,0)',result:99}],[null,null,{formula:'SUM(C2:C3)',result:102}]],styles:{A2:{fill:'EAF1EC',numFmt:'0.00'}},validations:[{range:'B2',type:'whole',operator:'greaterThan',formulae:[0]}]},{name:'Keep',rows:[['DO NOT CHANGE'],['Giữ nguyên']],columnWidths:[35]}]});
  const changed=await editSpreadsheet(original,{sheets:[{name:'Values',cells:{A2:10},columnWidths:[30,15,25]}]});const wb=new ExcelJS.Workbook();await wb.xlsx.load(changed);const s=wb.getWorksheet('Values');assert.equal(s.getCell('A2').value,10);assert.equal(s.getCell('B2').value,2);assert.equal(s.getCell('C2').result,6);assert.equal(s.getCell('C2').formula,'A2/B2+1');assert.equal(s.getCell('C3').formula,'IF(A2>0,99,0)');assert.equal(s.getCell('C3').result,undefined);assert.equal(s.getCell('C4').result,undefined);assert.equal(s.getCell('A2').fill.fgColor.argb,'EAF1EC');assert.equal(s.getCell('A2').numFmt,'0.00');assert.equal(s.getCell('B2').dataValidation.type,'whole');assert.equal(s.getColumn(1).width,30);assert.equal(wb.getWorksheet('Keep').getCell('A2').value,'Giữ nguyên');assert.equal(wb.getWorksheet('Keep').getColumn(1).width,35);const zip=await JSZip.loadAsync(changed);assert.match(await zip.file('xl/workbook.xml').async('string'),/fullCalcOnLoad="1"/);
});

test('Cyclic and division-by-zero formulas lose cached values instead of reporting stale successes',async()=>{
  const original=await documentBuffer('xlsx',{sheets:[{name:'Cycles',rows:[[{formula:'B1+1',result:7},{formula:'A1+1',result:8},{formula:'1/0',result:999},1]]}]});const changed=await editSpreadsheet(original,{sheets:[{name:'Cycles',cells:{D1:2}}]});const wb=new ExcelJS.Workbook();await wb.xlsx.load(changed);for(const address of ['A1','B1','C1'])assert.equal(wb.worksheets[0].getCell(address).result,undefined);assert.equal(wb.worksheets[0].getCell('D1').value,2);
});

test('Spreadsheet editing rejects missing sheets, extreme coordinates, invalid values and unsupported workbook features',async()=>{
  const original=await documentBuffer('xlsx',{sheets:[{name:'One',rows:[['Keep me'],[5]]}]});const invalid=[{}, {sheets:[]}, {sheets:[{name:'Missing',cells:{A1:1}}]}, {sheets:[{name:'One',cells:{A9999999:1}}]}, {sheets:[{name:'One',cells:{ZZZ1:1}}]}, {sheets:[{name:'One',cells:{A2:{formula:'A1',result:Infinity}}}]}, {sheets:[{name:'One',cells:{}}]}, {sheets:[{name:'One',columnWidths:[999]}]}, {sheets:[{name:'One',cells:{A1:1}},{name:'One',cells:{A2:2}}]}];for(const change of invalid)await assert.rejects(editSpreadsheet(original,change));await assert.rejects(editSpreadsheet(Buffer.from('not a workbook'),{sheets:[{name:'One',cells:{A1:1}}]}));const zip=await JSZip.loadAsync(original);zip.file('xl/charts/chart1.xml','<chart/>');await assert.rejects(editSpreadsheet(await zip.generateAsync({type:'nodebuffer'}),{sheets:[{name:'One',cells:{A1:1}}]}),/biểu đồ/);
});
