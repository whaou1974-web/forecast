import { neon } from '@neondatabase/serverless';
import { createHandler } from '../lib/app.js';

let handler;

export default function (req, res) {
  if (!process.env.DATABASE_URL) {
    return res.status(500).json({ error: 'Variable DATABASE_URL à définir dans Vercel.' });
  }
  handler ??= createHandler(neon(process.env.DATABASE_URL));
  return handler(req, res);
}
