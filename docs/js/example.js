// Dados FICTÍCIOS para conhecer o painel: sorteio fixo, sempre com o mesmo resultado.

/** nome científico, nome comum, horas de maior atividade, frequência relativa */
const SPECIES = [
  ["Pitangus sulphuratus", "Great Kiskadee", [6, 7, 8, 16, 17], 9], ["Turdus leucomelas", "Pale-breasted Thrush", [5, 6, 7, 17], 8], ["Vanellus chilensis", "Southern Lapwing", [5, 6, 18, 19, 21], 7],
  ["Tyrannus melancholicus", "Tropical Kingbird", [6, 7, 10, 16], 7], ["Cariama cristata", "Red-legged Seriema", [6, 7, 8], 6], ["Ramphastos toco", "Toco Toucan", [7, 8, 9, 16, 17], 6],
  ["Thraupis sayaca", "Sayaca Tanager", [7, 8, 9, 15], 5], ["Furnarius rufus", "Rufous Hornero", [6, 7, 8, 9, 16], 5], ["Psittacara leucophthalmus", "White-eyed Parakeet", [7, 8, 16, 17], 5],
  ["Nyctidromus albicollis", "Common Pauraque", [0, 1, 3, 4, 19, 20, 21, 22], 6], ["Megascops choliba", "Tropical Screech-Owl", [0, 1, 2, 20, 22, 23], 4], ["Nyctibius griseus", "Common Potoo", [1, 2, 3, 21, 23], 3],
  ["Cyanocorax cristatellus", "Curl-crested Jay", [7, 8, 9, 10], 4], ["Rupornis magnirostris", "Roadside Hawk", [8, 9, 10, 11, 14], 4], ["Colaptes campestris", "Campo Flicker", [7, 8, 15, 16], 4],
  ["Crypturellus undulatus", "Undulated Tinamou", [5, 6, 17, 18], 4], ["Theristicus caudatus", "Buff-necked Ibis", [6, 17, 18], 4], ["Monasa nigrifrons", "Black-fronted Nunbird", [6, 7, 8, 17], 3],
  ["Ara ararauna", "Blue-and-yellow Macaw", [6, 7, 17], 4], ["Ara chloropterus", "Red-and-green Macaw", [7, 8, 16], 3], ["Anodorhynchus hyacinthinus", "Hyacinth Macaw", [7, 8, 17], 2],
  ["Crax fasciolata", "Bare-faced Curassow", [5, 6, 18], 2], ["Penelope superciliaris", "Rusty-margined Guan", [5, 6, 7], 3], ["Tinamus tao", "Gray Tinamou", [5, 18, 19], 1],
  ["Harpia harpyja", "Harpy Eagle", [9, 10], 1], ["Rhea americana", "Greater Rhea", [8, 15], 1], ["Basileuterus culicivorus", "Golden-crowned Warbler", [6, 7, 8, 9], 3], ["Engine", "Engine", [8, 11, 14], 1],
];

export function exampleCsv() {
  let seed = 20251006;
  const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const rows = ["Start (s),End (s),Scientific name,Common name,Confidence,File"];
  for (let day = 6; day <= 11; day++) {
    for (let slot = 0; slot < 48; slot++) {
      const hour = slot >> 1, file = `202510${String(day).padStart(2, "0")}_${String(hour).padStart(2, "0")}${slot % 2 ? "30" : "00"}00.WAV`;
      for (const [sci, common, peak, weight] of SPECIES) {
        if (random() > weight * (peak.includes(hour) ? 0.045 : 0.004)) continue;
        const base = 0.35 + random() * 0.6, calls = 1 + Math.floor(random() * 5);
        for (let i = 0; i < calls; i++) {
          const start = Math.floor(random() * 57);
          rows.push([start, start + 3, sci, common, Math.min(0.99, base * (0.85 + random() * 0.2)).toFixed(4), file].join(","));
        }
      }
    }
  }
  return rows.join("\n");
}
