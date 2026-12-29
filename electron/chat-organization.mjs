function editableSession(store,id,isBusy=()=>false){
 const session=store.session(id);
 if(isBusy(id)||['running','approval'].includes(session.status))throw new Error('Dừng tác vụ trước khi sắp xếp hoặc xóa cuộc trò chuyện.');
 if(session.sqlPending)throw new Error('Hãy xác nhận truy vấn đang chờ trước khi sắp xếp hoặc xóa cuộc trò chuyện.');
 return session;
}
export function moveChat(store,{id,projectId},isBusy){
 const session=editableSession(store,id,isBusy);
 if(typeof projectId!=='string'||projectId&& !store.state.projects.some(p=>p.id===projectId))throw new Error('Không tìm thấy dự án.');
 session.projectId=projectId;session.updatedAt=Date.now();
 // Project membership supplies instructions. Moving a chat never relocates its
 // working files or rewrites tool history and artifact paths.
 store.save();return session;
}
export function checkDeleteChat(store,id,isBusy){
 const session=editableSession(store,id,isBusy);
 if(store.state.schedules.some(task=>task.sessionId===id&&task.running))throw new Error('Lịch công việc của cuộc trò chuyện này đang chạy.');
 return session;
}
export function deleteChat(store,id,isBusy){
 checkDeleteChat(store,id,isBusy);
 store.state.sessions=store.state.sessions.filter(s=>s.id!==id);
 store.state.schedules=store.state.schedules.filter(task=>task.sessionId!==id);
 store.save();return {deletedId:id};
}
export function deleteProject(store,id,isBusy){
 if(!store.state.projects.some(p=>p.id===id))throw new Error('Không tìm thấy dự án.');
 const chats=store.state.sessions.filter(s=>s.projectId===id);
 for(const chat of chats)checkDeleteChat(store,chat.id,isBusy);
 for(const chat of chats)chat.projectId='';
 store.state.projects=store.state.projects.filter(p=>p.id!==id);
 store.save();return {deletedId:id,chatsKept:chats.length};
}
