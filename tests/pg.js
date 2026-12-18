// A throwaway PostgreSQL for the tests, with the real schema and the real seed.
// The binaries come from the embedded-postgres package, so CI needs no service container.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function startDb() {
    const EmbeddedPostgres = (await import('embedded-postgres')).default;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bazaar-pg-'));
    const port = 56100 + Math.floor(Math.random() * 400);
    const pg = new EmbeddedPostgres({
        databaseDir: dir, user: 'postgres', password: 'postgres', port,
        persistent: false, onLog: () => {}, onError: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bazaar');
    const url = `postgres://postgres:postgres@localhost:${port}/bazaar`;
    process.env.DATABASE_URL = url;
    for (const script of ['scripts/init-db.js', 'scripts/seed.js']) {
        const r = spawnSync(process.execPath, [script], { env: process.env, encoding: 'utf8', cwd: path.join(__dirname, '..') });
        if (r.status !== 0) throw new Error(`${script} failed: ${r.stderr || r.stdout}`);
    }
    return { url, stop: async () => { await pg.stop(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

module.exports = { startDb };
