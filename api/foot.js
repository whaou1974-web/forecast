import { neon } from '@neondatabase/serverless';
import { createFootHandler, readToken } from '../lib/foot.js';

let handler;

export default async function (req, res) {
  const { DATABASE_URL, GROUP_CODE, FOOTBALL_DATA_TOKEN } = process.env;
  if (!DATABASE_URL || !GROUP_CODE) {
    return res.status(500).json({ error: 'Variables DATABASE_URL et GROUP_CODE à définir dans Vercel.' });
  }
  if (!handler) {
    const sql = neon(DATABASE_URL);
    let token;
    try { token = FOOTBALL_DATA_TOKEN || await readToken(sql); }
    catch (e) { console.error(e); return res.status(500).json({ error: 'Erreur serveur.' }); }
    if (!token) return res.status(500).json({ error: 'Clé football-data.org manquante.' });
    handler = createFootHandler(sql, GROUP_CODE, token);
  }
  return handler(req, res);
}
