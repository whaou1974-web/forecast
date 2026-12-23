// Sports automatiques : calendrier et bilans ESPN (API publique non officielle), F1 via Jolpica.
import { loadNhl } from './nhl.js';
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/';
export const SOURCES = {
  nhl: {},
  basket: { paths: ['basketball/nba'], home: .57 },
  nfl: { paths: ['football/nfl'], home: .55 },
  baseball: { paths: ['baseball/mlb'], home: .53 },
  aussie: { paths: ['australian-football/afl'], home: .56 },
  rugby: { paths: ['rugby/270557', 'rugby/267979', 'rugby/270559'], home: .62, history: 4 },
  rugby13: { paths: ['rugby-league/3'], home: .57, history: 4 },
  mma: { paths: ['mma/ufc'], home: .5 },
  f1: {}
};

// "30-10-4" : victoires, défaites, nuls ou défaites en prolongation.
export function parseRecord(text) {
  const m = /^(\d+)-(\d+)(?:-(\d+))?/.exec(text ?? '');
  if (!m) return null;
  const [w, l, t] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
  return { text: m[0], games: w + l + t, rate: (w + t / 2 + 5) / (w + l + t + 10) };
}

// Formule log5, puis avantage du terrain.
export function duel(a, b, home) {
  const odds = (a * (1 - b)) / (b * (1 - a)) * (home / (1 - home));
  return odds / (1 + odds);
}

// Bilans « victoires-défaites-nuls » calculés à partir des matchs terminés.
export function tally(pages) {
  const seen = new Set(), teams = new Map();
  for (const json of pages) for (const event of json.events ?? []) for (const c of event.competitions ?? []) {
    const list = c.competitors ?? [], key = c.id ?? event.id;
    if ((c.status ?? event.status)?.type?.state !== 'post' || list.length !== 2 || seen.has(key)) continue;
    const scores = list.map(x => Number(x.score));
    const names = list.map(x => x.team?.displayName);
    if (scores.some(Number.isNaN) || names.some(n => !n)) continue;
    seen.add(key);
    names.forEach((n, i) => {
      const r = teams.get(n) ?? [0, 0, 0];
      r[scores[i] > scores[1 - i] ? 0 : scores[i] < scores[1 - i] ? 1 : 2]++;
      teams.set(n, r);
    });
  }
  return new Map([...teams].map(([n, r]) => [n, r.join('-')]));
}

export function readEspn(json, home, now = new Date(), days = 10, computed = new Map()) {
  const end = new Date(now.getTime() + days * 86400e3), out = [];
  for (const event of json.events ?? []) for (const c of event.competitions ?? []) {
    const date = new Date(c.date ?? event.date);
    const state = (c.status ?? event.status)?.type?.state;
    const list = c.competitors ?? [];
    if (!(date > now && date <= end) || (state && state !== 'pre') || list.length !== 2) continue;
    // Domicile en premier.
    const sides = [...list].sort((x, y) => (y.homeAway === 'home') - (x.homeAway === 'home'));
    const names = sides.map(s => s.team?.displayName ?? s.athlete?.displayName);
    if (names.some(n => !n || n === 'TBD')) continue;
    const records = sides.map((s, i) => parseRecord(s.records?.[0]?.summary) ?? parseRecord(computed.get(names[i])));
    const known = records.every(r => r && r.games > 0);
    const p = known ? duel(records[0].rate, records[1].rate, home) : null;
    out.push({ date: date.toISOString(), title: names.join(' - '), names, p: known ? [p, 1 - p] : null,
      records: records.map(r => r?.text ?? null), sample: known ? Math.min(...records.map(r => r.games)) : 0 });
  }
  return out;
}

export function readF1(next, standings, now = new Date()) {
  const race = next.MRData?.RaceTable?.Races?.[0];
  const list = standings.MRData?.StandingsTable?.StandingsLists?.[0]?.DriverStandings ?? [];
  if (!race) return [];
  const date = new Date(`${race.date}T${race.time ?? '12:00:00Z'}`);
  if (date <= now) return [];
  const top = list.slice(0, 8).map(d => ({ name: `${d.Driver.givenName} ${d.Driver.familyName}`, points: Number(d.points) }));
  const weight = x => (x.points + 10) ** 2, total = top.reduce((s, x) => s + weight(x), 0);
  return [{ date: date.toISOString(), title: race.raceName, names: top.map(x => x.name),
    p: top.length ? top.map(x => weight(x) / total) : null, records: top.map(x => x.points + ' pts'),
    sample: top.length ? 99 : 0 }];
}

export function createAuto(sql, get = fetch) {
  let ready;
  const init = () => sql`create table if not exists fc_auto (
    sport text primary key, data jsonb not null default '[]', updated_at timestamptz, tried_at timestamptz, error text)`;
  const json = async url => {
    const r = await get(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };

  async function load(sport, now) {
    if (sport === 'nhl') return loadNhl(json, now);
    if (sport === 'f1') {
      const base = 'https://api.jolpi.ca/ergast/f1/current';
      return { events: readF1(await json(base + '/next.json'), await json(base + '/driverstandings.json'), now), errors: [] };
    }
    const { paths, home, history = 0 } = SOURCES[sport];
    const month = d => d.toISOString().slice(0, 7).replace('-', '');
    const months = [...new Set([month(now), month(new Date(now.getTime() + 10 * 86400e3))])];
    const events = [], errors = [];
    let ok = 0;
    // Résultats des mois précédents, pour les sources qui ne donnent pas de bilan.
    const past = [...Array(history + 1)].map((_, i) => history ? month(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))) : null).filter(Boolean);
    const computed = new Map();
    await Promise.all(paths.map(async path => {
      const pages = await Promise.all(past.map(m => json(`${ESPN}${path}/scoreboard?dates=${m}&limit=500`).catch(() => ({}))));
      computed.set(path, tally(pages));
    }));
    await Promise.all(paths.flatMap(path => months.map(async m => {
      try { events.push(...readEspn(await json(`${ESPN}${path}/scoreboard?dates=${m}&limit=500`), home, now, 10, computed.get(path))); ok++; }
      catch (e) { errors.push(`${path} ${m} : ${e.message}`); }
    })));
    if (!ok) throw new Error(errors.join(' | '));
    const unique = new Map(events.map(e => [e.date + e.title, e]));
    return { events: [...unique.values()].sort((a, b) => a.date.localeCompare(b.date)), errors };
  }

  // Un passage planifié met à jour dès que les données ont plus d'une heure.
  async function get1(sport, scheduled = false) {
    const age = scheduled ? '1 hour' : '10 hours';
    await (ready ??= init().catch(e => { ready = undefined; throw e; }));
    await sql`insert into fc_auto (sport) values (${sport}) on conflict do nothing`;
    const [due] = await sql`update fc_auto set tried_at = now() where sport = ${sport}
      and (updated_at is null or updated_at < now() - ${age}::interval
        or (sport = 'nhl' and jsonb_path_exists(data, '$[*] ? (exists (@.records))')))
      and (tried_at is null or tried_at < now() - interval '10 minutes') returning sport`;
    if (due) {
      try {
        const { events, errors } = await load(sport, new Date());
        await sql`update fc_auto set data = ${JSON.stringify(events)}::jsonb, updated_at = now(),
          error = ${errors.join(' | ') || null} where sport = ${sport}`;
      } catch (e) {
        console.error(sport, e.message);
        await sql`update fc_auto set error = ${String(e.message).slice(0, 500)} where sport = ${sport}`;
      }
    }
    const [row] = await sql`select data, updated_at, error from fc_auto where sport = ${sport}`;
    return { updated_at: row.updated_at, error: row.updated_at ? null : row.error,
             events: row.data.filter(e => new Date(e.date) > new Date()) };
  }

  return { get: get1, refreshAll: () => Promise.allSettled(Object.keys(SOURCES).map(s => get1(s, true))) };
}
