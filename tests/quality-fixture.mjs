import fs from 'node:fs/promises';
import path from 'node:path';
import PptxGenJS from 'pptxgenjs';
import {saveDesign,inspectQuality,renderQuality} from '../electron/artifact-quality.mjs';
export async function solarQualityFixture(folder,{render=true}={}){
 await fs.mkdir(folder,{recursive:true});
 const palette={background:'101722',ink:'F5F0E7',muted:'A8B5C5',gold:'EFC16B',blue:'649CCE',line:'344459'};
 await saveDesign(folder,{title:'Hệ Mặt Trời',audience:'Học sinh trung học',purpose:'Giải thích cấu trúc và cảm nhận quy mô',style:'Biên tập khoa học, nền than xanh, chữ lớn, sơ đồ có khoảng thở',palette:Object.values(palette),typography:{heading:'Aptos Display',body:'Aptos'},spacing:'Lề 0.65 inch; lưới 12 cột; một thông điệp chính mỗi slide',outline:['Một ngôi sao, tám thế giới','Hai họ hành tinh','Khoảng cách không đồng đều'],components:['Nhãn chương nhỏ màu vàng','Tiêu đề lớn bên trái','Số trang và chú thích dữ liệu','Sơ đồ hành tinh editable']});
 const p=new PptxGenJS();p.layout='LAYOUT_WIDE';p.author='Atelier quality fixture';p.subject='Deterministic visual acceptance fixture';p.title='Hệ Mặt Trời';p.lang='vi-VN';p.theme={headFontFace:'Aptos Display',bodyFontFace:'Aptos',lang:'vi-VN'};
 const text=(s,t,x,y,w,h,size=20,color=palette.ink,bold=false)=>s.addText(t,{x,y,w,h,fontSize:size,fontFace:bold?'Aptos Display':'Aptos',bold,color,margin:0,breakLine:false,fit:'shrink',paraSpaceAfterPt:0});
 const base=(index,kicker)=>{const s=p.addSlide();s.background={color:palette.background};text(s,kicker,.65,.45,11,.3,15,palette.gold,true);s.addShape(p.ShapeType.line,{x:.65,y:6.94,w:12.03,h:0,line:{color:palette.line,width:.8}});text(s,'BẢN ĐỒ CỦA MỘT HỆ SAO',.65,7.08,8,.22,14,palette.muted);text(s,String(index).padStart(2,'0'),12.1,7.04,.55,.26,14,palette.muted);return s;};
 const planet=(s,x,y,r,color)=>{s.addShape(p.ShapeType.ellipse,{x:x-r,y:y-r,w:r*2,h:r*2,line:{color,width:0},fill:{color}});s.addShape(p.ShapeType.ellipse,{x:x-r*.82,y:y-r*.88,w:r*1.0,h:r*1.0,line:{color,transparency:100},fill:{color:'FFFFFF',transparency:89}});};
 let s=base(1,'01 / KHỞI ĐẦU TỪ MỘT NGÔI SAO');
 text(s,'Một Mặt Trời.\nTám thế giới.',.65,1.34,7,1.75,46,palette.ink,true);
 text(s,'Cùng quay quanh một ngôi sao,\nnhưng mỗi hành tinh là một câu chuyện khác.',.68,3.38,6,1.05,23,palette.muted);
 text(s,'HỆ MẶT TRỜI',.68,5.54,5,.4,18,palette.gold,true);
 s.addShape(p.ShapeType.ellipse,{x:8.05,y:.95,w:5.25,h:5.25,line:{color:'E59A42',transparency:100},fill:{color:'C56A2D',transparency:79}});
 s.addShape(p.ShapeType.ellipse,{x:8.35,y:1.25,w:4.65,h:4.65,line:{color:'EFC16B',transparency:100},fill:{color:'EFC16B'}});
 s.addShape(p.ShapeType.ellipse,{x:8.75,y:1.68,w:3.82,h:3.82,line:{color:'F5DFA6',transparency:100},fill:{color:'F5DFA6'}});
 s.addShape(p.ShapeType.line,{x:7.2,y:5.95,w:4.75,h:0,line:{color:palette.muted,width:1}});text(s,'MẶT TRỜI',7.2,6.05,3,.3,16,palette.ink,true);
 s=base(2,'02 / NHÌN THEO THÀNH PHẦN');text(s,'Hai họ hành tinh',.65,1.05,11,.7,36,palette.ink,true);
 text(s,'BỀ MẶT ĐÁ',.65,2.15,5,.35,17,palette.gold,true);text(s,'BỐN THẾ GIỚI KHỔNG LỒ',7.1,2.15,5.5,.35,17,palette.blue,true);
 s.addShape(p.ShapeType.line,{x:6.55,y:2.15,w:0,h:3.85,line:{color:palette.line,width:1}});
 const rocky=[['Thủy','9C948A'],['Kim','D5B17F'],['Trái Đất','4C8EC5'],['Hỏa','C36946']];rocky.forEach(([name,color],i)=>{const x=1.05+i*1.35;planet(s,x,3.75,.25+i*.03,color);text(s,name,x-.55,4.37,1.1,.35,16,palette.ink,true);});
 const giant=[['Mộc','C9A783'],['Thổ','D6C798'],['Thiên Vương','8DBFC4'],['Hải Vương','477EBE']];giant.forEach(([name,color],i)=>{const x=7.7+i*1.4;planet(s,x,3.75,i===0?.48:i===1?.43:.33,color);if(i===1)s.addShape(p.ShapeType.ellipse,{x:x-.65,y:3.6,w:1.3,h:.3,rotate:330,line:{color:'E1D4AC',width:2},fill:{color:palette.background,transparency:100}});text(s,name,x-.65,4.48,1.3,.65,16,palette.ink,true);});
 text(s,'Nhỏ hơn, đặc hơn; có bề mặt rắn.',.65,5.55,5.5,.65,22,palette.muted);text(s,'Khí hoặc băng chiếm vai trò lớn;\nkhông có bề mặt rắn giống Trái Đất.',7.1,5.43,5.5,.85,22,palette.muted);text(s,'Kích thước trong sơ đồ được giản lược để dễ so sánh.',.65,6.48,11,.3,14,palette.muted);
 s=base(3,'03 / CẢM NHẬN QUY MÔ');text(s,'Khoảng cách giãn rộng',.65,1.04,11,.75,36,palette.ink,true);text(s,'Một đơn vị thiên văn (AU) là khoảng cách trung bình từ Trái Đất đến Mặt Trời.',.65,2.03,11.6,.65,22,palette.muted);
 const points=[['Trái Đất','1 AU',1,'4C8EC5'],['Mộc','5,2 AU',5.2,'C9A783'],['Thổ','9,6 AU',9.6,'D6C798'],['Hải Vương','30 AU',30,'477EBE']];s.addShape(p.ShapeType.line,{x:.85,y:4.13,w:11.55,h:0,line:{color:palette.line,width:2}});planet(s,.85,4.13,.15,palette.gold);
 points.forEach(([name,label,distance,color])=>{const x=.85+distance/30*11.1;planet(s,x,4.13,.12,color);const above=distance===1||distance===9.6;text(s,name,Math.min(10.85,Math.max(.65,x-.35)),above?3.1:4.65,2,.32,18,palette.ink,true);text(s,label,Math.min(10.85,Math.max(.65,x-.35)),above?3.5:5.05,2,.32,17,palette.gold);});
 text(s,'Ánh sáng Mặt Trời đến Trái Đất sau khoảng 8 phút,\nnhưng cần hơn 4 giờ để tới Hải Vương.',.65,5.55,11.7,.8,22,palette.ink);text(s,'Khoảng cách trung bình, làm tròn. Trục khoảng cách tuyến tính; kích thước hành tinh không theo tỉ lệ.',.65,6.55,11.9,.22,14,palette.muted);
 const file=path.join(folder,'He-Mat-Troi-quality-fixture.pptx');await p.writeFile({fileName:file});const inspection=await inspectQuality({folder},path.basename(file));await fs.writeFile(path.join(folder,'structure.json'),JSON.stringify(inspection,null,2));const rendered=render?await renderQuality({folder},path.basename(file),{maxPages:3}):null;return {file,inspection,rendered};
}
if(process.argv[1]===new URL(import.meta.url).pathname.replace(/^\/(\w:)/,'$1').replaceAll('/',path.sep)){const folder=path.resolve('test-results','solar-quality-'+Date.now());const result=await solarQualityFixture(folder);console.log(JSON.stringify({file:result.file,issues:result.inspection.issues,rendered:result.rendered},null,2));}
