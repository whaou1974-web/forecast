// Critères et poids par sport. Les poids sont un choix de départ, à ajuster avec les résultats.
(() => {
  const C = s => s.split(';').map(x => { const [label, w] = x.split(':'); return [label, Number(w)]; });
  const F = {}, put = (keys, list, draw = 0) => keys.split(' ').forEach(k => F[k] = { criteria: C(list), draw });
  put('football futsal beachsoccer', 'Niveau et classement:25;Forme récente:20;Attaque:15;Défense:15;Avantage du terrain:10;Absents (10 = effectif complet):10;Fraîcheur:5', .25);
  put('rugby rugby13', 'Niveau et classement:25;Conquête et jeu d’avants:20;Défense et discipline:20;Forme récente:15;Buteur:10;Avantage du terrain:10', .03);
  put('basket', 'Efficacité au tir:30;Ballons perdus (10 = peu):20;Rebonds:15;Lancers francs obtenus:10;Absents (10 = effectif complet):15;Repos et terrain:10');
  put('nfl', 'Quarterback:30;Ballons perdus et récupérés:20;Attaque:15;Défense:15;Blessés (10 = effectif complet):10;Repos et terrain:10');
  put('aussie netball', 'Niveau et classement:30;Forme récente:20;Attaque:20;Défense:20;Avantage du terrain:10');
  put('baseball', 'Lanceur partant:35;Frappe:25;Releveurs:20;Défense:10;Terrain et repos:10');
  put('nhl hockey', 'Gardien titulaire:30;Occasions créées et concédées:25;Supériorités numériques:15;Forme récente:15;Repos et terrain:15');
  put('gazon floorball', 'Niveau et classement:30;Forme récente:20;Gardien:15;Coups de pied arrêtés:15;Défense:15;Terrain:5', .18);
  put('handball', 'Niveau et classement:30;Gardien:20;Attaque:20;Défense:15;Forme récente:10;Avantage du terrain:5', .08);
  put('waterpolo', 'Niveau et classement:30;Gardien:25;Attaque:20;Défense:15;Forme récente:10');
  put('volley beachvolley', 'Attaque:30;Service et réception:30;Block et défense:20;Forme récente:15;Terrain ou conditions:5');
  put('tennis padel', 'Classement:25;Niveau sur cette surface:25;Service et retour:20;Forme récente:15;Fraîcheur physique:10;Face-à-face:5');
  put('tennistable badminton squash', 'Classement:35;Forme récente:25;Face-à-face:15;Service et échanges:15;Fraîcheur physique:10');
  put('snooker flechettes', 'Classement:25;Forme récente:25;Moyenne ou séries:30;Face-à-face:10;Sang-froid sur les points clés:10');
  put('boxe mma judo', 'Palmarès et niveau adverse:30;Forme récente:20;Technique et style face à l’adversaire:20;Condition physique et pesée:15;Âge et usure (10 = frais):10;Allonge et gabarit:5');
  put('echecs', 'Classement Elo:50;Forme dans le tournoi:20;Couleur (10 = blancs):15;Face-à-face:15', .4);
  put('cricket', 'Frappeurs:25;Lanceurs:25;Adaptation au terrain:20;Forme récente:20;Tirage et conditions:10');
  put('f1 motogp auto', 'Performance de la voiture ou moto:30;Place en qualifications:25;Pilote:20;Rythme en course:15;Fiabilité:10');
  put('rallye', 'Expérience de ce rallye:25;Voiture:30;Pilote sur cette surface:25;Position de départ:10;Fiabilité:10');
  put('cyclisme', 'Adaptation au parcours:35;Forme récente:30;Force de l’équipe:20;Expérience de la course:10;Fraîcheur:5');
  put('golf', 'Jeu d’approche:30;Drive:20;Putting:15;Historique sur ce parcours:15;Forme récente:20');
  put('athletisme natation', 'Meilleure performance de la saison:40;Record personnel:15;Forme récente:25;Expérience des grandes finales:15;État physique:5');
  put('ski nordique saut patinage biathlon', 'Résultats de la saison:35;Forme récente:25;Adaptation à la piste ou au programme:20;Conditions et ordre de départ:10;Régularité (tir, sauts, chutes):10');
  put('surf voile', 'Niveau et classement:30;Forme récente:25;Lecture des conditions:30;Expérience du site:15');
  put('hippisme', 'Forme récente du cheval:30;Terrain et distance:25;Jockey et entraîneur:20;Poids porté (10 = léger):10;Place au départ:5;Niveau des courses précédentes:10');

  // notes : une liste de notes (1 à 10) par participant.
  function compute(sport, notes) {
    const { criteria, draw } = F[sport];
    const total = criteria.reduce((s, [, w]) => s + w, 0);
    const scores = notes.map(n => criteria.reduce((s, [, w], i) => s + w * n[i], 0) / total);
    const e = scores.map(s => Math.exp(0.5 * s)), sum = e.reduce((a, b) => a + b, 0);
    let p = e.map(x => x / sum), pn = 0;
    if (notes.length === 2 && draw) { pn = draw * 4 * p[0] * p[1]; p = p.map(x => x * (1 - pn)); }
    return { scores, p, pn };
  }
  globalThis.FORECAST = { F, compute };
})();
