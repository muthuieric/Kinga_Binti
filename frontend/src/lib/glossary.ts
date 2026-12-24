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
  ["the", ""],
  ["must", "keyielo"],
  ["go to", "nilo"],
  ["harmful", "torrono"],
  ["love", "anyor"],
  ["peace", "eserian"],
  ["help", "aretoo"],
];

const RULES = GLOSS.map(([en, maa]) => ({ en, maa, pattern: new RegExp(`\\b${en}\\b`, "g") }));

/** Word-for-word English → Maa draft, plus the glossary entries that matched. */
export function ruleBasedGlossary(text: string) {
  let out = text.toLowerCase();
  const used: [string, string][] = [];
  for (const { en, maa, pattern } of RULES) {
    if (out.search(pattern) === -1) continue;
    used.push([en, maa]);
    out = out.replace(pattern, maa);
  }
  out = out.replace(/\s+/g, " ").trim();
  return { out: out.charAt(0).toUpperCase() + out.slice(1), used };
}
