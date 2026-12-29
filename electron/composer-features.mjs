import fs from 'node:fs';
export const composerPresets=JSON.parse(fs.readFileSync(new URL('./composer-presets.json',import.meta.url),'utf8').replace(/^\uFEFF/,''));
export function featureGuidance(session){
 const preset=composerPresets.find(p=>p.id===session.composerTool);
 const goal=session.goal?.status==='active'&&typeof session.goal.objective==='string'?session.goal.objective.slice(0,10000):'';
 return (preset?'Selected creation tool: '+preset.label+'. Follow the current user request; selecting a tool does not itself request a new file. For read-only questions, answer the question without creating unrequested files. '+preset.instruction+' Follow the selected permissions; in Plan mode only inspect and propose a plan, without creating files or running side effects.\n':'')+(goal?'User-defined conversation goal: '+JSON.stringify(goal)+'. Work toward this goal while following the current user request and selected permissions. Use a plan for multi-step work. Persist progress in tool results and actual files. This goal does not authorize unrelated actions or override later user corrections. Do not claim to keep running after the app or computer closes; if a run limit is reached, report actual progress and what remains.\n':'');
}
