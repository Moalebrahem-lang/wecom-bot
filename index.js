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

let accessToken = null;
let tokenExpiry = 0;

async function getAccessToken() {
  if (accessToken && Date.now() < tokenExpiry) return accessToken;
  const res = await axios.get(`https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${CORP_ID}&corpsecret=${SECRET}`);
  accessToken = res.data.access_token;
  tokenExpiry = Date.now() + (res.data.expires_in - 60) * 1000;
  return accessToken;
}

async function sendMessage(toUser, content) {
  const delay = Math.floor(Math.random() * 180000) + 180000;
  await new Promise(r => setTimeout(r, delay));
  const token = await getAccessToken();
  await axios.post(`https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${token}`, {
    touser: toUser, msgtype: 'text', agentid: parseInt(AGENT_ID), text: { content }
  });
}

async function generateReply(userMessage, userName) {
  const systemPrompt = `أنت مساعد مدير مشتريات في شركة Al Ibrahim، شركة استيراد أوروبية كبيرة مقرها هولندا، لديها أكثر من 100 نقطة بيع ومستودعات في سوريا وأوروبا. متخصصون في مستحضرات التجميل، العناية بالبشرة، والإكسسوارات (أطواق، حلق).

قواعد: تص
