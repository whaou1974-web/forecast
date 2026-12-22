import { neon } from '@neondatabase/serverless';
import { createHandler } from '../lib/app.js';

let handler;

export default function (req, res) {
  // Le nom dépend du préfixe choisi en connectant la base dans Vercel.
  const url = process.env.DATABASE_URL || process.env.DATABASE_DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    return res.status(500).json({ error: 'Variable DATABASE_URL à définir dans Vercel.' });
  }
  handler ??= createHandler(neon(url));
  return handler(req, res);
}
