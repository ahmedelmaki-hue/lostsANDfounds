import type { MatchableReport } from './types.js';

/**
 * What kind of thing a report is about, from the AI's item_type and keywords.
 *
 * The AI names the same thing in many ways ("wristwatch", "watch"; "power bank", "portable
 * charger"). A pair that is ruled out here is never scored and nobody sees that it was lost,
 * so two reports are "different" only when that is known: both kinds are in the list below
 * and differ, or neither report's keywords mention the other's kind. "likely" = the names
 * differ but the keywords point at the same thing; "unsure" = it cannot be told.
 */

/** Kind → the ways to write it. Words are given in the singular; phrases win over single words. */
const KINDS: Record<string, string[]> = {
  wallet: ['wallet', 'purse', 'cardholder', 'card holder', 'billfold', 'coin purse', 'money clip'],
  // "purse" is a wallet here (British use): in both lists it made a wallet and a handbag look like one kind.
  bag: ['bag', 'handbag', 'hand bag', 'backpack', 'schoolbag', 'satchel', 'suitcase', 'luggage', 'rucksack', 'briefcase', 'tote', 'duffel', 'clutch'],
  phone: ['phone', 'smartphone', 'cellphone', 'mobile', 'iphone', 'handset', 'galaxy', 'redmi', 'android'],
  tablet: ['tablet', 'ipad', 'galaxy tab', 'tablet computer'],
  laptop: ['laptop', 'macbook', 'ultrabook', 'chromebook', 'notebook', 'notebook computer', 'laptop computer', 'portable computer'],
  earbud: ['earbud', 'earphone', 'headphone', 'airpod', 'ear pod', 'earpod', 'headset', 'airpod case', 'airpod charging case', 'earbud case', 'earbud charging case'],
  powerbank: ['powerbank', 'power bank', 'portable charger', 'battery pack', 'portable battery', 'external battery'],
  charger: ['charger', 'phone charger', 'laptop charger', 'watch charger', 'charging cable', 'charging adapter', 'power adapter', 'usb cable', 'charger cable'],
  watch: ['watch', 'watche', 'wristwatch', 'smartwatch', 'chronograph', 'timepiece', 'fitness tracker', 'fitness band', 'smart band', 'smartband', 'ساعة', 'ساعه'],
  remote: ['remote', 'remote control', 'tv remote', 'tv remote control', 'television remote', 'television remote control', 'ac remote', 'ac remote control'],
  modem: ['modem', 'router', 'mifi', 'hotspot', 'mobile hotspot', 'dongle'],
  usbdrive: ['usb', 'flash drive', 'usb flash drive', 'usb drive', 'usb stick', 'memory stick', 'pen drive', 'pendrive', 'thumb drive', 'flash memory', 'usb flash'],
  harddrive: ['hard drive', 'hard disk', 'external hard drive', 'external drive', 'ssd', 'portable ssd'],
  memorycard: ['memory card', 'sd card'],
  simcard: ['sim card', 'sim'],
  camera: ['camera', 'camcorder', 'dslr'],
  console: ['console', 'playstation', 'nintendo', 'xbox'],
  speaker: ['speaker'],
  screen: ['screen', 'monitor', 'display', 'tv', 'television', 'tv screen'],
  key: ['key', 'keychain', 'keyring', 'key ring', 'key fob', 'key holder', 'car remote', 'remote key', 'fob'],
  passport: ['passport', 'travel document'],
  idcard: ['id', 'id card', 'identity card', 'identification card', 'national id', 'national id card', 'personal id'],
  licence: ['driver license', 'driver licence', 'driving license', 'driving licence'],
  bankcard: ['bank card', 'credit card', 'debit card', 'atm card', 'visa card', 'payment card'],
  certificate: ['certificate', 'diploma'],
  cash: ['cash', 'money', 'banknote'],
  ring: ['ring'],
  necklace: ['necklace', 'pendant', 'gold chain', 'silver chain', 'locket'],
  bracelet: ['bracelet', 'bangle'],
  earring: ['earring'],
  glasses: ['glass', 'glasse', 'eyeglass', 'eyeglasse', 'sunglass', 'sunglasse', 'sun glasse', 'spectacle', 'eyewear', 'glasse case', 'sunglasse case'],
  jacket: ['jacket', 'coat', 'hoodie', 'sweatshirt', 'sweater', 'blazer', 'jumper'],
  shoe: ['shoe', 'sneaker', 'trainer', 'boot', 'running shoe', 'sports shoe', 'loafer'],
  // Open shoes are another thing to look for than sneakers ("سبادري" against "شبشب").
  sandal: ['sandal', 'slipper', 'flip flop', 'flip-flop', 'house slipper'],
  hat: ['hat', 'cap', 'beanie'],
  scarf: ['scarf', 'hijab', 'headscarf', 'shawl'],
  cat: ['cat', 'kitten'],
  dog: ['dog', 'puppy'],
  bird: ['bird', 'parrot', 'cockatiel', 'canary', 'budgie', 'parakeet'],
  bottle: ['bottle', 'thermo', 'flask', 'tumbler'],
  umbrella: ['umbrella', 'parasol'],
  beads: ['prayer bead', 'worry bead', 'rosary', 'misbaha', 'tasbih', 'masbaha', 'sibha'],
  plate: ['license plate', 'licence plate', 'number plate', 'car plate', 'vehicle plate'],
  stroller: ['stroller', 'pushchair', 'pram', 'baby carriage'],
  helmet: ['helmet'],
  toy: ['toy', 'doll', 'teddy', 'teddy bear', 'stuffed animal', 'plush'],
  book: ['book', 'paper notebook', 'exercise book', 'textbook', 'diary', 'notepad', 'journal'],
  cane: ['cane', 'walking stick', 'crutch', 'crutche'],
  medicine: ['medicine', 'medication', 'pill', 'medicine bag'],
};

/** Words that describe the item but do not say what it is. */
const NOT_KIND = new Set(
  `black white gray grey silver gold golden red blue navy green brown beige yellow orange pink purple dark light colour color
  small medium large big mini new old used leather plastic metal steel fabric wooden glossy
  device item object thing personal electronic accessory product set pair piece bunch box envelope sum
  wireless bluetooth portable gaming smart digital analog analogue automatic quartz wifi internet external
  men man women woman lady ladie kid child children baby wrist hand car house home school travel sport winter summer
  the a an and or of in on at with for from my its his her s يد`.split(/\s+/),
);

const singular = (w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

/** Lowercase words in the singular; codes with digits ("S21", "4G") say nothing about the kind. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’]s?\b/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w && !/\d/.test(w))
    .map(singular);
}

const VOCABULARY = new Map<string, string[]>();
for (const [kind, names] of Object.entries(KINDS)) for (const n of names) VOCABULARY.set(n, [...(VOCABULARY.get(n) ?? []), kind]);
const LONGEST = Math.max(...[...VOCABULARY.keys()].map((n) => n.split(' ').length));

interface Kinds {
  /** Kinds of the list above. */
  known: Set<string>;
  /** Words that may name a kind the list does not have. */
  other: Set<string>;
}

export function kindsIn(text: string, brand = ''): Kinds {
  const out: Kinds = { known: new Set(), other: new Set() };
  const w = words(text);
  const brandWords = new Set(words(brand));
  for (let i = 0; i < w.length; ) {
    let step = 0;
    for (let n = Math.min(LONGEST, w.length - i); n > 0 && !step; n--) {
      const kinds = VOCABULARY.get(w.slice(i, i + n).join(' '));
      if (!kinds) continue;
      kinds.forEach((k) => out.known.add(k));
      step = n;
    }
    if (!step) {
      if (w[i].length > 1 && !NOT_KIND.has(w[i]) && !brandWords.has(w[i])) out.other.add(w[i]);
      step = 1;
    }
    i += step;
  }
  return out;
}

const overlap = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x)).length;
const size = (k: Kinds) => k.known.size + k.other.size;

export type KindVerdict = 'same' | 'likely' | 'unsure' | 'different';

/**
 * Keys open a car or a door. "car keys" and "house keys" are two things; plain "keys" can be either,
 * so it stays comparable with both.
 */
function keyUse(r: MatchableReport): 'car' | 'house' | null {
  const name = (r.ai_attributes?.item_type ?? '').toLowerCase();
  if (!kindsIn(name).known.has('key')) return null;
  if (/\b(car|vehicle|motorcycle|motorbike|scooter|truck)\b|car remote|remote key|key fob|\bfob\b/.test(name)) return 'car';
  if (/\b(house|home|door|apartment|flat|office|room|gate|padlock|locker)\b/.test(name)) return 'house';
  return null;
}

export function compareKinds(a: MatchableReport, b: MatchableReport): KindVerdict {
  const verdict = compareNames(a, b);
  if (verdict === 'different') return verdict;
  const [ua, ub] = [keyUse(a), keyUse(b)];
  return ua && ub && ua !== ub ? 'different' : verdict;
}

function compareNames(a: MatchableReport, b: MatchableReport): KindVerdict {
  const read = (r: MatchableReport) => {
    const ai = r.ai_attributes;
    const brand = `${r.brand ?? ''} ${ai?.brand ?? ''}`;
    const keywords = ai?.keywords_en ?? [];
    const wide: Kinds = { known: new Set(), other: new Set() };
    for (const k of keywords) {
      const found = kindsIn(k, brand);
      found.known.forEach((x) => wide.known.add(x));
      found.other.forEach((x) => wide.other.add(x));
    }
    return { kind: kindsIn(ai?.item_type ?? '', brand), wide, keywords: keywords.length };
  };
  const x = read(a);
  const y = read(b);
  if (!size(x.kind) || !size(y.kind)) return 'unsure'; // not analysed yet, or no name given

  const shared = overlap(x.kind.known, y.kind.known) + overlap(x.kind.other, y.kind.other);
  if (overlap(x.kind.known, y.kind.known) || shared / Math.min(size(x.kind), size(y.kind)) >= 0.5) return 'same';

  // The names differ: does each report's list of search words mention what the other one is?
  const mentions = (kind: Kinds, wide: Kinds) => overlap(kind.known, wide.known) + overlap(kind.other, wide.other) > 0;
  const ab = mentions(x.kind, y.wide);
  const ba = mentions(y.kind, x.wide);
  if (x.kind.known.size && y.kind.known.size) return ab && ba ? 'likely' : 'different';
  if (ab && ba) return 'same';
  if (ab || ba) return 'likely';
  return x.keywords >= 3 && y.keywords >= 3 ? 'different' : 'unsure';
}
