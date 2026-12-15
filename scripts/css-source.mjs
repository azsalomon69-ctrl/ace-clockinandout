import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Development uses native CSS imports. Production and source assertions read
// the same ordered sections without changing their relative asset URLs.
export function readCssSource(source, ancestors = new Set()) {
  const file = source instanceof URL ? fileURLToPath(source) : resolve(source);
  if (ancestors.has(file)) throw new Error(`Circular CSS import: ${file}`);
  const next = new Set(ancestors).add(file);
  return readFileSync(file, 'utf8').replace(
    /^@import "(\.\/(?:app-\d{2}-[a-z-]+|akio)\.css)";[ \t]*\r?\n?/gm,
    (_, section) => readCssSource(resolve(dirname(file), section), next)
  );
}
