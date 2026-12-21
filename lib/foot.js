import { forecast } from './model.js';

// Compétitions de clubs de l'offre gratuite (10 appels = la limite par minute).
export const COMPETITIONS = { FL1: 'Ligue 1', CL: 'Ligue des champions', PL: 'Premier League', PD: 'La Liga',
  SA: 'Serie A', BL1: 'Bundesliga', DED: 'Eredivisie', PPL: 'Liga Portugal', ELC: 'Championship', BSA: 'Brésil Série A' };

export function createFootHandler(sql, code, token, get = fetch) {
  let ready;
  const init = () => sql`create table if not exists fc_model (
    id int primary key, data jsonb not null default '{}', updated_at timestamptz, tried_at timestamptz)`;

  async function refresh() {
    await sql`insert into fc_model (id) values (1) on conflict do nothing`;
    // Une seule mise à jour à la fois, au plus une toutes les 10 h.
    const [row] = await sql`update fc_model set tried_at = now() where id = 1
      and (updated_at is null or updated_at < now() - interval '10 hours')
      and (tried_at is null or tried_at < now() - interval '10 minutes') returning data`;
    if (!row) return;
    const data = { ...row.data };
    let ok = 0;
    await Promise.all(Object.keys(COMPETITIONS).map(async c => {
      try {
        const r = await get(`https://api.football-data.org/v4/competitions/${c}/matches`,
          { headers: { 'X-Auth-Token': token }, signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        data[c] = { at: new Date().toISOString(), matches: forecast((await r.json()).matches) };
        ok++;
      } catch (e) { console.error(c, e.message); } // on garde les données précédentes
    }));
    if (ok) await sql`update fc_model set data = ${JSON.stringify(data)}::jsonb, updated_at = now() where id = 1`;
  }

  return async function (req, res) {
    try {
      const member = req.headers['x-group-code'] === code;
      await (ready ??= init().catch(e => { ready = undefined; throw e; }));
      await refresh();
      if (!member) return res.status(200).json({ ok: true }); // appel planifié : aucune donnée renvoyée
      const [row] = await sql`select data, updated_at from fc_model where id = 1`;
      const now = new Date();
      const competitions = Object.entries(COMPETITIONS).map(([c, name]) =>
        ({ name, matches: (row.data[c]?.matches ?? []).filter(m => new Date(m.date) > now) }))
        .filter(c => c.matches.length);
      return res.status(200).json({ updated_at: row.updated_at, competitions });
    } catch (e) {
      console.error(e);
      return res.status(500).json({ error: 'Erreur serveur.' });
    }
  };
}

// Clé enregistrée dans la base quand la variable Vercel n'est pas définie.
export async function readToken(sql) {
  const [t] = await sql`select to_regclass('public.fc_config') as name`;
  if (!t.name) return undefined;
  const [row] = await sql`select value from fc_config where key = 'FOOTBALL_DATA_TOKEN'`;
  return row?.value;
}
