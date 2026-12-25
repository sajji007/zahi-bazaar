// The 3D category pictures (public/art, chosen in scripts/art/pictures.py).
const BY_SLUG: Record<string, string> = { kapre: 'clothes', jewellery: 'jewelry', medicine: 'pharmacy', cosmetics: 'health-beauty', toys: 'baby-kids', 'other-products': 'parcel' };
const OWN = ['clothes', 'bags', 'furniture', 'tools', 'grocery', 'drinking-water', 'food', 'mobiles', 'electronics', 'fashion', 'home-kitchen', 'health-beauty', 'baby-kids', 'books-stationery', 'shoes', 'jewelry', 'bakery', 'meat', 'vegetables', 'fruits', 'pharmacy', 'sports'];
// a category the owner makes himself gets the nearest picture by its name
const WORDS: [RegExp, string][] = [[/bag|purse/, 'bags'], [/furnitur|sofa|bed/, 'furniture'], [/tool|hardware|cement|paint/, 'tools'], [/lad(y|ies)|women|dress|suit|dupatta/, 'fashion'], [/shoe|chappal|sandal/, 'shoes'], [/cloth|wear|garment|kapr/, 'clothes'], [/jewel|ring|watch/, 'jewelry'], [/mobile|phone/, 'mobiles'], [/electr|fan|light|appliance/, 'electronics'],
  [/water|pani|drink/, 'drinking-water'], [/bak|cake|bread|sweet|mithai/, 'bakery'], [/meat|chicken|beef|gosht|fish/, 'meat'], [/veg|sabz/, 'vegetables'], [/fruit|phal/, 'fruits'], [/food|restaurant|pizza|burger/, 'food'], [/grocer|kiryana|karyana|store/, 'grocery'],
  [/medic|pharm|dawa/, 'pharmacy'], [/beaut|health|cosmetic|makeup/, 'health-beauty'], [/kid|baby|toy|bach/, 'baby-kids'], [/book|station|school/, 'books-stationery'], [/sport|cricket|game/, 'sports'], [/home|kitchen|house/, 'home-kitchen']];
export const catArt = (slug: string) => { const s = slug.toLowerCase(); return `/art/${BY_SLUG[s] ?? (OWN.includes(s) ? s : WORDS.find(([r]) => r.test(s))?.[1] ?? 'tag')}.webp`; };
// eslint-disable-next-line @next/next/no-img-element
export function CatArt({ slug, size = 44 }: { slug: string; size?: number }) { return <img className="catart" src={catArt(slug)} alt="" width={size} height={size} loading="lazy" />; }
