import { neon } from '@neondatabase/serverless';
import { createHandler } from '../lib/app.js';

let handler;

export default function (req, res) {
  if (!process.env.DATABASE_URL || !process.env.GROUP_CODE) {
    return res.status(500).json({ error: 'Variables DATABASE_URL et GROUP_CODE à définir dans Vercel.' });
  }
  handler ??= createHandler(neon(process.env.DATABASE_URL), process.env.GROUP_CODE);
  return handler(req, res);
}
