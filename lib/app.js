const WINNER_ONLY = ['cricket', 'boxe', 'mma', 'judo', 'echecs', 'f1', 'motogp', 'rallye', 'auto', 'cyclisme', 'golf', 'athletisme', 'natation', 'ski', 'nordique', 'biathlon', 'saut', 'patinage', 'surf', 'voile', 'hippisme'];
export const SPORTS = ['football', 'rugby', 'rugby13', 'tennis', 'basket', 'handball', 'volley', 'beachvolley', 'nhl', 'hockey', 'gazon', 'baseball', 'nfl', 'aussie', 'futsal', 'beachsoccer', 'waterpolo', 'floorball', 'netball', 'tennistable', 'badminton', 'squash', 'padel', 'snooker', 'flechettes', ...WINNER_ONLY];

class Refus extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const text = (v, name) => {
  const s = String(v ?? '').trim();
  if (!s || s.length > 60) throw new Refus(`${name} : 1 à 60 caractères.`);
  return s;
};
const score = v => {
  const n = Number(v);
  if (v === '' || v == null || !Number.isInteger(n) || n < 0 || n > 300) throw new Refus('Score invalide.');
  return n;
};

// Sports au vainqueur : 3 points pour le bon vainqueur. Autres sports : 3 score exact, 1 bon résultat.
export function points(match, p) {
  if (WINNER_ONLY.includes(match.sport)) {
    if (!match.winner) return 0;
    return p.winner.trim().toLowerCase() === match.winner.trim().toLowerCase() ? 3 : 0;
  }
  if (match.home_score == null) return 0;
  if (p.home_score === match.home_score && p.away_score === match.away_score) return 3;
  return Math.sign(p.home_score - p.away_score) === Math.sign(match.home_score - match.away_score) ? 1 : 0;
}

export function createHandler(sql) {
  let ready;
  const init = async () => {
    await sql`create table if not exists fc_matches (
      id serial primary key, sport text not null, title text not null,
      away text not null default '', starts_at timestamptz not null,
      home_score int, away_score int, winner text)`;
    await sql`create table if not exists fc_predictions (
      match_id int not null references fc_matches(id) on delete cascade,
      player text not null, home_score int, away_score int, winner text,
      primary key (match_id, player))`;
    await sql`alter table fc_matches add column if not exists fiche jsonb`;
  };
  const find = async id => {
    const [m] = await sql`select * from fc_matches where id = ${Number(id) || 0}`;
    if (!m) throw new Refus('Match introuvable.', 404);
    return m;
  };
  const started = m => new Date(m.starts_at) <= new Date();

  async function list(sport, player) {
    const matches = await sql`select * from fc_matches where sport = ${sport} order by starts_at desc limit 200`;
    const preds = await sql`select p.* from fc_predictions p join fc_matches m on m.id = p.match_id where m.sport = ${sport}`;
    const totals = {};
    for (const m of matches) {
      // Les pronostics des autres restent cachés jusqu'au début du match.
      m.predictions = preds
        .filter(p => p.match_id === m.id && (started(m) || p.player === player))
        .map(p => ({ ...p, points: points(m, p) }));
      for (const p of m.predictions) totals[p.player] = (totals[p.player] || 0) + p.points;
      m.locked = started(m);
    }
    const ranking = Object.entries(totals).map(([name, pts]) => ({ name, pts }))
      .sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name));
    return { matches, ranking };
  }

  return async function (req, res) {
    try {
      await (ready ??= init().catch(e => { ready = undefined; throw e; }));
      if (req.method === 'GET') {
        if (!SPORTS.includes(req.query.sport)) throw new Refus('Sport inconnu.');
        return res.status(200).json(await list(req.query.sport, String(req.query.player ?? '').trim()));
      }
      if (req.method !== 'POST') throw new Refus('Méthode refusée.', 405);
      const b = req.body ?? {};
      if (b.action === 'match') {
        if (!SPORTS.includes(b.sport)) throw new Refus('Sport inconnu.');
        const date = new Date(b.starts_at);
        if (Number.isNaN(date.getTime())) throw new Refus('Date invalide.');
        const away = WINNER_ONLY.includes(b.sport) ? '' : text(b.away, 'Équipe 2');
        await sql`insert into fc_matches (sport, title, away, starts_at)
          values (${b.sport}, ${text(b.title, 'Équipe 1 / course')}, ${away}, ${date.toISOString()})`;
      } else if (b.action === 'predict' || b.action === 'result') {
        const m = await find(b.id);
        const f1 = WINNER_ONLY.includes(m.sport);
        const h = f1 ? null : score(b.home_score);
        const a = f1 ? null : score(b.away_score);
        const w = f1 ? text(b.winner, 'Vainqueur') : null;
        if (b.action === 'predict') {
          if (started(m)) throw new Refus('Trop tard, le match a commencé.', 409);
          await sql`insert into fc_predictions (match_id, player, home_score, away_score, winner)
            values (${m.id}, ${text(b.player, 'Pseudo')}, ${h}, ${a}, ${w})
            on conflict (match_id, player) do update
            set home_score = excluded.home_score, away_score = excluded.away_score, winner = excluded.winner`;
        } else {
          if (!started(m)) throw new Refus("Le match n'a pas encore commencé.", 409);
          await sql`update fc_matches set home_score = ${h}, away_score = ${a}, winner = ${w} where id = ${m.id}`;
        }
      } else if (b.action === 'fiche') {
        const m = await find(b.id);
        const { names, notes } = b;
        const ok = Array.isArray(names) && Array.isArray(notes) && names.length >= 2 && names.length <= 8
          && names.length === notes.length && notes.every(n => Array.isArray(n) && n.length <= 10
            && n.every(v => Number.isInteger(v) && v >= 1 && v <= 10));
        if (!ok) throw new Refus('Fiche : 2 à 8 participants, notes de 1 à 10.');
        const fiche = { names: names.map(n => text(n, 'Participant')), notes };
        await sql`update fc_matches set fiche = ${JSON.stringify(fiche)}::jsonb where id = ${m.id}`;
      } else throw new Refus('Action inconnue.');
      return res.status(200).json({ ok: true });
    } catch (e) {
      if (!(e instanceof Refus)) console.error(e);
      return res.status(e.status ?? 500).json({ error: e instanceof Refus ? e.message : 'Erreur serveur.' });
    }
  };
}
