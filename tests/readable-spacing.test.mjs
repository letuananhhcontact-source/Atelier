import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/remarkReadableSpacing.ts',import.meta.url),'utf8');
const {remarkReadableSpacing}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpile(source,{target:ts.ScriptTarget.ES2023,module:ts.ModuleKind.ESNext})).toString('base64'));
test('Narrow spaces in Vietnamese bold prose display as ordinary spaces while original text remains intact',()=>{
 const original='26\u202ftháng\u202f11\u202fnăm\u202f2026',tree={type:'root',children:[{type:'paragraph',children:[{type:'strong',children:[{type:'text',value:original}]}]}]};remarkReadableSpacing()(tree);assert.equal(tree.children[0].children[0].children[0].value,'26 tháng 11 năm 2026');assert(original.includes('\u202f'));
});
test('Code, math, raw HTML and link destinations retain exact bytes',()=>{
 const literal='a\u202fb',tree={type:'root',children:[{type:'code',value:literal},{type:'inlineCode',value:literal},{type:'html',value:literal},{type:'math',value:literal},{type:'link',url:'https://example.org/'+literal,children:[{type:'text',value:literal}]}]};remarkReadableSpacing()(tree);for(const node of tree.children.slice(0,4))assert.equal(node.value,literal);assert.equal(tree.children[4].url,'https://example.org/'+literal);assert.equal(tree.children[4].children[0].value,'a b');
});
test('Already readable prose and Vietnamese diacritics remain unchanged',()=>{
 const text='Lễ Tạ Ơn — 26/11/2026.\nA  B\tC',tree={type:'root',children:[{type:'text',value:text}]};remarkReadableSpacing()(tree);assert.equal(tree.children[0].value,text);
});
