type MarkdownNode={type:string;value?:string;children?:MarkdownNode[]};

// Some models emit U+202F between Vietnamese words. Its narrow glyph makes
// bold prose look joined. Change presentation text only, never stored replies,
// inline/fenced code, raw HTML, math, URLs, tool arguments, or file contents.
export function remarkReadableSpacing(){
 return (tree:MarkdownNode)=>{
  const visit=(node:MarkdownNode)=>{
   if(node.type==='text'&&typeof node.value==='string')node.value=node.value.replace(/\u202f/g,' ');
   for(const child of node.children||[])visit(child);
  };
  visit(tree);
 };
}
