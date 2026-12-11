// Which drawing a category wears, guessed from its name.
//
// Categories are free text that each household names for itself, so there is
// no field to keep an icon in and nobody is asked to pick one. The name is
// read instead: "Gorivo", "Benzin" and "Fuel" all get the pump. A name the
// list does not know — "Trafika", or anything somebody invents — wears its
// initials, which still tells it apart from its neighbours.
//
// The rules are tried in order and the first one with a word that starts with
// one of its stems wins, so the more particular come first: "Auto servis" is
// a repair before it is a car, "Kućni ljubimci" is pets before it is home,
// "Hrana i nabavka za kuću" is food before it is home.

const RULES = [
  ['fork', ['restoran', 'dostav', 'wolt', 'glovo', 'restaurant', 'takeaway', 'delivery']],
  ['cup', ['kafa', 'kafic', 'izlas', 'coffee', 'cafe']],
  ['wrench', ['servis', 'popravk', 'majstor', 'repair', 'mehanic']],
  ['car', ['auto', 'auta', 'kola', 'registracij', 'vozil', 'parking', 'car', 'taxi', 'taksi']],
  ['fuel', ['goriv', 'benzin', 'dizel', 'pumpa', 'fuel', 'petrol', 'gas']],
  ['shirt', ['odec', 'obuc', 'garderob', 'temu', 'shein', 'cloth', 'shoe']],
  ['cart', ['supermarket', 'market', 'maxi', 'lidl', 'shopping', 'kupovin']],
  ['basket', ['hran', 'namirnic', 'nabavk', 'food', 'grocer']],
  ['wifi', ['internet', 'wifi', 'kabl']],
  ['phone', ['aplikacij', 'telefon', 'mobil', 'app', 'phone']],
  ['repeat', ['pretplat', 'netflix', 'spotify', 'subscri', 'clanarin']],
  ['receipt', ['racun', 'rezij', 'struj', 'infostan', 'bill', 'utilit', 'komunal']],
  ['key', ['kirij', 'stanarin', 'rent', 'zakup']],
  ['paw', ['ljubim', 'pas', 'psa', 'mack', 'pet', 'dog', 'cat']],
  ['baby', ['deca', 'dete', 'decu', 'beba', 'bebe', 'vrtic', 'kid', 'child', 'baby']],
  ['home', ['kuc', 'stan', 'namestaj', 'home', 'house']],
  ['case', ['putovanj', 'odmor', 'letovanj', 'zimovanj', 'travel', 'trip', 'vacation', 'hotel']],
  ['gift', ['poklon', 'rodjendan', 'gift', 'birthday', 'slav', 'proslav', 'zurk', 'party']],
  ['palette', ['hobi', 'hobby']],
  ['pill', ['apotek', 'lek', 'zdravlj', 'doktor', 'zubar', 'stomatolog', 'pharm', 'health', 'medic', 'dentist']],
  ['card', ['provizij', 'bank', 'kartic', 'fee', 'kamat']],
  ['scissors', ['lepot', 'nega', 'frizer', 'kozmetik', 'beauty', 'hair', 'salon']],
  ['cap', ['obrazovanj', 'edukacij', 'skol', 'kurs', 'fakultet', 'educa', 'school', 'course']],
  ['shield', ['osiguranj', 'insuranc']],
  ['dumbbell', ['sport', 'teretan', 'gym', 'fitnes', 'trening']],
  ['book', ['knjig', 'book']],
  ['leaf', ['vrt', 'biljk', 'cvec', 'garden', 'plant']],
  ['ticket', ['bioskop', 'pozorist', 'koncert', 'ulaznic', 'cinema', 'movie', 'concert', 'ticket']],
  ['bell', ['podsetn', 'remind']],
  ['dots', ['ostal', 'razno', 'other', 'misc']],
];

// Lower case, no diacritics: "Kućni" and "kucni" are the same word to a
// person typing either. normalize() is present on Hermes but guarded anyway.
export function plainText(text) {
  let s = String(text ?? '').toLowerCase().replace(/đ/g, 'dj');
  if (typeof s.normalize === 'function') s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return s.replace(/[čć]/g, 'c').replace(/š/g, 's').replace(/ž/g, 'z');
}

function words(name) {
  return plainText(name).split(/[^a-z0-9]+/).filter(Boolean);
}

// Whole words only: "Plan" is a plan, "Planinarenje" is not.
const EXACT = { plan: 'calendar', planovi: 'calendar', plans: 'calendar', sastanak: 'calendar', meeting: 'calendar' };

export function categoryIcon(name) {
  const ws = words(name);
  const exact = ws.map((w) => EXACT[w]).find(Boolean);
  if (exact) return exact;
  for (const [icon, stems] of RULES) {
    if (ws.some((w) => stems.some((stem) => w.startsWith(stem)))) return icon;
  }
  return null;
}

// "Trafika" -> "T", "Kućni ljubimci" -> "KL". Little words (i, za, na) are
// skipped: "Kafa i izlasci" takes its K and I from Kafa and izlasci.
export function monogram(name) {
  const parts = String(name ?? '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2);
  const letters = parts.slice(0, 2).map((w) => w[0].toUpperCase());
  if (letters.length) return letters.join('');
  const first = String(name ?? '').trim()[0];
  return first ? first.toUpperCase() : '?';
}
