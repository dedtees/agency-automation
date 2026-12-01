export interface EmailMessage {
  to: string;
  from: string;
  subject: string;
  text: string;
  html?: string;
  /** Extra headers (List-Unsubscribe). Providers that can't set them leave them off; the body link still works. */
  headers?: Record<string, string>;
}
export interface EmailProvider {
  id: string;
  send(msg: EmailMessage): Promise<{ providerMessageId: string }>;
}
