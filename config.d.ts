export interface Config {
  notifications?: {
    processors?: {
      whatsapp?: {
        /**
         * The send key from Developer tools in ArabyBot. It starts with abk_
         * @visibility secret
         */
        key: string;
        /** The name of the approved WhatsApp template. Its first variable is the title, its second the details and the link. */
        template: string;
        /** The language of the template. Default: en */
        language?: string;
        /** The number to send from, when the key has more than one. */
        from?: string;
        /** Phones, with their country codes, that get the notifications for everybody. Default: none */
        broadcast?: string[];
        /** The annotation of a User entity that holds the phone. Default: arabybot.com/whatsapp */
        phoneAnnotation?: string;
        /** Another address of the API, for tests. */
        baseUrl?: string;
        /** Which notifications go out on WhatsApp. */
        filter?: {
          /** Default: high */
          minSeverity?: 'critical' | 'high' | 'normal' | 'low';
          maxSeverity?: 'critical' | 'high' | 'normal' | 'low';
          includedTopics?: string[];
          excludedTopics?: string[];
        };
      };
    };
  };
}
