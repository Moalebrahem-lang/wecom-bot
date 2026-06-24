const express = require('express');
const axios = require('axios');
const xml2js = require('xml2js');
const {
  decryptWeCom,
  verifyWeComSignature
} = require('./wecom-crypto');

const app = express();
app.use(express.text({ type: ['text/xml', 'application/xml'], limit: '1mb' }));
app.use(express.json());

const CORP_ID = process.env.WECOM_CORP_ID || 'wwe32fb6152692b801';
const AGENT_ID = process.env.WECOM_AGENT_ID || '1000002';
const SECRET = process.env.WECOM_SECRET;
const TOKEN = process.env.WECOM_TOKEN;
const ENCODING_AES_KEY = process.env.WECOM_AES_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-5.5';

let accessToken = null;
let tokenExpiry = 0;

function requireValue(name, value) {
  if (!value) throw new Error(`Missing required Railway variable: ${name}`);
  return value;
}

function apiError(error) {
  if (!error.response) return error.message;
  const body = typeof error.response.data === 'string'
    ? error.response.data
    : JSON.stringify(error.response.data);
  return `${error.response.status} ${body}`;
}

async function getAccessToken() {
  if (accessToken && Date.now() < tokenExpiry) return accessToken;

  const response = await axios.get('https://qyapi.weixin.qq.com/cgi-bin/gettoken', {
    params: {
      corpid: CORP_ID,
      corpsecret: requireValue('WECOM_SECRET', SECRET)
    },
    timeout: 15000
  });

  if (response.data.errcode && response.data.errcode !== 0) {
    throw new Error(`WeCom token error ${response.data.errcode}: ${response.data.errmsg}`);
  }
  if (!response.data.access_token) throw new Error('WeCom returned no access token');

  accessToken = response.data.access_token;
  tokenExpiry = Date.now() + Math.max(60, response.data.expires_in - 60) * 1000;
  return accessToken;
}

async function sendMessage(toUser, content) {
  const token = await getAccessToken();
  const response = await axios.post(
    'https://qyapi.weixin.qq.com/cgi-bin/message/send',
    {
      touser: toUser,
      msgtype: 'text',
      agentid: Number(AGENT_ID),
      text: { content }
    },
    { params: { access_token: token }, timeout: 15000 }
  );

  if (response.data.errcode !== 0) {
    throw new Error(`WeCom send error ${response.data.errcode}: ${response.data.errmsg}`);
  }
}

function outputText(response) {
  for (const item of response.output || []) {
    if (item.type !== 'message') continue;
    for (const part of item.content || []) {
      if (part.type === 'output_text' && part.text) return part.text;
    }
  }
  throw new Error('OpenAI returned no text response');
}

async function generateReply(userMessage) {
  const instructions = `You are the automated purchasing assistant for Al Ibrahim, a European import company specializing in cosmetics, skincare, and accessories.

Reply professionally in Simplified Chinese. Keep the response concise and natural. Ask only the most relevant unanswered questions about products, unit prices, certifications such as CE/ISO/SGS, stock, MOQ, production time, private label options, payment methods, and shipping to Syria and Europe. Request a PDF catalogue when useful.

Never confirm an order, price, contract, exclusivity, payment, or shipping commitment. Say that the purchasing team will review the information and follow up if interested. Do not invent company facts or supplier details. If asked, state truthfully that you are an automated purchasing assistant.`;

  const response = await axios.post(
    'https://api.openai.com/v1/responses',
    {
      model: OPENAI_MODEL,
      instructions,
      input: `Supplier message:\n${userMessage}`,
      max_output_tokens: 800,
      reasoning: { effort: 'low' },
      text: { verbosity: 'low' },
      store: false
    },
    {
      headers: {
        Authorization: `Bearer ${requireValue('OPENAI_API_KEY', OPENAI_API_KEY)}`,
        'Content-Type': 'application/json'
      },
      timeout: 60000
    }
  );

  return outputText(response.data);
}

async function parseCallback(req) {
  const timestamp = String(req.query.timestamp || '');
  const nonce = String(req.query.nonce || '');
  const suppliedSignature = String(req.query.msg_signature || req.query.signature || '');
  if (!timestamp || !nonce || !suppliedSignature) throw new Error('Missing WeCom signature parameters');

  const outer = await xml2js.parseStringPromise(req.body || '');
  const encrypted = outer.xml?.Encrypt?.[0];

  if (encrypted) {
    if (!verifyWeComSignature(requireValue('WECOM_TOKEN', TOKEN), timestamp, nonce, encrypted, suppliedSignature)) {
      throw new Error('Invalid WeCom signature');
    }
    return decryptWeCom(requireValue('WECOM_AES_KEY', ENCODING_AES_KEY), encrypted, CORP_ID).message;
  }

  if (!verifyWeComSignature(requireValue('WECOM_TOKEN', TOKEN), timestamp, nonce, undefined, suppliedSignature)) {
    throw new Error('Invalid WeCom signature');
  }
  return req.body;
}

async function handleMessage(messageXml) {
  const parsed = await xml2js.parseStringPromise(messageXml);
  const message = parsed.xml;
  const fromUser = message?.FromUserName?.[0];
  const msgType = message?.MsgType?.[0];
  const content = message?.Content?.[0] || '';

  if (msgType !== 'text' || !fromUser || !content.trim()) return;

  const reply = await generateReply(content.trim());
  await sendMessage(fromUser, reply);
  console.log(`Replied successfully to WeCom user ${fromUser}`);
}

app.get('/webhook', (req, res) => {
  try {
    const { msg_signature: suppliedSignature, timestamp, nonce, echostr } = req.query;
    if (!echostr) return res.type('text/plain').send('ok');

    if (!verifyWeComSignature(
      requireValue('WECOM_TOKEN', TOKEN),
      String(timestamp || ''),
      String(nonce || ''),
      String(echostr),
      String(suppliedSignature || '')
    )) {
      return res.status(403).type('text/plain').send('invalid signature');
    }

    const decrypted = decryptWeCom(
      requireValue('WECOM_AES_KEY', ENCODING_AES_KEY),
      String(echostr),
      CORP_ID
    );
    return res.type('text/plain').send(decrypted.message);
  } catch (error) {
    console.error(`WeCom URL verification failed: ${error.message}`);
    return res.status(400).type('text/plain').send('verification failed');
  }
});

app.post('/webhook', async (req, res) => {
  try {
    const messageXml = await parseCallback(req);
    res.type('text/plain').send('success');
    handleMessage(messageXml).catch(error => console.error(`Message processing failed: ${apiError(error)}`));
  } catch (error) {
    console.error(`WeCom callback rejected: ${error.message}`);
    res.status(400).type('text/plain').send('invalid callback');
  }
});

app.get('/', (req, res) => res.json({ status: 'ok', service: 'Al Ibrahim Supplier Bot' }));

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => console.log(`Supplier Bot listening on port ${PORT}`));
}

module.exports = { app, generateReply, outputText, parseCallback };
