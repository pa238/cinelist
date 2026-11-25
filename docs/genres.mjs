// ČSFD names first, with aliases for older imports and TMDB genre names.
const genres = [
  ['Akční', 'Action', 'Action', 'Action'],
  ['Animovaný', 'Animation', 'Animation', 'Animation', 'Animated'],
  ['Dobrodružný', 'Adventure', 'Abenteuer', 'Aventure'],
  ['Dokumentární', 'Documentary', 'Dokumentarfilm', 'Documentaire', 'Dokument'],
  ['Drama', 'Drama', 'Drama', 'Drame'],
  ['Drama Mysteriózní', 'Drama / Mystery', 'Drama / Mystery', 'Drame / Mystère'],
  ['Fantasy', 'Fantasy', 'Fantasy', 'Fantastique'],
  ['Film-Noir', 'Film noir', 'Film noir', 'Film noir'],
  ['Historický', 'History', 'Historisch', 'Historique'],
  ['Horor', 'Horror', 'Horror', 'Horreur'],
  ['Hudební', 'Music', 'Musik', 'Musique'],
  ['IMAX', 'IMAX', 'IMAX', 'IMAX'],
  ['Komedie', 'Comedy', 'Komödie', 'Comédie', 'Komediální'],
  ['Krátkometrážní', 'Short', 'Kurzfilm', 'Court métrage'],
  ['Krimi', 'Crime', 'Krimi', 'Policier', 'Kriminální'],
  ['Loutkový', 'Puppet film', 'Puppenfilm', 'Film de marionnettes'],
  ['Muzikál', 'Musical', 'Musical', 'Comédie musicale', 'Muzikálový'],
  ['Mysteriózní', 'Mystery', 'Mystery', 'Mystère'],
  ['Mysteriózní Psychologický', 'Mystery / Psychological', 'Mystery / Psychologisch', 'Mystère / Psychologique'],
  ['Podobenství', 'Parable', 'Parabel', 'Parabole'],
  ['Poetický', 'Poetic film', 'Poetischer Film', 'Film poétique'],
  ['Pohádka', 'Fairy tale', 'Märchen', 'Conte de fées'],
  ['Povídkový', 'Anthology', 'Episodenfilm', 'Film à sketches'],
  ['Psychologický', 'Psychological', 'Psychologisch', 'Psychologique'],
  ['Publicistický', 'Current affairs', 'Zeitgeschehen', 'Actualité'],
  ['Reality-TV', 'Reality TV', 'Reality-TV', 'Télé-réalité', 'Reality'],
  ['Rodinný', 'Family', 'Familie', 'Familial'],
  ['Romantický', 'Romance', 'Romantik', 'Romance'],
  ['Sci-Fi', 'Science fiction', 'Science-Fiction', 'Science-fiction', 'Vědeckofantastický'],
  ['Sportovní', 'Sports', 'Sport', 'Sport', 'Sport'],
  ['Soutěžní', 'Game show', 'Spielshow', 'Jeu télévisé'],
  ['Talk-show', 'Talk show', 'Talkshow', 'Émission-débat', 'Talk Show'],
  ['Taneční', 'Dance', 'Tanz', 'Danse'],
  ['Thriller', 'Thriller', 'Thriller', 'Thriller'],
  ['Válečný', 'War', 'Kriegsfilm', 'Guerre'],
  ['Western', 'Western', 'Western', 'Western'],
  ['Životopisný', 'Biography', 'Biografie', 'Biographie', 'Biografický'],
  ['Katastrofický', 'Disaster', 'Katastrophenfilm', 'Film catastrophe'],
  ['Experimentální', 'Experimental', 'Experimentell', 'Expérimental'],
  ['Erotický', 'Erotic', 'Erotik', 'Érotique'],
  ['Stand-up', 'Stand-up', 'Stand-up', 'Stand-up'],
  ['Zábavný', 'Entertainment', 'Unterhaltung', 'Divertissement'],
  ['Televizní film', 'TV movie', 'Fernsehfilm', 'Téléfilm'],
  ['Akční a dobrodružný', 'Action & adventure', 'Action & Abenteuer', 'Action et aventure'],
  ['Dětský', 'Kids', 'Kinder', 'Jeunesse'],
  ['Zprávy', 'News', 'Nachrichten', 'Informations'],
  ['Sci-fi a fantasy', 'Sci-fi & fantasy', 'Sci-Fi & Fantasy', 'Science-fiction et fantastique'],
  ['Soap opera', 'Soap', 'Seifenoper', 'Feuilleton'],
  ['Válečný a politický', 'War & politics', 'Krieg & Politik', 'Guerre et politique']
];

const column = { cs: 0, en: 1, de: 2, fr: 3 };
const normalize = value => value.trim().toLowerCase().replace(/[-\s]+/g, ' ');
const byName = new Map();
for (const genre of genres) {
  for (const alias of genre) byName.set(normalize(alias), genre);
}

export function genreLabel(value, language) {
  const translate = name => byName.get(normalize(name))?.[column[language]];
  const label = translate(value);
  if (label) return label;
  const parts = value.split(/\s*[/|,]\s*/);
  if (parts.length === 1) return value;
  const labels = parts.map(translate);
  return labels.some(Boolean) ? parts.map((part, index) => labels[index] ?? part).join(' / ') : value;
}
