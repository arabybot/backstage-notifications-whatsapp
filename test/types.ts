import { createBackend } from '@backstage/backend-defaults';
import whatsapp, { notificationsModuleWhatsapp } from '..';

const backend = createBackend();
backend.add(whatsapp);
backend.add(notificationsModuleWhatsapp);
backend.add(import('..'));
