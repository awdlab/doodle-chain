import { existsSync, readFileSync } from 'node:fs';

import { createTransport } from 'nodemailer';

interface MailConfig {
  service: string;
  account: string;
  password: string;
}

/** Sends the lobby mails through the account in `config.json` (`{ mail: { service, account, password } }`). */
export class Mail {
  private readonly _transport;

  constructor(private readonly _config: MailConfig | undefined) {
    if (!_config) {
      console.warn('Mail: no config.json, mails are only logged');
    }
    this._transport =
      _config &&
      createTransport({
        service: _config.service,
        auth: { user: _config.account, pass: _config.password },
      });
    this._transport?.verify(error =>
      error ? console.error(error) : console.log('Email server is ready')
    );
  }

  /** The mail config from `config.json` in the working directory; none (local dev): mails are only logged. */
  public static fromConfigFile(path = 'config.json') {
    return new Mail(
      existsSync(path)
        ? (JSON.parse(readFileSync(path, 'utf8')) as { mail: MailConfig }).mail
        : undefined
    );
  }

  /** Fire and forget: a failed mail is logged, never fails the request. */
  public send(to: string, subject: string, html: string, img?: string) {
    if (!to) {
      return; // local dev mode: no email for the user
    }
    if (to.endsWith('example.com') || !this._transport || !this._config) {
      console.log(`Mail: not sent to ${to}: ${subject}`);
      return;
    }
    this._transport
      .sendMail({
        from: this._config.account,
        to,
        subject,
        html,
        attachments: img ? [{ path: img, filename: 'img.png', cid: '1' }] : undefined,
      })
      .then(
        info => console.log('Email sent', info.messageId),
        (error: unknown) => console.error(error)
      );
  }
}
