const test = require('node:test');
const assert = require('node:assert/strict');
const {
  decryptWeCom,
  encryptWeCom,
  signingValue,
  verifyWeComSignature
} = require('./wecom-crypto');

const encodingAesKey = Buffer.alloc(32, 7).toString('base64').slice(0, 43);
const corpId = 'ww-test-corp';

test('WeCom AES payload round-trips correctly', () => {
  const message = '<xml><Content><![CDATA[你好]]></Content></xml>';
  const encrypted = encryptWeCom(encodingAesKey, message, corpId, Buffer.alloc(16, 3));
  assert.deepEqual(decryptWeCom(encodingAesKey, encrypted, corpId), { message, receiveId: corpId });
});

test('WeCom signature accepts valid input and rejects tampering', () => {
  const signature = signingValue('token', '123', 'nonce', 'encrypted');
  assert.equal(verifyWeComSignature('token', '123', 'nonce', 'encrypted', signature), true);
  assert.equal(verifyWeComSignature('token', '123', 'nonce', 'changed', signature), false);
});

test('WeCom AES rejects the wrong CorpID', () => {
  const encrypted = encryptWeCom(encodingAesKey, '<xml/>', corpId, Buffer.alloc(16, 4));
  assert.throws(() => decryptWeCom(encodingAesKey, encrypted, 'wrong-corp'), /CorpID mismatch/);
});
