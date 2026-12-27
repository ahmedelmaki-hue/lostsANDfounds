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
  bag: ['bag', 'handbag', 'hand bag', 'backpack', 'schoolbag', 'satchel', 'suitcase', 'luggage', 'rucksack', 'briefcase', 'tote', 'duffel', 'clutch', 'tool bag', 'toolbag', 'tool box', 'toolbox', 'tool case'],
  phone: ['phone', 'smartphone', 'cellphone', 'mobile', 'iphone', 'handset', 'galaxy', 'redmi', 'android'],
  tablet: ['tablet', 'ipad', 'galaxy tab', 'tablet computer'],
  laptop: ['laptop', 'macbook', 'ultrabook', 'chromebook', 'notebook computer', 'laptop computer', 'portable computer'],
  earbud: ['earbud', 'earphone', 'headphone', 'airpod', 'ear pod', 'earpod', 'headset', 'airpod case', 'airpod charging case', 'galaxy bud', 'earbud case', 'earbud charging case'],
  hearingaid: ['hearing aid', 'hearing device'],
  stethoscope: ['stethoscope'],
  powerbank: ['powerbank', 'power bank', 'portable charger', 'battery pack', 'portable battery', 'external battery'],
  charger: ['charger', 'phone charger', 'laptop charger', 'watch charger', 'charging cable', 'charging adapter', 'power adapter', 'usb cable', 'charger cable', 'cable', 'adapter'],
  avcable: ['hdmi cable', 'hdmi adapter', 'aux cable', 'audio cable', 'ethernet cable', 'network cable', 'internet cable'],
  watch: ['watch', 'watche', 'wristwatch', 'smartwatch', 'chronograph', 'timepiece', 'fitness tracker', 'fitness band', 'smart band', 'smartband', 'ساعة', 'ساعه'],
  remote: ['remote', 'remote control', 'tv remote', 'tv remote control', 'television remote', 'television remote control', 'ac remote', 'ac remote control'],
  modem: ['modem', 'router', 'mifi', 'hotspot', 'mobile hotspot', 'dongle', 'wifi adapter', 'wireless adapter', 'internet device', 'network device', 'wifi device'],
  usbdrive: ['usb', 'flash drive', 'usb flash drive', 'usb drive', 'usb stick', 'memory stick', 'pen drive', 'pendrive', 'thumb drive', 'flash memory', 'usb flash'],
  harddrive: ['hard drive', 'hard disk', 'external hard drive', 'external drive', 'ssd', 'portable ssd'],
  memorycard: ['memory card', 'sd card'],
  simcard: ['sim card', 'sim'],
  camera: ['camera', 'camcorder', 'dslr'],
  // Things whose name holds the name of another thing: without their own line they were that thing.
  cctv: ['security camera', 'surveillance camera', 'cctv', 'cctv camera', 'ip camera'],
  vr: ['vr', 'vr headset', 'vr glasse', 'virtual reality', 'virtual reality headset', 'virtual reality glasse'],
  sparescreen: ['phone screen', 'iphone screen', 'mobile screen', 'mobile phone screen', 'smartphone screen', 'tablet screen', 'ipad screen', 'laptop screen'],
  clock: ['clock', 'wall clock', 'alarm clock', 'table clock'],
  graphicscard: ['graphic card', 'video card', 'gpu'],
  mouse: ['mouse', 'computer mouse'],
  keyboard: ['keyboard', 'computer keyboard'],
  stylus: ['stylu', 'stylus pen'],
  controller: ['controller', 'game controller', 'gamepad', 'joystick'],
  lens: ['camera lens', 'lens'],
  contactlens: ['contact lens', 'contact lense'],
  tripod: ['tripod'],
  drone: ['drone', 'quadcopter'],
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
  // An official Libyan document, not a book to write in.
  familybooklet: ['family booklet', 'family book', 'family record book', 'family registration book', 'family register'],
  book: ['book', 'notebook', 'paper notebook', 'exercise book', 'textbook', 'diary', 'notepad', 'journal'],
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

/** Words that only describe when the name also says another thing: "mobile charger", "Galaxy Watch", "USB modem". */
const WEAK = new Set(['mobile', 'galaxy', 'android', 'usb', 'id', 'glass', 'purse']);

/** Parts and accessories, and the things they belong to: "iPhone case" is a case, not a phone. */
const ACCESSORIES: Record<string, string> = {
  case: 'case', cover: 'case', sleeve: 'case', pouch: 'case',
  strap: 'strap', band: 'strap',
  holder: 'stand', stand: 'stand', mount: 'stand',
  protector: 'protector',
};
const OWNERS = new Set(['phone', 'tablet', 'laptop', 'watch', 'camera', 'console', 'passport']);

function accessoryKind(owner: string, accessory: string): Kinds {
  if (accessory === 'case' && (owner === 'laptop' || owner === 'camera')) return { known: new Set(['bag']), other: new Set() };
  const part = owner === 'passport' && accessory === 'stand' ? 'case' : accessory; // a passport holder is a cover
  return { known: new Set([`${owner} ${part}`]), other: new Set() };
}

/**
 * The thing one name stands for. In English it comes last and the words before it describe it: an
 * "iPhone charger" is a charger and a "laptop bag" a bag. Reading every word made a charger and a
 * phone "the same kind of item".
 */
function mainThing(name: string, brand: string): Kinds {
  const all = kindsIn(name, brand);
  // "charger for iPhone": what follows "for" only says what it belongs to.
  const [thing, owner] = name.split(/\bfor\b(.*)/is);
  if (owner && size(kindsIn(thing, brand))) {
    const accessory = words(thing).map((w) => ACCESSORIES[w]).filter(Boolean).at(-1);
    const of = [...kindsIn(owner).known].find((k) => OWNERS.has(k));
    if (accessory && of && !kindsIn(thing).known.size) return accessoryKind(of, accessory);
    return mainThing(thing, brand);
  }

  const w = words(name);
  let hits: { kinds: string[]; end: number; weak: boolean }[] = [];
  for (let i = 0; i < w.length; ) {
    let step = 1;
    for (let n = Math.min(LONGEST, w.length - i); n > 0; n--) {
      const phrase = w.slice(i, i + n).join(' ');
      const kinds = VOCABULARY.get(phrase);
      if (!kinds) continue;
      hits.push({ kinds, end: i + n, weak: WEAK.has(phrase) });
      step = n;
      break;
    }
    i += step;
  }
  if (!hits.length) return all;
  // A "money bag" may be reported as the money, a "phone wallet case" as a wallet: both stay.
  if (hits.length > 1 && hits.some((h) => !h.weak && h.kinds.some((k) => k === 'wallet' || k === 'cash'))) return all;

  const accessory = w.slice(hits[hits.length - 1].end).map((x) => ACCESSORIES[x]).filter(Boolean).at(-1);
  const belongsTo = hits.flatMap((h) => h.kinds).filter((k) => OWNERS.has(k)).at(-1);
  if (accessory && belongsTo) return accessoryKind(belongsTo, accessory);

  if (hits.some((h) => !h.weak)) hits = hits.filter((h) => !h.weak);
  const found = hits.flatMap((h) => h.kinds);
  // "car key remote" opens the car; it is not the remote of a TV.
  // And an "HP laptop notebook" is the computer.
  const known = found.includes('key') && found.includes('remote') ? ['key'] : found.includes('laptop') && found.includes('book') ? ['laptop'] : hits[hits.length - 1].kinds;
  return { known: new Set(known), other: all.other };
}

/** The things a report's name stands for: "wallet with ID card" and "phone and charger" are two each. */
function namedThings(name: string, brand: string): Kinds {
  const outside = name.replace(/\([^)]*\)/g, ' ');
  const text = size(kindsIn(outside, brand)) ? outside : name;
  const out: Kinds = { known: new Set(), other: new Set() };
  for (const part of text.split(/\b(?:with|and|plus|or|containing|including|inside|in)\b|[,/+&]/i)) {
    const k = mainThing(part, brand);
    k.known.forEach((x) => out.known.add(x));
    k.other.forEach((x) => out.other.add(x));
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

/** A tool bag is not a handbag or a school bag; plain "bag" can be any of them. */
function bagUse(r: MatchableReport): 'tools' | 'carried' | null {
  const name = (r.ai_attributes?.item_type ?? '').toLowerCase();
  if (!kindsIn(name).known.has('bag')) return null;
  if (/\btool/.test(name)) return 'tools';
  return /hand ?bag|back ?pack|rucksack|satchel|suitcase|luggage|briefcase|tote|clutch|\b(school|travel|laptop|shoulder|women|ladies)/.test(name) ? 'carried' : null;
}

/** The contract of a car is not the contract of a house; plain "contract" can be either. */
function paperUse(r: MatchableReport): 'car' | 'property' | null {
  const name = (r.ai_attributes?.item_type ?? '').toLowerCase();
  if (!/\b(contract|deed|agreement|lease|ownership|title)\b/.test(name)) return null;
  const car = /\b(car|vehicle|motorcycle|truck)\b/.test(name);
  const property = /\b(property|real estate|house|home|land|apartment|flat|building|shop|store)\b/.test(name);
  return car === property ? null : car ? 'car' : 'property';
}

export function compareKinds(a: MatchableReport, b: MatchableReport): KindVerdict {
  const verdict = compareNames(a, b);
  if (verdict === 'different') return verdict;
  for (const use of [keyUse, bagUse, paperUse]) {
    const [ua, ub] = [use(a), use(b)];
    if (ua && ub && ua !== ub) return 'different';
  }
  return verdict;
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
    const kind = namedThings(ai?.item_type ?? '', brand);
    // The name is only a maker and a model ("Samsung S23"): the search words say what it is, if they agree.
    if (!size(kind) && wide.known.size === 1) wide.known.forEach((k) => kind.known.add(k));
    // "notebook" is a paper one, unless the search words speak of a computer.
    if (kind.known.has('book') && wide.known.has('laptop')) kind.known.delete('book'), kind.known.add('laptop');
    return { kind, wide, keywords: keywords.length };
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
