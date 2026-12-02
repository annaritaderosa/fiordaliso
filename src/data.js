export const FAMILIES = {
  Maglieria: ["Maglie leggere", "Pullover", "Cardigan", "Dolcevita"],
  Pantaloni: ["Jeans", "Pantaloni in tessuto", "Chino", "Pantaloni elasticizzati"],
  Accessori: ["Foulard", "Sciarpe", "Cinture", "Borse"],
};

export const CSV_HEADERS = [
  "codice", "nome", "categoria", "famiglia", "foto", "prezzo_ivato",
  "pezzi_venduti", "vendite_nette", "giacenza_teorica", "giacenza_verificata",
];

export const SHELVES = [
  { id: "vetrina", name: "Vetrina", capacity: 4, icon: "✳", note: "Primo sguardo dalla strada" },
  { id: "tavolo", name: "Tavolo all’ingresso", capacity: 6, icon: "▤", note: "Accoglienza e novità" },
  { id: "maglieria", name: "Parete maglieria", capacity: 8, icon: "▥", note: "Piegati e appesi" },
  { id: "pantaloni", name: "Stender pantaloni", capacity: 8, icon: "⌁", note: "Prova e confronto" },
  { id: "accessori", name: "Espositore accessori", capacity: 6, icon: "◇", note: "Dettagli da abbinare" },
];

const stamp = (code, name, category, family, color, type, price, sold, net, theoretical, verified) => ({
  code, name, category, family, color, type, price, sold, net, theoretical, verified,
  photoName: "", image: "", demo: true,
});

export const DEMO_CATALOG = [
  stamp("RIVA-01", "Maglia Riva", "Maglieria", "Maglie leggere", "#d9a98b", "top", 36.60, 18, 540, 6, 2),
  stamp("NUBE-02", "Cardigan Nube", "Maglieria", "Cardigan", "#91a99a", "cardigan", 59.00, 9, 435, 11, 8),
  stamp("DENIM-03", "Jeans Alba", "Pantaloni", "Jeans", "#6e8eaa", "jeans", 74.90, 14, 859, 5, 0),
  stamp("ARIA-04", "Foulard Aria", "Accessori", "Foulard", "#c99082", "scarf", 24.90, 7, 143, 7, null),
];

export const INITIAL_BRIEF = "Prepara l’esposizione del prossimo turno. Costruisci una proposta riconoscibile all’ingresso, scegli almeno un abbinamento tra categorie e verifica la disponibilità dei prodotti a cui dai più visibilità. Spiega le tue scelte usando il report delle vendite e le giacenze.";
