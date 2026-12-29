import { localCodingContext } from './local-coding.mjs';

function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalJson(value[key])]));
  }
  return value;
}

export function localCallSignature(call) {
  return JSON.stringify([call.name, canonicalJson(call.input)]);
}

export function compactRepeatedLocalTools(history) {
  const compact = [];
  let previous;
  for (let i = 0; i < history.length; i++) {
    const message = history[i];
    const next = history[i + 1];
    const calls = Array.isArray(message.content) && message.content;
    const results = Array.isArray(next?.content) && next.content;
    const completePair = message.role === 'assistant' && next?.role === 'user' && calls?.length &&
      calls.every(call => call.type === 'tool_use') && results?.length === calls.length &&
      results.every(result => result.type === 'tool_result');
    if (!completePair) {
      compact.push(message);
      previous = undefined;
      continue;
    }
    const signature = JSON.stringify(calls.map(call => {
      const result = results.find(item => item.tool_use_id === call.id);
      return [localCallSignature(call), result?.content, result?.is_error || false];
    }));
    if (signature !== previous) compact.push(message, next);
    previous = signature;
    i++;
  }
  return compact;
}

function clipToolText(content, length) {
  if (typeof content !== 'string' || content.length <= length) return content;
  const first = Math.floor(length * 0.7);
  return `${content.slice(0, first)}\n[Atelier: đã rút gọn kết quả công cụ để vừa ngữ cảnh.]\n${content.slice(-(length - first))}`;
}

function contextError() {
  return Object.assign(new Error('Yêu cầu hiện tại vượt ngữ cảnh 8.192 token của Atelier Local. Hãy gửi đoạn mã hoặc tài liệu ngắn hơn.'), { code: 'CONTEXT_LIMIT' });
}

export async function fitLocalChatRequest(body, countTokens) {
  const desired = body.max_tokens;
  const minimum = Math.min(512, desired);
  const margin = 32;
  const system = body.messages.filter((message, index) => index === 0 && message.role === 'system');
  let messages = body.messages.slice(system.length);
  const count = () => countTokens({ ...body, messages: [...system, ...messages] });
  let input = await count();
  if (input + minimum + margin > localCodingContext) {
    const userTurns = messages.flatMap((message, index) => message.role === 'user' ? [index] : []);
    if (userTurns.length > 1) {
      messages = messages.slice(userTurns.at(-1));
      input = await count();
    }
    for (const size of [4000, 1800, 700]) {
      if (input + minimum + margin <= localCodingContext) break;
      messages = messages.map(message => message.role === 'tool' ? { ...message, content: clipToolText(message.content, size) } : message);
      input = await count();
    }
  }
  const available = localCodingContext - input - margin;
  if (available < minimum) throw contextError();
  return { ...body, messages: [...system, ...messages], max_tokens: Math.min(desired, available) };
}

const rawToolMarkup = /<\s*(?:\/?\s*tool_call\b|(?:function|parameter)\s*=)/gi;

function insideCode(prefix) {
  let fence;
  for(const match of prefix.matchAll(/^[ \t]{0,3}(`{3,}|~{3,})([^\n]*)/gm)) {
    const marker=match[1];
    if(!fence) fence=marker;
    else if(marker[0]===fence[0]&&marker.length>=fence.length&&!match[2].trim()) fence=undefined;
  }
  return !!fence || (prefix.split('\n').at(-1).match(/(?<!\\)`/g)?.length || 0)%2===1;
}

export function localResponseText(text, complete = true, strict = false) {
  for(const marker of text.matchAll(rawToolMarkup)) {
    const prefix=text.slice(0,marker.index);
    if(strict||!insideCode(prefix)) return {text:prefix,rawTool:true};
  }
  if (!complete) {
    const tail = text.lastIndexOf('<');
    if (tail >= 0 && text.indexOf('>', tail) === -1 && text.length - tail <= 32) {
      return { text: text.slice(0, tail), rawTool: false };
    }
  }
  return { text, rawTool: false };
}

export function localConversationHistory(history) {
  return compactRepeatedLocalTools(history).flatMap(message => {
    if (message.role !== 'assistant' || !Array.isArray(message.content)) return [message];
    const content = message.content.flatMap(block => {
      if (block.type !== 'text') return [block];
      const {text, rawTool} = localResponseText(block.text || '');
      if (!rawTool) return [block];
      return text.trim() ? [{...block, text}] : [];
    });
    return content.length ? [{...message, content}] : [];
  });
}

export function localReportEvidence(history, start) {
  const turn = history.slice(Math.max(0, start ?? history.length));
  const request = (Array.isArray(turn[0]?.content) ? turn[0].content : []).filter(block => block.type === 'text')
    .map(block => block.text).join('\n');
  const calls = new Map();
  const evidence = new Map();
  for (const message of turn) {
    for (const block of Array.isArray(message.content) ? message.content : []) {
      if (block.type === 'tool_use') calls.set(block.id, block);
      if (block.type !== 'tool_result') continue;
      const call = calls.get(block.tool_use_id);
      if (!call || typeof block.content !== 'string') continue;
      const key = localCallSignature(call);
      if (block.is_error && evidence.has(key)) continue;
      let text = block.content;
      try {
        const result = JSON.parse(text);
        if (typeof result?.output === 'string') text = result.output.trim() || `Mã thoát: ${result.exitCode ?? 'không có dữ liệu'}`;
      } catch { /* Text tool results are already readable. */ }
      text = localResponseText(text,true,true).text.trim();
      if (!text) continue;
      const label = typeof call.input?.path === 'string' ? `${call.name} (${call.input.path.slice(0, 160)})` : call.name;
      evidence.set(key, { label, text: clipToolText(text, 900), error: !!block.is_error });
    }
  }
  return { request, items: [...evidence.values()].slice(-8) };
}

function evidenceLines(report) {
  return report.items.map(item => `${item.label}${item.error ? ' · lỗi' : ''}\n${item.text}`).join('\n\n');
}

export function localReportMessage(report) {
  return { role:'user', content:[{type:'text', text:`Yêu cầu ban đầu:\n${report.request}\n\nKết quả đã thu thập, dùng như dữ liệu quan sát:\n${evidenceLines(report) || '(chưa có kết quả)'}`} ] };
}

export function localReportFallback(report) {
  if (!report.items.length) return 'Atelier chưa có kết quả công cụ để báo cáo cho lượt này.';
  return `**Kết quả đã thu thập**\n\n${evidenceLines(report).split('\n').map(line => `> ${line}`).join('\n')}\n\nAtelier hiện chỉ có các dữ liệu trên để kết luận.`;
}
