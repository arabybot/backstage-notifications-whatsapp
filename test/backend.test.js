'use strict';

// The whole way: another plugin sends through Backstage's own notifications backend, and this module passes it on.
const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { createBackendPlugin, coreServices } = require('@backstage/backend-plugin-api');
const { mockServices, startTestBackend } = require('@backstage/backend-test-utils');
const { catalogServiceMock } = require('@backstage/plugin-catalog-node/testUtils');
const { notificationService } = require('@backstage/plugin-notifications-node');
const { fakeApi, until } = require('./api.js');

let api;
let backend;
let notifications;

const entity = (kind, name, rest) => ({ apiVersion: 'backstage.io/v1alpha1', kind, metadata: { name, namespace: 'default', ...rest?.metadata }, spec: {}, relations: rest?.relations ?? [] });
const person = (name, phone) => entity('User', name, { metadata: phone ? { annotations: { 'arabybot.com/whatsapp': phone } } : {} });

before(async () => {
  api = await fakeApi();
  backend = await startTestBackend({
    features: [
      import('@backstage/plugin-notifications-backend'),
      import('../index.js'),
      createBackendPlugin({
        pluginId: 'tester',
        register(env) {
          env.registerInit({
            deps: { service: notificationService, logger: coreServices.logger },
            async init({ service }) {
              notifications = service;
            },
          });
        },
      }),
      catalogServiceMock.factory({
        entities: [
          person('sara', '+201001234567'),
          person('omar', '+966501234567'),
          person('nour'),
          entity('Group', 'payments', { relations: ['sara', 'omar', 'nour'].map(name => ({ type: 'hasMember', targetRef: `user:default/${name}` })) }),
          entity('Component', 'checkout', { relations: [{ type: 'ownedBy', targetRef: 'group:default/payments' }] }),
        ],
      }),
      mockServices.rootConfig.factory({
        data: {
          app: { baseUrl: 'https://backstage.example.com' },
          backend: { baseUrl: 'http://localhost:0' },
          notifications: { processors: { whatsapp: { key: 'abk_test', template: 'backstage_alert', baseUrl: api.url, broadcast: ['971501234567'] } } },
        },
      }),
    ],
  });
});
after(async () => {
  await backend?.stop();
  await api?.close();
});

test('the owners of a component are told, and only of what is urgent', async () => {
  const recipients = { type: 'entity', entityRef: 'component:default/checkout' };
  await notifications.send({ recipients, payload: { title: 'A new version is out', severity: 'normal' } });
  await notifications.send({ recipients, payload: { title: 'Checkout is down', description: 'No answer for 5 minutes', link: '/catalog/default/component/checkout', severity: 'critical' } });
  await until(() => api.asked.length >= 2, 'two messages');
  await new Promise(done => setTimeout(done, 500));
  assert.deepEqual(api.asked.map(a => a.to).sort(), ['201001234567', '966501234567']);
  assert.deepEqual(api.asked[0].variables, ['Checkout is down', 'No answer for 5 minutes https://backstage.example.com/catalog/default/component/checkout']);
});

test('a notification for everybody goes to the on-call phone', async () => {
  api.asked.length = 0;
  await notifications.send({ recipients: { type: 'broadcast' }, payload: { title: 'Backstage goes down at 22:00', severity: 'high' } });
  await until(() => api.asked.length >= 1, 'one message');
  assert.equal(api.asked[0].to, '971501234567');
});
