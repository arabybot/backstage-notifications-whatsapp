'use strict';

const assert = require('node:assert/strict');
const { after, before, beforeEach, test } = require('node:test');
const { WhatsAppProcessor, fullLink, phoneNumber } = require('../processor.js');
const { fakeApi } = require('./api.js');

let api;
let logged;
before(async () => (api = await fakeApi()));
after(() => api.close());
beforeEach(() => {
  api.asked.length = 0;
  api.answers.length = 0;
  logged = [];
});

const config = data => ({
  getString: name => data[name] ?? assert.fail(`${name} is missing`),
  getOptionalString: name => data[name],
  getOptionalStringArray: name => data[name],
});
const log = level => text => logged.push(`${level}: ${text}`);
const processor = (data = {}, users = {}) =>
  WhatsAppProcessor.fromConfig(config({ key: 'abk_test', template: 'backstage_alert', baseUrl: api.url, ...data }), {
    auth: { getOwnServiceCredentials: async () => ({}) },
    catalog: {
      getEntityByRef: async ref => users[ref] && { kind: 'User', metadata: { name: ref, annotations: users[ref] } },
    },
    logger: { info: log('info'), warn: log('warn'), error: log('error'), debug: log('debug') },
    baseUrl: 'https://backstage.example.com',
  });
const toUser = { recipients: { type: 'entity', entityRef: 'user:default/sara' } };
const toAll = { recipients: { type: 'broadcast' } };
const alert = (payload = {}, rest = {}) => ({
  id: '5b0f1c1e-7d5e-4b8c-9a55-0f7d4c1c2a10',
  user: 'user:default/sara',
  created: new Date('2026-12-25T01:00:00Z'),
  origin: 'plugin:tester',
  payload: { title: 'Payments are down', description: 'Three failed checks\nin a row', link: '/catalog/default/component/payments', ...payload },
  ...rest,
});
const sara = { 'user:default/sara': { 'arabybot.com/whatsapp': '+20 100 123 4567' } };

test('a person with a phone gets the title, the details and a link that opens from a phone', async () => {
  await processor({}, sara).postProcess(alert(), toUser);
  assert.deepEqual(api.asked, [
    {
      path: '/api/v1/messages/template',
      key: 'Bearer abk_test',
      to: '201001234567',
      template: 'backstage_alert',
      language: 'en',
      variables: [
        'Payments are down',
        'Three failed checks in a row https://backstage.example.com/catalog/default/component/payments',
      ],
      reference: 'bs-5b0f1c1e-7d5e-4b8c-9a55-0f7d4c1c2a10-1798160400000-201001234567',
    },
  ]);
  assert.ok(api.asked[0].reference.length <= 100);
  assert.deepEqual(logged, []);
});

test('nobody without a usable phone gets a message, and the log says why', async () => {
  await processor({}, { 'user:default/sara': {} }).postProcess(alert(), toUser);
  await processor({}, {}).postProcess(alert(), toUser);
  await processor({}, { 'user:default/sara': { 'arabybot.com/whatsapp': '0100 123 4567' } }).postProcess(alert(), toUser);
  assert.equal(api.asked.length, 0);
  assert.match(logged[0], /^debug: .*has no arabybot\.com\/whatsapp annotation/);
  assert.match(logged[2], /^warn: .*not a phone with its country code/);
});

test('a notification for everybody goes to the phones of the settings only', async () => {
  const everybody = processor({ broadcast: ['+966 50 123 4567', '201001234567'], from: '201009876543', language: 'ar' }, sara);
  await everybody.postProcess(alert({}, { user: null }), toAll);
  assert.deepEqual(api.asked.map(a => a.to).sort(), ['201001234567', '966501234567']);
  assert.deepEqual([...new Set(api.asked.map(a => `${a.from} ${a.language}`))], ['201009876543 ar']);
  await processor({}, sara).postProcess(alert({}, { user: null }), toAll);
  assert.equal(api.asked.length, 2);
});

test('a lost answer and a busy server are asked again with the same reference, a refusal is not', async () => {
  api.answers.push('drop', { status: 429, headers: { 'Retry-After': '1' }, answer: { success: false, error_code: 'RATE' } });
  await processor({}, sara).postProcess(alert(), toUser);
  assert.equal(api.asked.length, 3);
  assert.equal(new Set(api.asked.map(a => a.reference)).size, 1);
  assert.deepEqual(logged, []);

  api.answers.push({ status: 422, answer: { success: false, error_code: 'TEMPLATE_NOT_FOUND', message_en: 'No such template' } });
  await processor({}, sara).postProcess(alert(), toUser);
  assert.equal(api.asked.length, 4);
  assert.deepEqual(logged, ['error: WhatsApp message to 2010…67 was not sent: No such template (TEMPLATE_NOT_FOUND)']);
});

test('an alert that Backstage updates is a new message', async () => {
  const p = processor({}, sara);
  await p.postProcess(alert(), toUser);
  await p.postProcess(alert({}, { updated: new Date('2026-12-25T02:00:00Z') }), toUser);
  assert.equal(new Set(api.asked.map(a => a.reference)).size, 2);
});

test('long texts are cut and the link stays whole', async () => {
  await processor({}, sara).postProcess(alert({ title: 'خ'.repeat(500), description: '🚨 x'.repeat(900) }), toUser);
  const [title, details] = api.asked[0].variables;
  assert.equal([...title].length, 120);
  assert.equal([...details].length, 600);
  assert.ok(details.endsWith('… https://backstage.example.com/catalog/default/component/payments'));
  await processor({}, sara).postProcess(alert({ description: undefined, link: undefined }), toUser);
  assert.equal(api.asked[1].variables[1], 'https://backstage.example.com/notifications');
});

test('phones and links', () => {
  for (const [written, digits] of [
    ['+20 100 123 4567', '201001234567'],
    ['00966-50-123-4567', '966501234567'],
    ['\u202a+971 (50) 123.4567\u202c', '971501234567'],
    ['٢٠١٠٠١٢٣٤٥٦٧', '201001234567'],
    [201001234567, '201001234567'],
    ['01001234567', null],
    ['call 201001234567', null],
    ['', null],
    [undefined, null],
  ])
    assert.equal(phoneNumber(written), digits, String(written));
  assert.equal(fullLink('https://ci.example.com/42', 'https://b.example.com/'), 'https://ci.example.com/42');
  assert.equal(fullLink('docs', 'https://b.example.com/base/'), 'https://b.example.com/base/docs');
});

test('only urgent notifications go out unless the settings say otherwise', () => {
  assert.equal(processor().getNotificationFilters().minSeverity, 'high');
  const filter = processor({ 'filter.minSeverity': 'low', 'filter.excludedTopics': ['news'] }).getNotificationFilters();
  assert.equal(filter.minSeverity, 'low');
  assert.deepEqual(filter.excludedTopics, ['news']);
  assert.throws(() => processor({ broadcast: ['0100'] }), /"0100" is not a phone/);
});
