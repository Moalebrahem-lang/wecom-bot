const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { encryptWeCom, signingValue } = require('./wecom-crypto');

const corpId = 'ww-test-corp';
const token = 'test-token';
const encodingAesKey = Buffer.alloc(32, 8).toString('base64').slice(0, 43);

process.env.WECOM_CORP_ID = corpId;
process.env.WECOM_TOKEN = token;
process.env.WECOM_AES_KEY = encodingAesKey;

const { app } = require('./index');

test('GET /webhook verifies and decrypts the WeCom echo', async t => {
  const server = app.listen(0);
  t.after(() => server.close());
  await once(server, 'listening');

  const timestamp = '1710000000';
  const nonce = 'test-nonce';
  const echo = 'wecom-verification-ok';
  const encryptedEcho = encryptWeCom(encodingAesKey, echo, corpId, Buffer.alloc(16, 9));
  const signature = signingValue(token, timestamp, nonce, encryptedEcho);
  const params = new URLSearchParams({
    msg_signature: signature,
    timestamp,
    nonce,
    echostr: encryptedEcho
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/webhook?${params}`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), echo);
});

test('GET /webhook rejects a forged signature', async t => {
  const server = app.listen(0);
  t.after(() => server.close());
  await once(server, 'listening');

  const params = new URLSearchParams({
    msg_signature: 'forged',
    timestamp: '1710000000',
    nonce: 'test-nonce',
    echostr: 'invalid'
  });
  const response = await fetch(`http://127.0.0.1:${server.address().port}/webhook?${params}`);
  assert.equal(response.status, 403);
});
