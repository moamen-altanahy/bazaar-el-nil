// The TypeScript source lives in src/ and compiles to dist/. This copies the compiled files to the
// paths the app, the tests and the host already use: lib/, api/, ui.js, server.js.
// Keeping the output paths identical is what lets the source become TypeScript without touching
// the deployed routing, the static assets or the CI commands.
import { cpSync, mkdirSync, rmSync, copyFileSync, existsSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

const copies = [
  ['dist/lib', 'lib'],
  ['dist/api', 'api'],
  // The storefront's script and the local server keep the paths the page and the host use; the
  // page itself stays a hand-written static file in public/.
  ['dist/ui.js', 'public/ui.js'],
  ['dist/scripts/dev-server.js', 'scripts/dev-server.js'],
  // The status record is read by the page and served directly at /status.json, so it goes into the
  // static output directory the host publishes.
  ['status.json', 'public/status.json'],
];

for (const [from, to] of copies) {
  if (!existsSync(from)) {
    console.log(`skipped ${from}: it was not produced by this build`);
    continue;
  }
  if (statSync(from).isFile()) {
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    continue;
  }
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
}
console.log('copied the compiled output to lib/, api/, public/ui.js and scripts/dev-server.js');
