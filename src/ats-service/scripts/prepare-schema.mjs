import { execFileSync } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const serviceRoot = fileURLToPath(new URL('../', import.meta.url));
const schema = process.env.ATS_SCHEMA_PATH
  ?? fileURLToPath(new URL('../../postgres/ats-db/prisma/schema.prisma', import.meta.url));
const target = new URL('../prisma/', import.meta.url);
const targetSchema = new URL('schema.prisma', target);

await mkdir(target, { recursive: true });
const nextSchema = await readFile(schema);
const previousSchema = await readFile(targetSchema).catch(() => null);
const schemaChanged = !previousSchema || !previousSchema.equals(nextSchema);
if (schemaChanged) {
    await writeFile(targetSchema, nextSchema);
}

const ensureClient = process.argv.includes('--ensure-client') || process.argv.includes('--seed');
if (ensureClient) {
    const generatedClient = new URL('../src/generated/prisma/client.ts', import.meta.url);
    let needsGenerate = schemaChanged;
    if (!needsGenerate) {
        try {
            const [schemaStat, clientStat] = await Promise.all([stat(schema), stat(generatedClient)]);
            needsGenerate = schemaStat.mtimeMs > clientStat.mtimeMs;
        } catch {
            needsGenerate = true;
        }
    }
    if (needsGenerate) {
        const prismaBin = join(
            serviceRoot,
            'node_modules',
            '.bin',
            process.platform === 'win32' ? 'prisma.cmd' : 'prisma',
        );
        execFileSync(prismaBin, ['generate'], { cwd: serviceRoot, stdio: 'inherit' });
    }
}

if (process.argv.includes('--seed')) {
    const seed = await readFile(join(dirname(schema), 'seed.ts'));
    const seedTarget = new URL('seed.ts', target);
    await writeFile(seedTarget, seed);
    await import(seedTarget.href);
}
