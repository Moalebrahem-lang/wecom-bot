const express = require('express');
const axios = require('axios');
const xml2js = require('xml2js');
const crypto = require('crypto');
const app = express();
app.use(express.text({ type: 'text/xml' }));
app.use(express.json());
const CORP_ID = 'wwe32fb6152692b801';
const AGENT_ID = '1000002';
const SECRET = process.env.WECOM_SECRET;
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;
const TOKEN = process.env.WECOM_TOKEN || 'AlIbrahimBot2026';
let accessToken = null;
let tokenExpiry = 0;
async function getAccessToken() {
  if (accessToken && Date.now() < tokenExpiry) return accessToken;
  const res = await axios.get('https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=' + CORP_ID + '&corpsecret=' + SECRET);
  accessToken = res.data.access_token;
  tokenExpiry = Date.now() + (res.data.expires_in - 60) * 1000;
  return accessToken;
}
async function sendMessage(toUser, content) {
  const delay = Math.floor(Math.random() * 180000) + 180000;
  await new Promise(function(r) { setTimeout(r, delay); });
  const token = await getAccessToken();
  await axios.post('https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=' + token, {
    touser: toUser, msgtype: 'text', agentid: parseInt(AGENT_ID), text: { content: content }
  });
}
async function generateReply(userMessage) {
  var systemPrompt = 'You are a purchasing assistant for Al Ibrahim company, a large European import company based in Netherlands with 100+ sales points and warehouses in Syria and Europe. Specialized in cosmetics, skincare, and accessories. Always reply in Chinese only. Act as a human, never mention you are AI. When a supplier contacts you, welcome them professionally and ask: what products they offer, prices per unit, quality certificates CE ISO SGS, stock availability, MOQ, production time, Private Label option, payment methods, shipping to Syria and Europe. Ask them to send a PDF catalog. End by saying the purchasing team will contact them if interested.';
  var res = await axios.post('https://api.anthropic.com/v1/messages', {
    model: 'claude-sonnet-4-6', max_tokens: 1000, system: systemPrompt,
    messages: [{ role: 'user', content: 'Supplier message: ' + userMessage }]
  }, { headers: { 'x-api-key': ANTHROPIC_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' } });
  return res.data.content[0].text;
}
function verifySignature(signature, timestamp, nonce) {
  var arr = [TOKEN, timestamp, nonce].sort();
  var str = arr.join('');
  var hash = crypto.createHash('sha1').update(str).digest('hex');
  return hash === signature;
}
app.get('/webhook', function(req, res) {
  var echostr = req.query.echostr;
  if (echostr) {
    res.send(echostr);
  } else {
    res.send('ok');
  }
});
app.post('/webhook', async function(req, res) {
  res.send('success');
  try {
    var parsed = await xml2js.parseStringPromise(req.body);
    var msg = parsed.xml;
    var fromUser = msg.FromUserName[0];
    var content = msg.Content ? msg.Content[0] : '';
    if (!fromUser || !content) return;
    var reply = await generateReply(content);
    await sendMessage(fromUser, reply);
  } catch(err) { console.error(err.message); }
});
app.get('/', function(req, res) { res.send('Al Ibrahim Bot Running'); });
app.listen(process.env.PORT || 3000);
