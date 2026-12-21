// Run: npx tsx src/server/mail.check.ts
import assert from 'node:assert/strict';

import { esc } from './mail';

assert.equal(esc(`<a href="x">'&`), '&#60;a href=&#34;x&#34;&#62;&#39;&#38;');
assert.equal(esc(undefined), '');
console.log('mail.check ok');
