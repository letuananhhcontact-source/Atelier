// Window-local shortcuts: physical codes survive keyboard layouts and IMEs.
function shortcutAction(input){
 if(!['keyDown','rawKeyDown'].includes(input.type)||!(input.control||input.meta)||input.alt||input.shift||input.isAutoRepeat)return null;
 const key=input.code==='KeyN'?'n':input.code==='KeyK'?'k':String(input.key||'').toLowerCase();
 return key==='n'?'new-chat':key==='k'?'search':null;
}
module.exports={shortcutAction};
