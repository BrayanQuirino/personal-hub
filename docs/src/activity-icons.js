const paths = {
  wallet: 'M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V6m18 6h-6v4h6m-3-2h.01',
  timer: 'M10 2h4m-2 0v3m5 2 2-2m1 8a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-8-4v4l2 2',
  book: 'M12 6c-2-2-6-3-10-2v15c4-1 8 0 10 2 2-2 6-3 10-2V4c-4-1-8 0-10 2Zm0 0v15',
  walk: 'M14 4a1.5 1.5 0 1 0 0 .01ZM7 21l4-6 1-5m6 2-3-2-2-3-4 1-3 3m7 2 3 3 1 5',
  meal: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18m13 0V3c-3 1-5 4-5 8v2h5',
  cook: 'M7 5h10m-5-2v2M3 8h18m-16 0v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M2 11h3m14 0h3',
  basket: 'M3 10h18l-2 9H5l-2-9Zm4 0 3-6m7 6-3-6m-5 9 .5 3m5.5-3-.5 3',
  plant: 'M12 21v-9m0 3C5 15 3 11 3 6c6 0 9 3 9 9Zm0-3c0-6 3-9 9-9 0 6-3 9-9 9ZM8 21h8',
  language: 'M3 4h12v9H8l-4 3v-3H3V4Zm7 3v3m7-1h4v9h-1v3l-4-3h-4v-3',
  stats: 'M3 3v18h18M7 17v-4m5 4V9m5 8V5',
  ball: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-4 4 3-2 4h-4l-2-4 4-3Zm0 0V3m4 8 4-2m-6 6 2 4m-6-4-2 4m0-8L4 9',
  game: 'M8 7h8a4 4 0 0 1 4 3l2 7c.5 2-2 3-3 2l-4-4H9l-4 4c-1 1-3.5 0-3-2l2-7a4 4 0 0 1 4-3Zm0 3v4m-2-2h4m6-1h.01m2 2h.01',
  media: 'M3 6h18v12H3V6Zm7 3 5 3-5 3V9Z',
  paw: 'M12 11c-3 0-6 4-6 6 0 3 4 3 6 2 2 1 6 1 6-2 0-2-3-6-6-6ZM5 11c-3 0-3-4-1-4s3 4 1 4Zm4-3C6 8 6 3 8 3s3 5 1 5Zm6 0c-2 0-1-5 1-5s2 5-1 5Zm4 3c-2 0-1-4 1-4s2 4-1 4Z',
  briefcase: 'M3 7h18v13H3V7Zm6 0V4h6v3M3 12h18m-9 0v2',
  home: 'M3 10 12 3l9 7v10H3V10Zm7 10v-6h4v6',
  heart: 'M12 20 4 12a4.5 4.5 0 0 1 6-7l2 2 2-2a4.5 4.5 0 0 1 6 7l-8 8Z',
  person: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  layers: 'm3 8 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5M3 16l9 5 9-5',
  wheel: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-9v18m-8-13 16 8M4 16l16-8',
  check: 'm5 12 4 4L19 6',
  checklist: 'M6 3h12v18H6V3Zm3 6 1.5 1.5L13 8m-4 7 1.5 1.5L13 14m2-5h1m-1 6h1',
  edit: 'm4 16 10-10 4 4-10 10H4v-4Zm10-10 2-2 4 4-2 2',
  today: 'M4 6h16v14H4V6Zm4-3v6m8-6v6M4 11h16m-11 4 2 2 4-4',
  calendar: 'M4 5h16v15H4V5Zm4-2v4m8-4v4M4 10h16m-12 4h.01m4 0h.01m4 0h.01m-8 3h.01m4 0h.01',
  circle: 'M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  play: 'm8 5 12 7-12 7V5Z',
  chevron: 'm9 5 7 7-7 7'
};

const subjectIcons = [
  [/\b(cook\w*|cocina\w*)\b/, 'cook'],
  [/\b(breakfast|lunch|dinner|desayun\w*|comer|cena\w*)\b/, 'meal'],
  [/\b(groceries|shopping|compras)\b/, 'basket'],
  [/\b(plant\w*|regar|garden\w*)\b/, 'plant'],
  [/\b(read\w*|leer|lectura|book\w*|audiobook\w*|libro\w*)\b/, 'book'],
  [/\b(walk\w*|camina\w*|paseo)\b/, 'walk'],
  [/\b(english|japanese|spanish|ingles|japones|idiomas)\b/, 'language'],
  [/\b(betting|analytics|stats)\b/, 'stats'],
  [/\b(fifa|futbol|soccer)\b/, 'ball'],
  [/\b(gorilla|gorila|game\w*|juego\w*)\b/, 'game'],
  [/\b(roulette|ruleta|spinrulete)\b/, 'wheel'],
  [/\b(influencers?|video\w*|film\w*|recording)\b/, 'media'],
  [/vet\b|\b(vet\w*|pet\w*|mascota\w*)\b/, 'paw']
];

const categoryIcons = { Personal: 'person', Learning: 'book', Work: 'briefcase', Health: 'heart', Home: 'home', Projects: 'layers' };
const svgNamespace = 'http://www.w3.org/2000/svg';

export function icon(name) {
  const svg = document.createElementNS(svgNamespace, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(svgNamespace, 'path');
  path.setAttribute('d', paths[name] ?? paths.timer);
  svg.append(path);
  return svg;
}

export function activityArt(activity) {
  const title = activity.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const subject = subjectIcons.find(([pattern]) => pattern.test(title))?.[1] ?? categoryIcons[activity.category] ?? 'layers';
  const file = { home: 'basket', person: 'heart' }[subject] ?? subject;
  return { subject, url: new URL(`../assets/activity-${file}.webp`, import.meta.url).href };
}
