import { randomUUID } from 'node:crypto';

export const model = process.env.OPENAI_MODEL || 'gpt-6.2-sol';

export function generationSettings(name, configured = process.env.OPENAI_REASONING_EFFORT) {
  const reasoningModel = /^(gpt-[56](?:[.-]|$)|o[134](?:-|$))/i.test(name);
  const effort = configured || (reasoningModel ? 'medium' : 'omit');
  if (!['omit','low','medium','high'].includes(effort)) {
    throw Error('Set OPENAI_REASONING_EFFORT to low, medium, high or omit.');
  }
  return { max_output_tokens: 8192,
    ...(reasoningModel && effort !== 'omit' ? {reasoning: {effort}} : {}) };
}

function safeToken(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.:-]{1,160}$/.test(value) ||
      /sk-/i.test(value) || (process.env.OPENAI_API_KEY && value.includes(process.env.OPENAI_API_KEY))) return null;
  return value;
}

function classify(status, code) {
  if (status === 401) return 'authentication';
  if (status === 402 || ['insufficient_quota', 'billing_hard_limit_reached', 'billing_not_active'].includes(code)) return 'billing/quota';
  if (code === 'model_not_found' || code === 'model_access_denied') return 'model access or unknown model';
  if (status === 403) return 'access denied (project, key permissions, or region)';
  if (status === 429) return 'rate limit';
  if (status === 408 || status === 504) return 'upstream timeout';
  if (status === 400 || status === 422) return 'malformed or unsupported request';
  return 'upstream HTTP failure';
}

function networkCodes(error, found = new Set()) {
  if (!error || found.size >= 12) return found;
  const code = safeToken(error.code);
  if (code) found.add(code);
  if (error.cause) networkCodes(error.cause, found);
  for (const cause of error.errors || []) networkCodes(cause, found);
  return found;
}

export async function apiRequest(type, payload, timeoutMs = payload ? 180000 : 60000) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw Error('Set OPENAI_API_KEY on the server.');
  const clientId = randomUUID();
  const start = performance.now();
  const signal = AbortSignal.timeout(timeoutMs);
  let status = null, requestId = null, stage = 'awaiting headers';
  function log(event, extra = {}) {
    console.error(JSON.stringify({ event, type, model: safeToken(model), clientId,
      elapsedMs: Math.round(performance.now() - start), stage, status, requestId, ...extra }));
  }
  log('openai.start');
  let data, response;
  try {
    response = await fetch('https://api.openai.com/v1/' + (payload ? 'responses' : 'models'), {
      method: payload ? 'POST' : 'GET', redirect: 'error', signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json',
        'X-Client-Request-Id': clientId },
      body: payload ? JSON.stringify({ ...generationSettings(model), ...payload }) : undefined
    });
    status = response.status;
    requestId = safeToken(response.headers.get('x-request-id'));
    stage = 'reading body';
    log('openai.headers');
    const raw = await response.text();
    try { data = JSON.parse(raw); } catch { /* Preserve HTTP status on non-JSON gateway errors. */ }
  } catch (error) {
    const codes = [...networkCodes(error)];
    let category = 'connectivity or interrupted transfer';
    if (signal.aborted) category = payload ? 'generation request deadline exceeded' : 'connectivity probe deadline exceeded';
    if (codes.includes('UND_ERR_CONNECT_TIMEOUT')) category = 'connection timeout';
    log('openai.failure', { category, networkCodes: codes, errorName: safeToken(error.name) });
    throw Error('OpenAI: ' + category + ' (' + stage + '). See terminal diagnostics.');
  }
  stage = 'response received';
  const apiCode = safeToken(data?.error?.code);
  let category;
  if (!response.ok || data?.error) category = classify(status, apiCode ?? data?.error?.type);
  else if (!data || (payload && (data.status === 'incomplete' ||
      !data.output?.some(item => item.content?.some(c => c.type === 'output_text' && c.text?.trim()))))) {
    category = 'incomplete or unusable API response';
  } else if (!payload && !Array.isArray(data.data)) category = 'invalid models response';
  if (category) {
    log('openai.failure', { category, apiCode, apiType: safeToken(data?.error?.type),
      parameter: safeToken(data?.error?.param), reason: safeToken(data?.incomplete_details?.reason) });
    throw Error('OpenAI: ' + category + ' (HTTP ' + status + '). See terminal diagnostics.');
  }
  log('openai.complete');
  return data;
}
