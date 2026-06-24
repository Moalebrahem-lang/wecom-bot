const crypto = require('crypto');

function signingValue(token, timestamp, nonce, encrypted) {
  const parts = [String(token), String(timestamp), String(nonce)];
  if (encrypted !== undefined) parts.push(String(encrypted));
  return crypto.createHash('sha1').update(parts.sort().join('')).digest('hex');
}

function verifyWeComSignature(token, timestamp, nonce, encrypted, suppliedSignature) {
  if (!suppliedSignature) return false;
  const expected = Buffer.from(signingValue(token, timestamp, nonce, encrypted), 'utf8');
  const supplied = Buffer.from(String(suppliedSignature), 'utf8');
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

function aesKey(encodingAesKey) {
  if (!encodingAesKey || encodingAesKey.length !== 43) {
    throw new Error('WECOM_AES_KEY must contain exactly 43 characters');
  }
  const key = Buffer.from(`${encodingAesKey}=`, 'base64');
  if (key.length !== 32) throw new Error('WECOM_AES_KEY is not valid base64');
  return key;
}

function removePkcs7(buffer) {
  if (!buffer.length) throw new Error('Empty encrypted WeCom payload');
  const padding = buffer[buffer.length - 1];
  if (padding < 1 || padding > 32 || padding > buffer.length) throw new Error('Invalid WeCom AES padding');
  for (let index = buffer.length - padding; index < buffer.length; index += 1) {
    if (buffer[index] !== padding) throw new Error('Invalid WeCom AES padding');
  }
  return buffer.subarray(0, buffer.length - padding);
}

function addPkcs7(buffer) {
  const padding = 32 - (buffer.length % 32 || 32) || 32;
  return Buffer.concat([buffer, Buffer.alloc(padding, padding)]);
}

function decryptWeCom(encodingAesKey, encrypted, expectedReceiveId) {
  const key = aesKey(encodingAesKey);
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, key.subarray(0, 16));
  decipher.setAutoPadding(false);
  const decrypted = removePkcs7(Buffer.concat([
    decipher.update(Buffer.from(encrypted, 'base64')),
    decipher.final()
  ]));

  if (decrypted.length < 20) throw new Error('Invalid WeCom AES payload');
  const messageLength = decrypted.readUInt32BE(16);
  const messageEnd = 20 + messageLength;
  if (messageEnd > decrypted.length) throw new Error('Invalid WeCom message length');

  const message = decrypted.subarray(20, messageEnd).toString('utf8');
  const receiveId = decrypted.subarray(messageEnd).toString('utf8');
  if (expectedReceiveId && receiveId !== expectedReceiveId) throw new Error('WeCom CorpID mismatch');
  return { message, receiveId };
}

function encryptWeCom(encodingAesKey, message, receiveId, randomBytes = crypto.randomBytes(16)) {
  const key = aesKey(encodingAesKey);
  const messageBuffer = Buffer.from(message, 'utf8');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(messageBuffer.length);
  const plaintext = addPkcs7(Buffer.concat([
    randomBytes,
    length,
    messageBuffer,
    Buffer.from(receiveId, 'utf8')
  ]));
  const cipher = crypto.createCipheriv('aes-256-cbc', key, key.subarray(0, 16));
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(plaintext), cipher.final()]).toString('base64');
}

module.exports = {
  decryptWeCom,
  encryptWeCom,
  signingValue,
  verifyWeComSignature
};
