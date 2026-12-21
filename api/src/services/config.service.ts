import { readFileSync } from 'fs';

import { Injectable } from '@nestjs/common';

import { Config } from '../models/config.model.js';

@Injectable()
export class ConfigService {
  public readonly config: Config;
  /** The app's public origin (the api is served under /api on it). */
  public readonly appUrl = process.env.APP_URL ?? 'http://localhost:4200';

  constructor() {
    this.config = JSON.parse(readFileSync('config.json', 'utf8')) as Config;
    if (process.env.MONGODB_URI) {
      this.config.db = {
        database: 'paint-increment',
        ...this.config.db,
        address: process.env.MONGODB_URI,
      };
    }
  }
}
