process.env.NODE_ENV = 'test';
process.env.USE_LOCAL_DB = 'true';
process.env.NVIDIA_API_KEY = 'test-nvidia-key';
process.env.OPENROUTER_AI_API_KEY = 'must-not-be-used';
process.env.DELOITTE_AI_API_KEY = 'must-not-be-used';
process.env.JWT_SECRET = 'test-nvidia-route-secret-at-least-32-characters';

const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');
const { sequelize, User } = require('../models/index');
const { app } = require('../server');

async function listen(server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

async function main() {
  await sequelize.sync();
  await User.create({ id: 'nvidia-test-user', name: 'NVIDIA Tester', email: 'nvidia-tester@example.test', role: 'user', status: 'active' });
  let attempts = 0;
  let failAll = false;
  const upstream = http.createServer(async (req, res) => {
    assert.equal(req.url, '/v1/chat/completions');
    assert.equal(req.headers.authorization, 'Bearer test-nvidia-key');
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    assert.equal(body.model, 'nvidia/nemotron-3.5-lightning-30b-a3b');
    assert.equal(body.stream, false);
    assert.equal(body.chat_template_kwargs.enable_thinking, true);
    assert.equal(body.chat_template_kwargs.force_nonempty_content, true);
    assert.equal('reasoning_budget' in body, false, 'NVIDIA Ultra rejects reasoning_budget');
    assert.equal(body.tools.length, 1);
    assert.equal(body.messages[0].content, 'Say ready');
    attempts++;
    res.setHeader('Content-Type', 'application/json');
    if (attempts === 1 || failAll) { res.statusCode = attempts === 1 ? 200 : 500; res.end(JSON.stringify({ error: { code: 503, message: 'Service temporarily overloaded' } })); return; }
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'READY' } }] }));
  });
  const upstreamBase = await listen(upstream);
  process.env.NVIDIA_BASE_URL = `${upstreamBase}/v1`;
  const fallback = http.createServer((_req, res) => { res.statusCode = 500; res.end('Fallback must not be called'); });
  const fallbackBase = await listen(fallback);
  process.env.OPENROUTER_AI_GATEWAY_URL = `${fallbackBase}/chat/completions`;
  process.env.DELOITTE_AI_GATEWAY_URL = `${fallbackBase}/chat/completions`;
  const server = http.createServer(app);
  const base = await listen(server);
  try {
    const status = await (await fetch(`${base}/api/ai/status`)).json();
    assert.equal(status.nvidiaConfigured, true);
    assert.equal(status.model, 'nvidia/nemotron-3.5-lightning-30b-a3b');
    const denied = await fetch(`${base}/api/ai/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(denied.status, 401);
    const headers = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + jwt.sign({ id: 'nvidia-test-user' }, process.env.JWT_SECRET)
    };
    const body = JSON.stringify({ model: 'google/gemini-2.5-flash', stream: true, reasoning_budget: 1024, messages: [{ role: 'user', content: 'Say ready' }], tools: [{ type: 'function', function: { name: 'get_status', description: 'Get status', parameters: { type: 'object', properties: {} } } }] });
    const response = await fetch(`${base}/api/ai/chat`, { method: 'POST', headers, body });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).choices[0].message.content, 'READY');
    assert.equal(attempts, 2, 'embedded overload error should retry NVIDIA');

    failAll = true;
    const unavailable = await fetch(`${base}/api/ai/chat`, { method: 'POST', headers, body });
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).provider, 'NVIDIA');
    assert.equal(attempts, 5, 'HTTP 500 overload should retry NVIDIA without another provider');
    const failedStatus = await (await fetch(`${base}/api/ai/status`)).json();
    assert.equal(failedStatus.mode, 'unavailable');
    assert.equal(failedStatus.activeGateway, 'NVIDIA NIM');

    process.env.NVIDIA_API_KEY = '';
    const missingKey = await fetch(`${base}/api/ai/chat`, { method: 'POST', headers, body });
    assert.equal(missingKey.status, 503);
    assert.equal((await missingKey.json()).provider, 'NVIDIA');
    assert.equal(attempts, 5, 'missing NVIDIA key must not call another provider');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => upstream.close(resolve));
    await new Promise(resolve => fallback.close(resolve));
    await sequelize.close();
  }
  console.log('NVIDIA-only provider, authentication, retry, unavailable and missing-key cases passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
