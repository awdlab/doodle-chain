import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { Error as STError } from 'supertokens-node';

import { auth } from './auth.js';

/** Session errors (expired access token, ...) → 401, so the browser SDK refreshes and retries. */
@Catch(STError)
export class SupertokensExceptionFilter implements ExceptionFilter {
  public catch(exception: Error, host: ArgumentsHost) {
    const ctx = host.switchToHttp();

    const resp = ctx.getResponse<Response>();
    if (resp.headersSent) {
      return;
    }

    void auth.errorHandler(exception, ctx.getRequest<Request>(), resp, ctx.getNext<NextFunction>());
  }
}
