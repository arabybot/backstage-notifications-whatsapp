'use strict';

const http = require('node:http');

/** A stand-in for ArabyBot's send API: it keeps what it is asked, and knows a reference it has seen. */
async function fakeApi() {
  const asked = [];
  const answers = [];
  const seen = new Set();
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', part => (body += part));
    req.on('end', () => {
      const message = JSON.parse(body);
      asked.push({ path: req.url, key: req.headers.authorization, ...message });
      const next = answers.shift();
      if (next === 'drop') return req.socket.destroy();
      const { status, answer, headers } = next ?? {
        status: 200,
        answer: { success: true, id: asked.length, status: 'accepted', to: message.to, duplicate: seen.has(message.reference) },
      };
      if (status === 200) seen.add(message.reference);
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      res.end(JSON.stringify(answer));
    });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${server.address().port}/api/v1`,
    asked,
    answers,
    messages: () => seen.size,
    close: () => new Promise(done => server.close(done)),
  };
}

const until = async (check, what) => {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await new Promise(done => setTimeout(done, 50));
  }
  throw new Error(`waited in vain: ${what}`);
};

module.exports = { fakeApi, until };
