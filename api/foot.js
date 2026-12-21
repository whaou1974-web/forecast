import { neon } from '@neondatabase/serverless';
import { createFootHandler } from '../lib/foot.js';

let handler;

export default function (req, res) {
  const { DATABASE_URL, GROUP_CODE, FOOTBALL_DATA_TOKEN } = process.env;
  if (!DATABASE_URL || !GROUP_CODE || !FOOTBALL_DATA_TOKEN) {
    return res.status(500).json({ error: 'Variable FOOTBALL_DATA_TOKEN (ou DATABASE_URL, GROUP_CODE) manquante dans Vercel.' });
  }
  handler ??= createFootHandler(neon(DATABASE_URL), GROUP_CODE, FOOTBALL_DATA_TOKEN);
  return handler(req, res);
}
