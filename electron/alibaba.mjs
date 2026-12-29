export const alibabaProvider = 'alibaba';
export const alibabaCredentialFile = 'alibaba-api-key.enc';
export const alibabaModel = 'qwen3.7-max';
export const alibabaContext = 1000000;
export const alibabaMaxOutput = 16384;
export const alibabaSpec = Object.freeze({
  name: 'Alibaba Model Studio · Singapore',
  site: 'https://modelstudio.console.alibabacloud.com/ap-southeast-1/model/experience/text',
  models: [{id:alibabaModel,display_name:'Qwen3.7-Max'}],
  returned: [alibabaModel,'qwen3.7-max-2026-05-20'],
});

export function alibabaWorkspaceId(value) {
  const id = typeof value === 'string' ? value.trim() : '';
  if (!/^llm-[a-z0-9]{1,59}$/.test(id)) throw new Error('Nhập Workspace ID Singapore từ mục API Access (llm-…).');
  return id;
}

export function alibabaKey(value) {
  const key = typeof value === 'string' ? value.trim() : '';
  if (!/^sk-[A-Za-z0-9_-]{12,500}$/.test(key) || key.startsWith('sk-ant-')) throw new Error('Nhập API key Singapore từ Alibaba Model Studio (sk-…).');
  return key;
}

export function alibabaEndpoint(workspaceId) {
  return 'https://'+alibabaWorkspaceId(workspaceId)+'.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/chat/completions';
}
