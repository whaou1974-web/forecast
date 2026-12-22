import { neon } from '@neondatabase/serverless';
import { createFootHandler, readToken } from '../lib/foot.js';

let handler;

export default async function (req, res) {
  const { FOOTBALL_DATA_TOKEN } = process.env;
  const DATABASE_URL = process.env.DATABASE_URL || process.env.DATABASE_DATABASE_URL || process.env.POSTGRES_URL;
  if (!DATABASE_URL) {
    return res.status(500).json({ error: 'Variable DATABASE_URL à définir dans Vercel.' });
  }
  if (!handler) {
    const sql = neon(DATABASE_URL);
    let token;
    try { token = FOOTBALL_DATA_TOKEN || await readToken(sql); }
    catch (e) { console.error(e); return res.status(500).json({ error: 'Erreur serveur.' }); }
    if (!token) return res.status(500).json({ error: 'Clé football-data.org manquante.' });
    handler = createFootHandler(sql, token);
  }
  return handler(req, res);
}
