"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPool = getPool;
exports.query = query;
const pg_1 = require("pg");
let pool = null;
function getPool() {
    if (pool)
        return pool;
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString)
        throw new Error('DATABASE_URL is not set');
    pool = new pg_1.Pool({
        connectionString,
        ssl: connectionString.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
        max: 5
    });
    return pool;
}
// The status page asks for `query`, so the module has to provide it: without it every live check on
// that page threw and the row read "health degraded" while the API was fine.
async function query(text, params) {
    return getPool().query(text, params);
}
