const { BrowserWindow } = require('electron');
class AtelierBrowser {
  constructor() { this.window = null;this.background=true; }
  ensure() {
    if(this.window&&!this.window.isDestroyed())return this.window;
    this.window=new BrowserWindow({show:!this.background,width:1180,height:840,title:'Atelier · Trình duyệt',autoHideMenuBar:true,webPreferences:{backgroundThrottling:false,partition:'persist:atelier-browser',nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
    this.window.webContents.session.setPermissionRequestHandler((_wc,_p,cb)=>cb(false));
    this.window.webContents.setWindowOpenHandler(({url})=>{if(/^https?:/.test(url))this.window.loadURL(url);return{action:'deny'};});
    this.window.webContents.on('will-navigate',(e,url)=>{if(!/^https?:/.test(url))e.preventDefault();});
    return this.window;
  }
  async act(name,args) {
    const win=this.ensure();const page=win.webContents;
    if(name==='browser_navigate'){
      const u=new URL(args.url);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw new Error('Chỉ chấp nhận URL http/https không chứa thông tin đăng nhập.');
      await page.loadURL(u.href);if(!this.background||args.show===true)win.showInactive();return this.act('browser_read',{});
    }
    if(!page.getURL()||page.getURL()==='about:blank')throw new Error('Mở một trang web trước.');
    if(name==='browser_read')return page.executeJavaScript(`(()=>{const controls=[...document.querySelectorAll('a,button,input,textarea,select,[role="button"]')].filter(e=>e.getBoundingClientRect().width&&e.getBoundingClientRect().height).slice(0,120).map((e,i)=>{e.setAttribute('data-atelier-id','a'+i);return{selector:'[data-atelier-id="a'+i+'"]',tag:e.tagName,type:e.type||'',label:(e.innerText||e.getAttribute('aria-label')||e.placeholder||'').slice(0,140),href:e.href||undefined}});return{url:location.href,title:document.title,text:document.body.innerText.slice(0,50000),controls}})()`);
    if(name==='browser_click'){
      const result=await page.executeJavaScript(`(()=>{const el=document.querySelector(${JSON.stringify(args.selector)});if(!el)throw new Error('Không tìm thấy phần tử');el.click();return{clicked:true}})()`);return result;
    }
    if(name==='browser_type')return page.executeJavaScript(`(()=>{const el=document.querySelector(${JSON.stringify(args.selector)});if(!el)throw new Error('Không tìm thấy ô nhập');if(el.type==='password')throw new Error('Hãy nhập mật khẩu thủ công trong trình duyệt');if(!['INPUT','TEXTAREA'].includes(el.tagName))throw new Error('Phần tử không phải ô nhập');const setter=Object.getOwnPropertyDescriptor(el.tagName==='INPUT'?HTMLInputElement.prototype:HTMLTextAreaElement.prototype,'value').set;setter.call(el,${JSON.stringify(args.text)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return{filled:true}})()`);
    if(name==='browser_screenshot'){
      const native=await page.capturePage();const image=native.resize({width:Math.min(native.getSize().width,1280)});
      return {__image:image.toPNG().toString('base64'),url:page.getURL()};
    }
    throw new Error('Công cụ trình duyệt không tồn tại.');
  }
  close(){if(this.window&&!this.window.isDestroyed())this.window.close();}
}
module.exports={AtelierBrowser};
