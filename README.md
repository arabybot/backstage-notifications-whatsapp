# WhatsApp for Backstage notifications

[![Tests](https://github.com/arabybot/backstage-notifications-whatsapp/actions/workflows/test.yml/badge.svg)](https://github.com/arabybot/backstage-notifications-whatsapp/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A backend module that passes [Backstage notifications](https://backstage.io/docs/notifications/) on to WhatsApp. When a component is down at three in the morning, its owners read it on the phone they already look at.

> **Backstage: Checkout is down**
> No answer for 5 minutes https://backstage.example.com/catalog/default/component/checkout

- The owners are found by Backstage itself: a user, a group or the owner of any entity.
- Only `high` and `critical` notifications go out by default. The rest stay in Backstage.
- Each person can switch the WhatsApp channel off in Backstage's notification settings.
- One message per person and alert: a lost answer is asked again with the same reference, and nothing goes out twice.

Messages go out from your own business number, over the official WhatsApp Business API, through [ArabyBot](https://arabybot.com). You need an ArabyBot account with Developer tools, a WhatsApp number connected to it, and a send key from the dashboard. The key starts with `abk_`. [The integration's page](https://arabybot.com/integrations/backstage?lang=en) walks through it, in Arabic, English and French.

## Install

Your backend needs the notifications plugin, `@backstage/plugin-notifications-backend`. Then, from the root of your Backstage:

```sh
yarn --cwd packages/backend add @arabybot/backstage-plugin-notifications-backend-module-whatsapp
```

```ts
// packages/backend/src/index.ts
backend.add(import('@backstage/plugin-notifications-backend'));
backend.add(import('@arabybot/backstage-plugin-notifications-backend-module-whatsapp'));
```

```yaml
# app-config.yaml
notifications:
  processors:
    whatsapp:
      key: ${ARABYBOT_SEND_KEY}
      template: backstage_alert
```

## Whose phone

The phone is an annotation of the `User` entity, with its country code:

```yaml
apiVersion: backstage.io/v1alpha1
kind: User
metadata:
  name: sara
  annotations:
    arabybot.com/whatsapp: '+20 100 123 4567'
spec:
  memberOf: [payments]
```

A user without it gets no message. The catalog shows an entity to everybody who can read it, so agree with your team before you write phones there, or name another annotation in `phoneAnnotation`, filled by your own processor.

Notifications for everybody go to the phones in `broadcast`, such as the one of the person on call, and never to the whole company.

## The template

WhatsApp delivers a business message at any hour only when it uses a template that Meta approved. Make one in ArabyBot under WhatsApp templates, in the *utility* category, with two variables:

> Backstage: {{1}}
> Details: {{2}}
> Sent by your developer portal.

The first is the title of the notification, the second its description and its link. Long descriptions are cut, and the link stays whole.

## Settings

Everything lives under `notifications.processors.whatsapp`.

| Setting | Default | What it is |
| --- | --- | --- |
| `key` | | The send key, `abk_…` |
| `template` | | The approved template's name |
| `language` | `en` | The template's language |
| `from` | | The number to send from, when the key has more than one |
| `broadcast` | none | Phones that get the notifications for everybody |
| `phoneAnnotation` | `arabybot.com/whatsapp` | The annotation that holds a user's phone |
| `filter.minSeverity` | `high` | `critical`, `high`, `normal` or `low` |
| `filter.maxSeverity` | | The same words |
| `filter.includedTopics` | all | Only these topics |
| `filter.excludedTopics` | none | Never these topics |

Write phones between quotes, or YAML reads them as numbers.

```yaml
notifications:
  processors:
    whatsapp:
      key: ${ARABYBOT_SEND_KEY}
      template: backstage_alert
      broadcast: ['201001234567']
      filter:
        minSeverity: critical
        excludedTopics: [news]
```

## When a message does not go out

The reason is in the backend's log, with the phone shortened: a template that is still in review, a balance that ran out, a number that has no WhatsApp. Notifications inside Backstage are not touched by it.

Without `notifications.processors.whatsapp` in the configuration, the module says so once in the log and does nothing.

## Tested with

Backstage of June 2025, of December 2025 and the newest one, on Node.js 20, 22 and 24, each time against a running notifications backend.

## Security

Found a security problem? Write to **support@arabybot.com** with the subject "Security", and please do not open a public issue. A key that leaked should be revoked at once under Developer tools in your ArabyBot dashboard.

MIT. Made by [ArabyBot](https://arabybot.com). Not affiliated with Spotify, the Backstage project or WhatsApp.
