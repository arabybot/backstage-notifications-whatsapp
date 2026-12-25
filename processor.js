'use strict';

const API = 'https://app.arabybot.com/api/v1';
const PHONE = 'arabybot.com/whatsapp';

// WhatsApp takes 1024 characters for a template's whole body, and no line breaks inside a variable.
const TITLE = 120;
const DETAILS = 600;

const TURNS = 3;
const TIMEOUT = 20_000;
const LANES = 4;

const letters = value => Array.from(value);
const cut = (value, most) => {
  const all = letters(value);
  return all.length <= most ? value : `${all.slice(0, Math.max(most - 1, 0)).join('').trim()}…`;
};
const oneLine = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const shortened = phone => `${phone.slice(0, 4)}…${phone.slice(-2)}`;
const pause = ms => new Promise(done => setTimeout(done, ms));

/** The digits WhatsApp wants, with the country code, or null when the value is not a phone. */
function phoneNumber(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const latin = String(value)
    .replace(/[\u0660-\u0669]/g, d => d.charCodeAt(0) - 0x660)
    .replace(/[\u06f0-\u06f9]/g, d => d.charCodeAt(0) - 0x6f0);
  if (/[^\d\s()+.\-\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(latin)) return null;
  const digits = latin.replace(/\D/g, '').replace(/^00/, '');
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** An address that opens from a phone: a path such as /catalog gets the address of this Backstage in front. */
function fullLink(link, baseUrl) {
  if (!link) return `${baseUrl.replace(/\/$/, '')}/notifications`;
  try {
    return new URL(link).toString();
  } catch {
    return `${baseUrl.replace(/\/$/, '')}/${link.replace(/^\//, '')}`;
  }
}

class WhatsAppProcessor {
  static fromConfig(config, { auth, catalog, logger, baseUrl }) {
    const broadcast = (config.getOptionalStringArray('broadcast') ?? []).map(value => {
      const phone = phoneNumber(value);
      if (!phone) throw new Error(`notifications.processors.whatsapp.broadcast: "${value}" is not a phone with its country code`);
      return phone;
    });

    return new WhatsAppProcessor({
      auth,
      catalog,
      logger,
      baseUrl,
      broadcast,
      key: config.getString('key'),
      template: config.getString('template'),
      language: config.getOptionalString('language') ?? 'en',
      from: config.getOptionalString('from'),
      annotation: config.getOptionalString('phoneAnnotation') ?? PHONE,
      api: (config.getOptionalString('baseUrl') ?? API).replace(/\/$/, ''),
      filter: {
        minSeverity: config.getOptionalString('filter.minSeverity') ?? 'high',
        maxSeverity: config.getOptionalString('filter.maxSeverity'),
        includedTopics: config.getOptionalStringArray('filter.includedTopics'),
        excludedTopics: config.getOptionalStringArray('filter.excludedTopics'),
      },
    });
  }

  constructor(options) {
    Object.assign(this, options);
    this.lanes = Array.from({ length: LANES }, () => Promise.resolve());
    this.next = 0;
  }

  getName() {
    return 'WhatsApp';
  }

  getNotificationFilters() {
    return this.filter;
  }

  async postProcess(notification, options) {
    const phones = await this.phones(notification, options);
    if (!phones.length) return;

    const { title, description, link } = notification.payload;
    const address = fullLink(link, this.baseUrl);
    const details = oneLine(description);
    // The link stays whole, whatever the length of the text in front of it.
    const room = DETAILS - letters(address).length - 1;
    const variables = [
      cut(oneLine(title) || 'Backstage', TITLE),
      details && room > 0 ? `${cut(details, room)} ${address}` : address,
    ];
    const turn = new Date(notification.updated ?? notification.created ?? 0).getTime();

    await Promise.all(
      phones.map(phone =>
        this.inLane(async () => {
          try {
            // An alert that Backstage updates is a new message. The same alert, delivered to us twice, is not.
            await this.send(phone, variables, `bs-${notification.id}-${turn}-${phone}`);
          } catch (error) {
            this.logger.error(`WhatsApp message to ${shortened(phone)} was not sent: ${error.message}`);
          }
        }),
      ),
    );
  }

  async phones(notification, options) {
    if (options.recipients.type === 'broadcast') return this.broadcast;
    if (!notification.user) return [];

    const user = await this.catalog.getEntityByRef(notification.user, {
      credentials: await this.auth.getOwnServiceCredentials(),
    });
    const written = user?.metadata.annotations?.[this.annotation];
    if (!written) {
      this.logger.debug(`${notification.user} has no ${this.annotation} annotation, so no WhatsApp message`);
      return [];
    }
    const phone = phoneNumber(written);
    if (!phone) {
      this.logger.warn(`${this.annotation} of ${notification.user} is not a phone with its country code`);
      return [];
    }
    return [phone];
  }

  inLane(work) {
    const lane = this.next++ % this.lanes.length;
    this.lanes[lane] = this.lanes[lane].then(work);
    return this.lanes[lane];
  }

  async send(phone, variables, reference) {
    for (let turn = 1; ; turn++) {
      const { sent, reason, again, wait } = await this.ask({
        to: phone,
        template: this.template,
        language: this.language,
        variables,
        reference,
        ...(this.from ? { from: this.from } : {}),
      });
      if (sent) return;
      if (!again || turn === TURNS) throw new Error(reason);
      await pause(wait ?? 1000 * 2 ** turn);
    }
  }

  // The reference makes a second question safe: ArabyBot answers it with the first message and sends nothing new.
  async ask(message) {
    let response;
    try {
      response = await fetch(`${this.api}/messages/template`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(message),
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch (error) {
      return { sent: false, again: true, reason: `no answer from ArabyBot (${error.cause?.code ?? error.name})` };
    }
    const answer = await response.json().catch(() => ({}));
    if (response.ok && answer.success) return { sent: true };

    const seconds = Number(response.headers.get('retry-after') || answer.retry_after);
    return {
      sent: false,
      again: response.status === 429 || response.status >= 500,
      wait: seconds > 0 ? Math.min(seconds, 60) * 1000 : undefined,
      reason: `${answer.message_en || answer.message || 'no reason given'} (${answer.error_code || response.status})`,
    };
  }
}

module.exports = { WhatsAppProcessor, phoneNumber, fullLink };
