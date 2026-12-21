import { sendMessage } from '@awdlab/account/server';

/** User text for mail HTML: names and lobby names are written by users, so never raw HTML in our mails. */
export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/**
 * Sends the lobby mails through the account app (`POST /api/messages`, which holds the mail account), authenticated
 * with GRANT_SECRET. Without one (local dev) mails are only logged.
 */
export class Mail {
  constructor(private readonly _account: { url: string; secret: string | undefined }) {
    if (!_account.secret) {
      console.warn('Mail: no GRANT_SECRET, mails are only logged');
    }
  }

  /** Fire and forget: a failed mail is logged, never fails the request. */
  public send(to: string, subject: string, html: string, img?: string) {
    if (!to) {
      return; // the user has no confirmed email (yet)
    }
    if (!this._account.secret) {
      console.log(`Mail: not sent to ${to}: ${subject}`);
      return;
    }
    sendMessage(
      { url: this._account.url, secret: this._account.secret },
      {
        via: 'email',
        to: { email: to },
        subject,
        html,
        attachments: img ? [{ filename: 'img.png', content: img, cid: '1' }] : undefined,
      }
    ).catch((error: unknown) => console.error('Mail failed', error));
  }
}
