// Méthode à 5 critères, sur l'API publique de la NHL. Seuils déduits de l'exemple fourni.
const BASE = 'https://api-web.nhle.com/v1';
const DONE = ['FINAL', 'OFF'];
const seasonOf = d => (d.getUTCMonth() >= 7 ? d.getUTCFullYear() : d.getUTCFullYear() - 1);
const id = y => `${y}${y + 1}`;

const won = (g, t) => (g.homeTeam.abbrev === t) === (g.homeTeam.score > g.awayTeam.score);
const diff = (g, t) => (g.homeTeam.score - g.awayTeam.score) * (g.homeTeam.abbrev === t ? 1 : -1);

// +1 : avantage à la première équipe, -1 : à la seconde, 0 : neutre.
const lead = (a, b, min) => (a == null || b == null || Math.abs(a - b) < min ? 0 : a > b ? 1 : -1);

export function analyse(home, away, month) {
  // home / away : { abbr, seasons: [actuelle, précédente, encore avant], skaters }
  const finals = t => t.seasons.flat().filter(g => DONE.includes(g.gameState) && [2, 3].includes(g.gameType));
  const current = t => t.seasons[0].filter(g => DONE.includes(g.gameState) && [2, 3].includes(g.gameType))
    .sort((a, b) => a.startTimeUTC.localeCompare(b.startTimeUTC));
  const sides = [home, away];

  const value = sides.map(t => { const g = current(t); return g.length ? g.reduce((s, x) => s + diff(x, t.abbr), 0) / g.length : null; });
  const top = sides.map(t => [...t.skaters].sort((a, b) => b.points - a.points).slice(0, 5));
  const ranks = [0, 1].map(i => top[i].filter((p, k) => top[1 - i][k] && p.points > top[1 - i][k].points).length);
  const form = sides.map(t => current(t).slice(-10));
  const wins = form.map((g, i) => g.filter(x => won(x, sides[i].abbr)).length);
  const h2h = finals(home).filter(g => [g.homeTeam.abbrev, g.awayTeam.abbrev].includes(away.abbr));
  const homeH2h = h2h.filter(g => won(g, home.abbr)).length;
  // Même mois, deux saisons précédentes.
  const same = sides.map(t => {
    const g = t.seasons.slice(1).flat().filter(x => DONE.includes(x.gameState) && x.gameType === 2 && Number(x.gameDate.slice(5, 7)) === month);
    return { n: g.length, w: g.filter(x => won(x, t.abbr)).length };
  });
  const rate = x => (x.n ? x.w / x.n : null);
  const sign = v => (v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(2).replace('.', ','));

  return [
    { label: 'Différence de buts par match', home: sign(value[0]), away: sign(value[1]), pick: lead(value[0], value[1], .25) },
    { label: '5 meilleurs marqueurs (rangs gagnés)', home: `${ranks[0]}/5`, away: `${ranks[1]}/5`, pick: lead(ranks[0], ranks[1], 3) },
    { label: 'Forme (10 derniers matchs)', home: `${wins[0]}-${form[0].length - wins[0]}`, away: `${wins[1]}-${form[1].length - wins[1]}`, pick: lead(wins[0], wins[1], 2) },
    { label: 'Face-à-face (3 saisons)', home: `${homeH2h} V`, away: `${h2h.length - homeH2h} V`, pick: lead(homeH2h, h2h.length - homeH2h, 1) },
    { label: 'Même mois (2 saisons)', home: rate(same[0]) == null ? '–' : `${Math.round(rate(same[0]) * 100)} % (${same[0].w}/${same[0].n})`,
      away: rate(same[1]) == null ? '–' : `${Math.round(rate(same[1]) * 100)} % (${same[1].w}/${same[1].n})`, pick: lead(rate(same[0]), rate(same[1]), .01) }
  ];
}

// Un choix seulement si l'adversaire ne remporte aucun critère.
export function decide(criteria) {
  const h = criteria.filter(c => c.pick === 1).length, a = criteria.filter(c => c.pick === -1).length;
  const side = h > a ? 0 : 1, best = Math.max(h, a), worst = Math.min(h, a);
  return { score: [h, a], side: worst === 0 && best >= 2 ? side : null, level: worst === 0 && best >= 2 ? (best >= 3 ? 'A' : 'B') : null };
}

export function goalie(list) {
  const g = [...(list ?? [])].sort((a, b) => (b.gamesStarted ?? 0) - (a.gamesStarted ?? 0))[0];
  if (!g) return null;
  const games = (g.wins ?? 0) + (g.losses ?? 0) + (g.overtimeLosses ?? 0);
  return { name: `${g.firstName?.default ?? ''} ${g.lastName?.default ?? ''}`.trim(),
    record: `${g.wins ?? 0}-${g.losses ?? 0}-${g.overtimeLosses ?? 0}`,
    wins: games ? (g.wins ?? 0) / games : null, saves: g.savePercentage ?? null };
}

// L'API refuse les rafales (HTTP 429) : une demande à la fois, avec reprise après une pause.
export function throttle(json, pause = 250, wait = ms => new Promise(r => setTimeout(r, ms))) {
  let queue = Promise.resolve();
  return url => {
    const run = queue.then(async () => {
      for (let i = 1; ; i++) {
        await wait(pause);
        try { return await json(url); }
        catch (e) { if (i >= 4 || !e.message.includes('429')) throw e; await wait(i * 3000); }
      }
    });
    queue = run.catch(() => {});
    return run;
  };
}

export async function loadNhl(raw, now = new Date()) {
  const json = throttle(raw), cache = new Map();
  const once = url => cache.get(url) ?? cache.set(url, json(url)).get(url);
  const week = await once(`${BASE}/schedule/${now.toISOString().slice(0, 10)}`);
  const limit = now.getTime() + 6 * 86400e3;
  const games = (week.gameWeek ?? []).flatMap(d => d.games ?? []).filter(g => {
    const t = Date.parse(g.startTimeUTC);
    return t > now.getTime() && t <= limit && [2, 3].includes(g.gameType);
  });
  const year = seasonOf(now), errors = [];
  const team = async abbr => {
    const [stats, ...seasons] = await Promise.all([once(`${BASE}/club-stats/${abbr}/now`),
      ...[year, year - 1, year - 2].map(y => once(`${BASE}/club-schedule-season/${abbr}/${id(y)}`))]);
    const games = seasons.map(s => s.games ?? []);
    const skaters = (stats.skaters ?? []).map(p => ({ name: `${p.firstName?.default ?? ''} ${p.lastName?.default ?? ''}`.trim(), points: p.points ?? 0, goals: p.goals ?? 0 }));
    return { abbr, seasons: games, skaters, goalie: goalie(stats.goalies) };
  };
  const events = [];
  // Un match à la fois, pour ne pas surcharger l'API.
  for (const g of games) {
    try {
      const teams = await Promise.all([team(g.homeTeam.abbrev), team(g.awayTeam.abbrev)]);
      const start = Date.parse(g.startTimeUTC);
      const rested = t => !t.seasons[0].some(x => { const d = start - Date.parse(x.startTimeUTC); return d > 0 && d < 30 * 3600e3; });
      const criteria = analyse(teams[0], teams[1], new Date(g.startTimeUTC).getUTCMonth() + 1);
      const names = [g.homeTeam, g.awayTeam].map(t => `${t.placeName?.default ?? ''} ${t.commonName?.default ?? ''}`.trim() || t.abbrev);
      events.push({ date: new Date(start).toISOString(), title: names.join(' - '), names, criteria, ...decide(criteria),
        teams: teams.map(t => ({ goalie: t.goalie, rested: rested(t),
          top: [...t.skaters].sort((a, b) => b.points - a.points).slice(0, 5) })) });
    } catch (e) { errors.push(`${g.awayTeam.abbrev}@${g.homeTeam.abbrev} : ${e.message}`); }
  }
  if (games.length && !events.length) throw new Error(errors.join(' | '));
  return { events: events.sort((a, b) => a.date.localeCompare(b.date)), errors };
}
