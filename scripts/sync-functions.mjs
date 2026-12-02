// Copies the runtime-neutral package sources into supabase/functions/_shared so Edge Functions
// can import them. Run before serving or deploying functions (the deploy script does this for you).
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'supabase/functions/_shared/kanova');

const files = {
  pricing: ['index.ts', 'types.ts', 'engine.ts', 'defaults.ts'],
  // Not estimate.ts or cli.ts — those need Node (sharp, fs).
  vision: ['core.ts', 'prompt.ts', 'schema.ts'],
};

rmSync(dest, { recursive: true, force: true });
for (const [pkg, names] of Object.entries(files)) {
  mkdirSync(path.join(dest, pkg), { recursive: true });
  for (const name of names) {
    cpSync(path.join(root, 'packages', pkg, 'src', name), path.join(dest, pkg, name));
  }
}
console.log(`Synced shared code to ${path.relative(root, dest)}`);
