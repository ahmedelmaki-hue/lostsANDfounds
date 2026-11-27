import type { MatchableReport } from '../src/matching/types.js';

/**
 * Synthetic evaluation dataset with known ground-truth matches.
 * - 18 true lost/found pairs, written the way different people would describe
 *   the same item (English, Modern Standard Arabic, Libyan dialect, mixed).
 * - Hard negatives: same category / same place but a different item
 *   (different colour, brand or model), plus unrelated distractors.
 * Locations are real neighbourhoods in Tripoli, Benghazi and Misrata.
 */

const P = {
  tripoliUni: [32.8526, 13.2196],
  souqJuma: [32.8817, 13.2357],
  martyrsSq: [32.8956, 13.1803],
  gargaresh: [32.8494, 13.1197],
  airportRd: [32.8125, 13.1661],
  benghaziUni: [32.0791, 20.0995],
  benghaziCorniche: [32.1173, 20.0592],
  misrataCenter: [32.3754, 15.0925],
  misrataPort: [32.3636, 15.2133],
} as const;

type Loc = keyof typeof P;
let n = 0;
function r(type: 'lost' | 'found', loc: Loc, date: string, category: string, title: string, description: string, extra: Partial<MatchableReport> = {}): MatchableReport {
  const [lat, lng] = P[loc];
  // Small jitter so that pairs are near each other but not at the same point.
  const j = ((n * 37) % 11) / 10_000;
  n++;
  return { id: `${type[0].toUpperCase()}${String(n).padStart(2, '0')}`, type, title, description, category, event_date: date, lat: lat + j, lng: lng - j, ...extra };
}

export const reports: MatchableReport[] = [];
export const truePairs: [string, string][] = []; // [lostId, foundId]

function pair(lost: MatchableReport, found: MatchableReport) {
  reports.push(lost, found);
  truePairs.push([lost.id, found.id]);
}

// ---------------------------------------------------------------- true pairs
pair(
  r('lost', 'tripoliUni', '2026-10-05', 'wallet', 'Black leather wallet', 'Lost my black leather wallet in the engineering faculty cafeteria. Has a small scratch on the front.', { color: 'black' }),
  r('found', 'tripoliUni', '2026-10-05', 'wallet', 'محفظة سوداء', 'لقيت محفظة جلد سوداء في كافتيريا كلية الهندسة', { color: 'اسود' }),
);
pair(
  r('lost', 'souqJuma', '2026-10-08', 'phone', 'iPhone 13 blue', 'Blue iPhone 13 with a clear case and a sticker of a cat on the back', { color: 'blue', brand: 'Apple' }),
  r('found', 'souqJuma', '2026-10-09', 'phone', 'Found an iPhone', 'Found a blue iPhone in a transparent cover near Souq al Juma market, cat sticker on it', { color: 'blue', brand: 'Apple' }),
);
pair(
  r('lost', 'martyrsSq', '2026-10-10', 'keys', 'مفاتيح سيارة تويوتا', 'ضاعت مني مفاتيح سيارة تويوتا مع ميدالية حمراء في ميدان الشهداء', { brand: 'Toyota', color: 'red' }),
  r('found', 'martyrsSq', '2026-10-11', 'keys', 'Toyota car key with red keychain', 'Toyota key found on a bench at Martyrs Square, red keyring attached', { brand: 'Toyota', color: 'red' }),
);
pair(
  r('lost', 'gargaresh', '2026-10-12', 'bag', 'Grey school backpack', 'Grey Adidas backpack with math books, lost on the bus in Gargaresh', { color: 'grey', brand: 'Adidas' }),
  r('found', 'gargaresh', '2026-10-13', 'bag', 'شنطة ظهر رمادي اديداس', 'لقيت شنطة مدرسية رمادية ماركة اديداس فيها كتب', { color: 'رمادي', brand: 'Adidas' }),
);
pair(
  r('lost', 'airportRd', '2026-10-14', 'glasses', 'Prescription glasses', 'Black frame Ray-Ban prescription glasses in a brown case', { color: 'black', brand: 'Ray-Ban' }),
  r('found', 'airportRd', '2026-10-16', 'glasses', 'Glasses in brown case', 'Found eyeglasses with black frames inside a brown case at the petrol station on Airport Road', { color: 'black' }),
);
pair(
  r('lost', 'benghaziUni', '2026-10-03', 'electronics', 'Lenovo laptop', 'Silver Lenovo ThinkPad laptop in a black sleeve, lost at Garyounis campus library', { color: 'silver', brand: 'Lenovo' }),
  r('found', 'benghaziUni', '2026-10-03', 'electronics', 'لابتوب لينوفو', 'وجدت لابتوب لينوفو فضي داخل غلاف أسود في مكتبة الجامعة', { color: 'فضي', brand: 'Lenovo' }),
);
pair(
  r('lost', 'benghaziCorniche', '2026-10-06', 'jewelry', 'Gold bracelet', 'Thin gold bracelet with a small heart charm, lost while walking on the corniche', { color: 'gold' }),
  r('found', 'benghaziCorniche', '2026-10-07', 'jewelry', 'اسوارة ذهب', 'لقيت اسوارة ذهبية رقيقة فيها قلب صغير على الكورنيش', { color: 'ذهبي' }),
);
pair(
  r('lost', 'misrataCenter', '2026-10-09', 'phone', 'Samsung Galaxy A54 black', 'Black Samsung A54, cracked screen protector, green silicone case', { color: 'black', brand: 'Samsung' }),
  r('found', 'misrataCenter', '2026-10-10', 'phone', 'Samsung phone found', 'Samsung phone with green cover found in a taxi in Misrata centre', { color: 'green', brand: 'Samsung' }),
);
pair(
  r('lost', 'misrataPort', '2026-10-11', 'documents', 'Passport and ID', 'Lost a blue folder with my passport inside near the port', { color: 'blue' }),
  r('found', 'misrataPort', '2026-10-12', 'documents', 'ملف أزرق فيه جواز سفر', 'لقيت ملف ازرق فيه جواز سفر قرب الميناء', { color: 'ازرق' }),
);
pair(
  r('lost', 'tripoliUni', '2026-10-15', 'clothing', 'Navy blue jacket', 'Navy North Face jacket left in lecture hall 3', { color: 'navy', brand: 'The North Face' }),
  r('found', 'tripoliUni', '2026-10-16', 'clothing', 'جاكيت كحلي', 'جاكيت نورث فيس كحلي في المدرج رقم ٣', { color: 'كحلي', brand: 'North Face' }),
);
pair(
  r('lost', 'souqJuma', '2026-10-17', 'wallet', 'Brown wallet', 'Brown wallet, has my bank card and some dinars', { color: 'brown' }),
  r('found', 'souqJuma', '2026-10-19', 'wallet', 'Brown wallet found', 'Found a brown leather wallet near the vegetable market', { color: 'brown' }),
);
pair(
  r('lost', 'gargaresh', '2026-10-18', 'pet', 'Lost white cat', 'White Persian cat with a pink collar, very friendly, answers to "Lulu"', { color: 'white' }),
  r('found', 'gargaresh', '2026-10-19', 'pet', 'قطوس ابيض', 'لقيت قطة بيضاء شعرها طويل وعليها طوق وردي في قرقارش', { color: 'ابيض' }),
);
pair(
  r('lost', 'martyrsSq', '2026-10-20', 'electronics', 'AirPods Pro', 'White AirPods Pro case with my initials engraved', { color: 'white', brand: 'Apple' }),
  r('found', 'martyrsSq', '2026-10-20', 'electronics', 'Earbuds case', 'Found white Apple AirPods case near the clock tower, something engraved on it', { color: 'white', brand: 'Apple' }),
);
pair(
  r('lost', 'benghaziUni', '2026-10-21', 'keys', 'House keys', 'Three house keys on a ring with a blue plastic tag', { color: 'blue' }),
  r('found', 'benghaziUni', '2026-10-22', 'keys', 'مفاتيح بيت', 'لقيت ٣ مفاتيح في حلقة مع ميدالية زرقاء', { color: 'زرقاء' }),
);
pair(
  r('lost', 'airportRd', '2026-10-22', 'bag', 'Red handbag', 'Red women handbag, Zara, with make-up inside', { color: 'red', brand: 'Zara' }),
  r('found', 'airportRd', '2026-10-24', 'bag', 'Handbag found', 'Red handbag (Zara) found in a café on Airport Road', { color: 'red', brand: 'Zara' }),
);
pair(
  r('lost', 'misrataCenter', '2026-10-25', 'jewelry', 'Silver watch', 'Casio silver wrist watch with metal strap', { color: 'silver', brand: 'Casio' }),
  r('found', 'misrataCenter', '2026-10-26', 'jewelry', 'ساعة كاسيو', 'ساعة يد فضية نوع كاسيو لقيتها في الجامع', { color: 'فضي', brand: 'Casio' }),
);
pair(
  r('lost', 'tripoliUni', '2026-10-27', 'electronics', 'USB flash drive', 'Black SanDisk 64GB flash drive with my graduation project', { color: 'black', brand: 'SanDisk' }),
  r('found', 'tripoliUni', '2026-10-27', 'electronics', 'Flash memory', 'Small black SanDisk USB stick found plugged in a lab computer', { color: 'black', brand: 'SanDisk' }),
);
pair(
  r('lost', 'benghaziCorniche', '2026-10-28', 'phone', 'Xiaomi Redmi phone', 'Grey Redmi Note 12 with a black case', { color: 'grey', brand: 'Xiaomi' }),
  r('found', 'benghaziCorniche', '2026-10-30', 'phone', 'تلفون شاومي', 'لقيت تلفون ريدمي رمادي بجراب اسود', { color: 'رمادي', brand: 'Xiaomi' }),
);

// ---------------------------------------------------------- hard negatives
reports.push(
  // Same place & day as the black wallet, but a red one.
  r('found', 'tripoliUni', '2026-10-05', 'wallet', 'Red wallet', 'Red fabric wallet found near the engineering faculty entrance', { color: 'red' }),
  // Another blue phone near Souq al Juma, but a Samsung.
  r('found', 'souqJuma', '2026-10-09', 'phone', 'Blue Samsung phone', 'Blue Samsung Galaxy, no case', { color: 'blue', brand: 'Samsung' }),
  // Car keys, but Hyundai.
  r('found', 'martyrsSq', '2026-10-11', 'keys', 'مفتاح هيونداي', 'مفتاح سيارة هيونداي بدون ميدالية', { brand: 'Hyundai' }),
  // Black backpack, different brand.
  r('found', 'gargaresh', '2026-10-13', 'bag', 'Black Nike backpack', 'Black Nike backpack, empty', { color: 'black', brand: 'Nike' }),
  // Black Samsung phone, but found in Tripoli (far from Misrata).
  r('found', 'souqJuma', '2026-10-10', 'phone', 'Black Samsung', 'Black Samsung phone with green case', { color: 'black', brand: 'Samsung' }),
  // Gold necklace (not bracelet) on the corniche.
  r('found', 'benghaziCorniche', '2026-10-07', 'jewelry', 'Gold necklace', 'Gold necklace with a name pendant', { color: 'gold' }),
  // Lost items that have no found counterpart.
  r('lost', 'tripoliUni', '2026-10-06', 'wallet', 'Pink purse', 'Small pink purse with a mirror', { color: 'pink' }),
  r('lost', 'souqJuma', '2026-10-09', 'phone', 'iPhone 11 white', 'White iPhone 11 with a red case', { color: 'white', brand: 'Apple' }),
  r('lost', 'benghaziUni', '2026-10-04', 'electronics', 'HP laptop', 'Black HP Pavilion laptop', { color: 'black', brand: 'HP' }),
  r('lost', 'misrataPort', '2026-10-12', 'keys', 'مفاتيح مكتب', 'مفتاحين مكتب مع ميدالية خضراء', { color: 'green' }),
  // A found item from months earlier (outside the time window).
  r('found', 'airportRd', '2026-06-01', 'bag', 'Red handbag', 'Red handbag found at the airport road café', { color: 'red' }),
);

export const lostReports = () => reports.filter((x) => x.type === 'lost');
export const foundReports = () => reports.filter((x) => x.type === 'found');
