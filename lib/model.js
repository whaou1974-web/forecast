// Modèle de Poisson : force d'attaque et de défense de chaque équipe, avantage du terrain.
const PRIOR = 5; // matchs « moyens » ajoutés à chaque équipe pour limiter les écarts en début de saison

const poisson = (k, l) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };

export function forecast(matches, now = new Date(), days = 10) {
  const played = matches.filter(m => m.status === 'FINISHED' && m.score?.fullTime?.home != null && m.homeTeam?.id && m.awayTeam?.id);
  const n = played.length;
  // Valeurs de départ (1,5 but à domicile, 1,2 à l'extérieur) tant que la saison est jeune.
  const avgHome = (played.reduce((s, m) => s + m.score.fullTime.home, 0) + 1.5 * 20) / (n + 20);
  const avgAway = (played.reduce((s, m) => s + m.score.fullTime.away, 0) + 1.2 * 20) / (n + 20);
  const teams = new Map();
  const team = id => teams.get(id) ?? teams.set(id, { played: 0, scored: 0, conceded: 0, expFor: 0, expAgainst: 0 }).get(id);
  for (const m of played) {
    const { home, away } = m.score.fullTime;
    const h = team(m.homeTeam.id), a = team(m.awayTeam.id);
    h.played++; h.scored += home; h.conceded += away; h.expFor += avgHome; h.expAgainst += avgAway;
    a.played++; a.scored += away; a.conceded += home; a.expFor += avgAway; a.expAgainst += avgHome;
  }
  const avg = (avgHome + avgAway) / 2;
  const strength = id => {
    const t = team(id);
    return { attack: (t.scored + PRIOR * avg) / (t.expFor + PRIOR * avg),
             defence: (t.conceded + PRIOR * avg) / (t.expAgainst + PRIOR * avg), played: t.played };
  };

  const end = new Date(now.getTime() + days * 86400e3);
  return matches
    .filter(m => ['SCHEDULED', 'TIMED'].includes(m.status) && m.homeTeam?.name && m.awayTeam?.name
      && new Date(m.utcDate) > now && new Date(m.utcDate) <= end)
    .map(m => {
      const h = strength(m.homeTeam.id), a = strength(m.awayTeam.id);
      const lh = avgHome * h.attack * a.defence, la = avgAway * a.attack * h.defence;
      let win = 0, draw = 0, loss = 0, best = 0, score = [0, 0];
      for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
        const p = poisson(i, lh) * poisson(j, la);
        if (i > j) win += p; else if (i === j) draw += p; else loss += p;
        if (p > best) { best = p; score = [i, j]; }
      }
      const total = win + draw + loss;
      return { date: m.utcDate, home: m.homeTeam.name, away: m.awayTeam.name,
               p1: win / total, pn: draw / total, p2: loss / total, score,
               sample: Math.min(h.played, a.played) };
    })
    .sort((x, y) => x.date.localeCompare(y.date));
}
