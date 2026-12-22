import { neon } from '@neondatabase/serverless';
import { createAuto, SOURCES } from '../lib/auto.js';

let auto;

export default async function (req, res) {
  const url = process.env.DATABASE_URL || process.env.DATABASE_DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) return res.status(500).json({ error: 'Variable DATABASE_URL à définir dans Vercel.' });
  if (!Object.hasOwn(SOURCES, req.query.sport)) return res.status(400).json({ error: 'Pas de source automatique pour ce sport.' });
  try {
    auto ??= createAuto(neon(url));
    return res.status(200).json(await auto.get(req.query.sport));
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Erreur serveur.' });
  }
}
