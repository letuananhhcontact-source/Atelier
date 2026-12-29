export const nvidiaProvider = 'nvidia';
export const nvidiaCredentialFile = 'nvidia-api-key.enc';
export const nvidiaModel = 'moonshotai/kimi-k3.1-pro';
export const nvidiaContext = 1048576;
export const nvidiaMaxOutput = 16384;
export const nvidiaSpec = Object.freeze({
  name: 'NVIDIA NIM',
  url: 'https://integrate.api.nvidia.com/v1/chat/completions',
  site: 'https://build.nvidia.com/moonshotai/kimi-k3_1-pro/build',
  models: [{id:nvidiaModel,display_name:'Kimi K3.1 Pro'}],
  returned: [nvidiaModel],
});

export function nvidiaKey(value) {
  const key = typeof value === 'string' ? value.trim() : '';
  if (!/^nvapi-[A-Za-z0-9_-]{12,500}$/.test(key)) throw new Error('Nhập API key hợp lệ từ NVIDIA Build (nvapi-…).');
  return key;
}
