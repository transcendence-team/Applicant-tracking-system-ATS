import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const schema = process.env.ATS_SCHEMA_PATH
  ?? fileURLToPath(new URL('../../postgres/ats-db/prisma/schema.prisma', import.meta.url));
const target = new URL('../prisma/', import.meta.url);

await mkdir(target, { recursive: true });
await writeFile(new URL('schema.prisma', target), await readFile(schema));

if (process.argv.includes('--seed')) {
    const seed = await readFile(join(dirname(schema), 'seed.ts'));
    const seedTarget = new URL('seed.ts', target);
    await writeFile(seedTarget, seed);
    await import(seedTarget.href);
}
