// Zahi Bazaar's own category pictures (public/art, drawn by scripts/art/cats.py).
const BY_SLUG: Record<string, string> = { clothes: 'fashion-w', kapre: 'fashion-w', jewellery: 'jewelry', medicine: 'pharmacy', cosmetics: 'health-beauty', toys: 'baby-kids' };
const OWN = ['grocery', 'drinking-water', 'food', 'mobiles', 'electronics', 'fashion', 'home-kitchen', 'health-beauty', 'baby-kids', 'books-stationery', 'shoes', 'jewelry', 'bakery', 'meat', 'vegetables', 'fruits', 'pharmacy', 'sports'];
// a category the owner makes himself gets the nearest picture by its name
const WORDS: [RegExp, string][] = [[/lad(y|ies)|women|dress|suit|dupatta/, 'fashion-w'], [/shoe|chappal|sandal/, 'shoes'], [/cloth|wear|garment|kapr/, 'fashion'], [/jewel|ring|watch/, 'jewelry'], [/mobile|phone/, 'mobiles'], [/electr|fan|light|appliance/, 'electronics'],
  [/water|pani|drink/, 'drinking-water'], [/bak|cake|bread|sweet|mithai/, 'bakery'], [/meat|chicken|beef|gosht|fish/, 'meat'], [/veg|sabz/, 'vegetables'], [/fruit|phal/, 'fruits'], [/food|restaurant|pizza|burger/, 'food'], [/grocer|kiryana|karyana|store/, 'grocery'],
  [/medic|pharm|dawa/, 'pharmacy'], [/beaut|health|cosmetic|makeup/, 'health-beauty'], [/kid|baby|toy|bach/, 'baby-kids'], [/book|station|school/, 'books-stationery'], [/sport|cricket|game/, 'sports'], [/home|kitchen|house|furnitur/, 'home-kitchen']];
export const catArt = (slug: string) => { const s = slug.toLowerCase(); return `/art/cat-${BY_SLUG[s] ?? (OWN.includes(s) ? s : WORDS.find(([r]) => r.test(s))?.[1] ?? 'tag')}.svg`; };
// eslint-disable-next-line @next/next/no-img-element
export function CatArt({ slug, size = 44 }: { slug: string; size?: number }) { return <img className="catart" src={catArt(slug)} alt="" width={size} height={size} loading="lazy" />; }
