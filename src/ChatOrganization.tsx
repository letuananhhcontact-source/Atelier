import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Folder,FolderPlus,Plus,DotsThree,Trash,ArrowRight,ArrowLeft,Check,Star,MagnifyingGlass,ChatCircle,Briefcase,Code,PushPin,PencilSimple} from '@phosphor-icons/react';
import type {Mode,Project,Session,Workspace} from './types';
import './ChatOrganization.css';
export type ChatMenuTarget={id:string;x:number;y:number;trigger:HTMLElement};
const busy=(session:Session)=>['running','approval'].includes(session.status)||!!session.sqlPending;
const chatDragType='application/x-atelier-chat';
let draggedChatId:string|null=null;
export function ChatRow({session,selected,onOpen,onMenu}:{session:Session;selected:boolean;onOpen:()=>void;onMenu:(target:ChatMenuTarget)=>void}){
 const [dragging,setDragging]=useState(false);const dragEnded=useRef(0);
 const menu=(x:number,y:number,trigger:HTMLElement)=>{const rect=trigger.getBoundingClientRect();onMenu({id:session.id,x:Number.isFinite(x)?x:rect.right,y:Number.isFinite(y)?y:rect.bottom,trigger});};
 return <div className={'history-row '+(dragging?'chat-dragging':'')} data-testid="chat-row" data-session-id={session.id} onContextMenu={event=>{event.preventDefault();menu(event.clientX,event.clientY,event.currentTarget.querySelector('button')!);}}>
  <button draggable={!busy(session)} onDragStart={event=>{if(busy(session)){event.preventDefault();return;}draggedChatId=session.id;event.dataTransfer.setData(chatDragType,session.id);event.dataTransfer.effectAllowed='move';setDragging(true);}} onDragEnd={()=>{draggedChatId=null;setDragging(false);dragEnded.current=Date.now();}} className={'history-item '+(selected?'selected':'')} title={session.title} onClick={()=>{if(Date.now()-dragEnded.current>250)onOpen();}} onKeyDown={event=>{if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){event.preventDefault();const rect=event.currentTarget.getBoundingClientRect();menu(rect.left+30,rect.bottom,event.currentTarget);}}}>
   {session.pinned?<PushPin size={13}/>:session.mode==='chat'?<ChatCircle size={15}/>:session.mode==='work'?<Briefcase size={15}/>:<Code size={15}/>}<span>{session.title}</span>{['running','approval'].includes(session.status)&&<span className="status-dot pulse"/>}
  </button>
  <button className="chat-more" aria-label={'Tùy chọn cuộc trò chuyện: '+session.title} title="Tùy chọn cuộc trò chuyện" aria-haspopup="menu" onClick={event=>{const rect=event.currentTarget.getBoundingClientRect();menu(rect.right,rect.bottom,event.currentTarget);}}><DotsThree size={18}/></button>
 </div>;
}
export function ChatContextMenu({target,session,onClose,onMove,onDelete}:{target:ChatMenuTarget;session:Session;onClose:()=>void;onMove:()=>void;onDelete:()=>void}){
 const ref=useRef<HTMLDivElement>(null),[position,setPosition]=useState({x:target.x,y:target.y});
 const blocked=busy(session);
 useLayoutEffect(()=>{const rect=ref.current?.getBoundingClientRect();if(rect)setPosition({x:Math.max(10,Math.min(target.x,innerWidth-rect.width-10)),y:Math.max(10,Math.min(target.y,innerHeight-rect.height-10))});(ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')||ref.current)?.focus();},[target]);
 useEffect(()=>{const pointer=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))onClose();};const close=()=>onClose();document.addEventListener('pointerdown',pointer);window.addEventListener('resize',close);window.addEventListener('scroll',close,true);return()=>{document.removeEventListener('pointerdown',pointer);window.removeEventListener('resize',close);window.removeEventListener('scroll',close,true);};},[onClose]);
 return createPortal(<div ref={ref} tabIndex={-1} className="chat-context-menu" role="menu" aria-label="Tùy chọn cuộc trò chuyện" style={{left:position.x,top:position.y}} onKeyDown={event=>{
  const buttons=[...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
  if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;buttons[next]?.focus();}
  if(event.key==='Escape'||event.key==='Tab'){if(event.key==='Escape')event.preventDefault();onClose();target.trigger.focus();}
 }}>
  <div className="chat-menu-title">{session.title}</div>
  <button role="menuitem" disabled={blocked} onClick={onMove}><FolderPlus size={17}/>Chuyển vào dự án<ArrowRight size={13}/></button>
  <button role="menuitem" disabled={blocked} className="destructive" onClick={onDelete}><Trash size={17}/>Xóa cuộc trò chuyện</button>
  {blocked&&<p>Dừng tác vụ hoặc xác nhận truy vấn đang chờ để tiếp tục.</p>}
 </div>,document.body);
}
const orderedProjects=(projects:Project[])=>[...projects].sort((a,b)=>Number(!!b.starred)-Number(!!a.starred)||(b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0));
export function SidebarProjects({projects,sessions,selected,onOpen,onCreate,onAll,onDropChat,onDelete}:{projects:Project[];sessions:Session[];selected:string|null;onOpen:(id:string)=>void;onCreate:()=>void;onAll:()=>void;onDropChat:(id:string,projectId:string)=>void;onDelete:(project:Project)=>void}){
 const [dropTarget,setDropTarget]=useState<string|null>(null);
 const canDrop=(projectId:string)=>{const chat=sessions.find(s=>s.id===draggedChatId);return !!chat&&!busy(chat)&&chat.projectId!==projectId;};
 useEffect(()=>{const reset=()=>setDropTarget(null);window.addEventListener('dragend',reset);window.addEventListener('drop',reset);return()=>{window.removeEventListener('dragend',reset);window.removeEventListener('drop',reset);};},[]);
 return <section className="sidebar-projects" aria-label="Dự án ở thanh bên"><div className="sidebar-projects-head"><button onClick={onAll}>Dự án <span>{projects.length||''}</span></button><button aria-label="Tạo dự án mới" title="Tạo dự án mới" onClick={onCreate}><Plus size={16}/></button></div>
 <div className="sidebar-projects-list">{orderedProjects(projects).slice(0,6).map(project=><div className="sidebar-project-row" key={project.id}><button className={'sidebar-project '+(selected===project.id?'selected':'')+(dropTarget===project.id?' project-drop-target':'')} onDragOver={event=>{if(event.dataTransfer.types.includes(chatDragType)&&canDrop(project.id)){event.preventDefault();event.dataTransfer.dropEffect='move';setDropTarget(project.id);}else{event.dataTransfer.dropEffect='none';setDropTarget(null);}}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setDropTarget(null);}} onDrop={event=>{event.preventDefault();event.stopPropagation();const id=event.dataTransfer.getData(chatDragType);const valid=id===draggedChatId&&canDrop(project.id);draggedChatId=null;setDropTarget(null);if(valid)onDropChat(id,project.id);}} onClick={()=>onOpen(project.id)} title={dropTarget===project.id?'Thả để chuyển vào '+project.name:project.name}><Folder size={16}/><span>{project.name}</span>{dropTarget===project.id?<ArrowRight size={14}/>:project.starred?<Star className="project-star-mark" size={12} weight="fill"/>:<small>{sessions.filter(s=>s.projectId===project.id&&!s.archived).length||''}</small>}</button><button className="project-delete-action" aria-label={'Xóa dự án: '+project.name} title="Xóa dự án" onClick={()=>onDelete(project)}><Trash size={15}/></button></div>)}{!projects.length&&<button className="sidebar-project-empty" onClick={onCreate}><Plus size={14}/>Tạo dự án đầu tiên</button>}</div>
 {projects.length>6&&<button className="sidebar-project-all" onClick={onAll}>Xem tất cả dự án <ArrowRight size={13}/></button>}
 </section>;
}
export function ProjectsPage({ws,projectId,onOpenProject,onOpenChat,onNewChat,onCreate,onEdit,onStar,onMenu}:{ws:Workspace;projectId:string;onOpenProject:(id:string)=>void;onOpenChat:(s:Session)=>void;onNewChat:(mode:Mode,id:string)=>void;onCreate:()=>void;onEdit:(p:Project)=>void;onStar:(p:Project)=>void;onMenu:(target:ChatMenuTarget)=>void}){
 const [query,setQuery]=useState('');
 const project=ws.projects.find(p=>p.id===projectId),find=query.trim().toLocaleLowerCase();
 const chats=project?ws.sessions.filter(s=>s.projectId===project.id&&!s.archived&&(!find||s.title.toLocaleLowerCase().includes(find))).sort((a,b)=>b.updatedAt-a.updatedAt):[];
 const projects=orderedProjects(ws.projects).filter(p=>!find||p.name.toLocaleLowerCase().includes(find));
 return <section className="projects-page" aria-label={project?'Dự án: '+project.name:'Tất cả dự án'}>
  <div className="projects-page-inner"><div className="projects-page-nav">{project?<button onClick={()=>onOpenProject('')}><ArrowLeft size={15}/>Tất cả dự án</button>:<span>KHÔNG GIAN LÀM VIỆC</span>}<button className="secondary compact" onClick={onCreate}><Plus size={16}/>Dự án mới</button></div>
  {project?<>
   <header className="project-detail-heading"><div className="project-heading-icon"><Folder size={27}/></div><div><h1>{project.name}</h1><p>{ws.sessions.filter(s=>s.projectId===project.id&&!s.archived).length} cuộc trò chuyện</p></div><button className={'project-star-button '+(project.starred?'starred':'')} onClick={()=>onStar(project)} aria-label={project.starred?'Bỏ gắn sao dự án':'Gắn sao dự án'} title={project.starred?'Bỏ gắn sao':'Gắn sao'}><Star weight={project.starred?'fill':'regular'} size={20}/></button></header>
   <div className="project-actions"><button className="primary" onClick={()=>onNewChat('chat',project.id)}><Plus size={17}/>Cuộc trò chuyện mới</button><button className="secondary" onClick={()=>onNewChat('work',project.id)}><Briefcase size={16}/>Work</button><button className="secondary" onClick={()=>onNewChat('code',project.id)}><Code size={16}/>Code</button></div>
   <div className="project-instructions"><div><strong>Chỉ dẫn cho dự án</strong><button className="text-button" onClick={()=>onEdit(project)}><PencilSimple size={14}/>{project.instructions?'Chỉnh sửa':'Thêm chỉ dẫn'}</button></div>{project.instructions&&<p>{project.instructions}</p>}{!project.instructions&&<p>Thêm ngữ cảnh và cách trả lời cho các cuộc trò chuyện trong dự án.</p>}</div>
   <div className="project-chats-heading"><h2>Cuộc trò chuyện</h2><label className="project-search"><MagnifyingGlass size={16}/><input aria-label="Tìm trong dự án" placeholder="Tìm cuộc trò chuyện…" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
   <div className="project-chats">{chats.map(session=><ChatRow key={session.id} session={session} selected={false} onOpen={()=>onOpenChat(session)} onMenu={onMenu}/>)}{!chats.length&&<div className="projects-empty"><ChatCircle size={28}/><h3>{query?'Không tìm thấy cuộc trò chuyện':'Bắt đầu cuộc trò chuyện đầu tiên'}</h3><p>{query?'Thử một tên khác.':'Tạo chat mới hoặc chuyển một cuộc trò chuyện vào dự án này.'}</p></div>}</div>
  </>:<>
   <h1>Dự án của bạn</h1><p className="projects-intro">Tập hợp các cuộc trò chuyện và chỉ dẫn cho từng công việc.</p>
   <label className="project-search projects-search-all"><MagnifyingGlass size={18}/><input aria-label="Tìm dự án" placeholder="Tìm dự án…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <div className="projects-grid">{projects.map(p=><article className="project-card" key={p.id}><button className="project-card-open" onClick={()=>onOpenProject(p.id)}><Folder size={25}/><h2>{p.name}</h2><p>{p.instructions||'Thêm chỉ dẫn, bắt đầu trò chuyện và cùng hoàn thành công việc.'}</p><span>{ws.sessions.filter(s=>s.projectId===p.id&&!s.archived).length} cuộc trò chuyện <ArrowRight size={15}/></span></button><button className={'project-card-star '+(p.starred?'starred':'')} onClick={()=>onStar(p)} aria-label={(p.starred?'Bỏ gắn sao: ':'Gắn sao: ')+p.name}><Star size={18} weight={p.starred?'fill':'regular'}/></button></article>)}</div>
   {!projects.length&&<div className="projects-empty"><FolderPlus size={36}/><h3>{query?'Không tìm thấy dự án':'Một nơi cho mỗi công việc'}</h3><p>{query?'Thử tìm bằng tên khác.':'Tạo dự án để nhóm chat và lưu chỉ dẫn dùng chung.'}</p>{!query&&<button className="primary" onClick={onCreate}><Plus size={17}/>Tạo dự án</button>}</div>}
  </>}
  </div>
 </section>;
}
export function MoveChatPicker({session,projects,onMove}:{session:Session;projects:Project[];onMove:(projectId:string)=>Promise<void>}){
 const [query,setQuery]=useState(''),[pending,setPending]=useState(false),[error,setError]=useState('');
 const move=async(id:string)=>{setPending(true);setError('');try{await onMove(id);}catch(e:any){setError(e.message);}finally{setPending(false);}};
 const filtered=orderedProjects(projects).filter(p=>p.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 return <div className="move-chat-picker"><p>Chọn dự án cho <strong>{session.title}</strong>. Chỉ dẫn của dự án sẽ được dùng từ lượt tiếp theo.</p><label className="project-search"><MagnifyingGlass size={17}/><input autoFocus aria-label="Tìm dự án để chuyển chat" placeholder="Tìm dự án…" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="move-project-options">
  {!query&&<button disabled={pending||!session.projectId} onClick={()=>move('')}><ChatCircle size={19}/><span>Không thuộc dự án</span>{!session.projectId&&<Check size={17}/>}</button>}
  {filtered.map(p=><button key={p.id} disabled={pending||session.projectId===p.id} onClick={()=>move(p.id)}><Folder size={19}/><span>{p.name}</span>{session.projectId===p.id&&<Check size={17}/>}</button>)}
  {!filtered.length&&<p className="empty-panel">{projects.length?'Không tìm thấy dự án.':'Tạo dự án bằng dấu + ở thanh bên để sắp xếp chat.'}</p>}
 </div>{error&&<p className="inline-status" role="alert">{error}</p>}</div>;
}
