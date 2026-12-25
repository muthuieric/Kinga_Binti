/** Not checked by a Maa speaker. */
const GLOSS: [string, string][] = [
  ["female genital mutilation", "emuratare oo ntoyie"],
  ["circumcision", "emuratare"],
  ["child marriage", "enkiyieu e nkera"],
  ["early marriage", "enkiyieu e nkera"],
  ["girls", "intoyie"],
  ["girl", "entito"],
  ["children", "inkera"],
  ["child", "enkerai"],
  ["school", "osukul"],
  ["education", "enkisoma"],
  ["protect", "aring'are"],
  ["community", "olosho"],
  ["mother", "yieyio"],
  ["father", "papa"],
  ["elders", "ilpayiani"],
  ["health", "eseriani"],
  ["stop", "aitoki"],
  ["future", "enkata naaponu"],
  ["thank you", "ashe oleng"],
  ["we", "iyiook"],
  ["our", "lang"],
  ["and", "o"],
  ["is", "ena"],
  ["must", "keyielo"],
  ["go to", "nilo"],
  ["harmful", "torrono"],
  ["love", "anyor"],
  ["peace", "eserian"],
  ["help", "aretoo"],
];

const RULES = GLOSS.map(([en, maa]) => ({ en, maa, pattern: new RegExp(`\\b${en}\\b`, "g") }));

/** The words and phrases of a text that are in the word list, the longest phrases first. */
export function glossaryWords(text: string): [en: string, maa: string][] {
  let rest = text.toLowerCase();
  const found: [string, string][] = [];
  for (const { en, maa, pattern } of RULES) {
    if (rest.search(pattern) === -1) continue;
    found.push([en, maa]);
    rest = rest.replace(pattern, " ");
  }
  return found;
}
