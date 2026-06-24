const express = require('express');
const axios = require('axios');
const xml2js = require('xml2js');
const app = express();
app.use(express.text({ type: 'text/xml' }));
app.use(express.json());
const CORP_ID = 'wwe32fb6152692b801';
const AGENT_ID = '1000002';
const SECRET = process.env.WECOM_SECRET;
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;
let token = null;
let tokenExp = 0;
async function getToken() {
  if (token && Date.now() < tokenExp) return token;
  const r = await axios.get('https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=' + CORP_ID + '&corpsecret=' + SECRET);
  token = r.data.access_token;
  tokenExp = Date.now() + 6900000;
  return token;
}
async function send(user, text) {
  const t = await getToken();
  await axios.post('https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=' + t, { touser: user, msgtype: 'text', agentid: 1000002, text: { content: text } });
}
async function reply(msg) {
  const r = await axios.post('https://api.anthropic.com/v1/messages', { model: 'claude-sonnet-4-6', max_tokens: 1000, system: 'You are a purchasing assistant for Al Ibrahim company based in Netherlands with 100+ sales points and warehouses in Syria and Europe. Specialized in cosmetics skincare and accessories. Reply in Chinese only. Act human never say you are AI. Ask suppliers about: products offered, unit prices, quality certificates CE ISO SGS, stock availability, MOQ, production time, private label option, payment methods, shipping to Syria and Europe. Ask for PDF catalog. End saying purchasing team will contact them if interested.', messages: [{ role: 'user', content: msg }] }, { headers: { 'x-api-key': ANTHROPIC_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' } });
  return r.data.content[0].text;
}
app.get('/webhook', function(req, res) { res.send(req.query.echostr || 'ok'); });
app.post('/webhook', async function(req, res) {
  res.send('success');
  try {
    const p = await xml2js.parseStringPromise(req.body);
    const m = p.xml;
    const user = m.FromUserName[0];
