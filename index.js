'use strict';

const { coreServices, createBackendModule } = require('@backstage/backend-plugin-api');
const { catalogServiceRef } = require('@backstage/plugin-catalog-node');
const { notificationsProcessingExtensionPoint } = require('@backstage/plugin-notifications-node');
const { WhatsAppProcessor } = require('./processor.js');

const notificationsModuleWhatsapp = createBackendModule({
  pluginId: 'notifications',
  moduleId: 'whatsapp',
  register(reg) {
    reg.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        config: coreServices.rootConfig,
        logger: coreServices.logger,
        notifications: notificationsProcessingExtensionPoint,
      },
      async init({ auth, catalog, config, logger, notifications }) {
        const settings = config.getOptionalConfig('notifications.processors.whatsapp');
        if (!settings) {
          logger.info('No WhatsApp messages: notifications.processors.whatsapp is not configured');
          return;
        }
        notifications.addProcessor(
          WhatsAppProcessor.fromConfig(settings, { auth, catalog, logger, baseUrl: config.getString('app.baseUrl') }),
        );
      },
    });
  },
});

module.exports = { default: notificationsModuleWhatsapp, notificationsModuleWhatsapp };
