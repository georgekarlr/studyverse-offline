// Distances are in arena metres. Windups and recovery use the 60 Hz game clock.
// Each pair of moves gives the opponent a different rhythm and dodge strategy.
export const bosses = [
  {
    sky: '#fff0d8', counter: 'Hammerfall',
    id: 'iron', name: 'Iron Guardian', arena: 'Ancient fortress',
    hp: 520, speed: 2.4, scale: 1.78, stone: '#b7b4ae', accent: '#ffd276',
    moves: [
      { name: 'Hammer smash', kind: 'slam', wind: 54, radius: 3.7, damage: 32, rest: 68 },
      { name: 'Iron charge', kind: 'charge', wind: 56, radius: 1.85, damage: 25, rest: 58 },
    ],
  },
  {
    sky: '#755aa6', counter: 'Nightfall',
    id: 'shadow', name: 'Shadow Assassin', arena: 'Moonlit ruins',
    hp: 330, speed: 4.3, scale: 1.27, stone: '#8478bc', accent: '#de9cff',
    moves: [
      { name: 'Shadow step', kind: 'blink', wind: 45, radius: 2.1, damage: 17, rest: 30 },
      { name: 'Twin blades', kind: 'combo', wind: 32, radius: 2.6, damage: 12, hits: 2, rest: 50 },
    ],
  },
  {
    sky: '#ff9269', counter: 'Inferno',
    id: 'flame', name: 'Flame Golem', arena: 'Volcanic stone',
    hp: 470, speed: 2.65, scale: 1.86, stone: '#a47771', accent: '#ff923c',
    moves: [
      { name: 'Magma shot', kind: 'bolt', wind: 42, radius: 1.9, damage: 23, rest: 42 },
      { name: 'Eruption', kind: 'burst', wind: 58, radius: 3.4, damage: 30, rest: 62 },
    ],
  },
  {
    sky: '#b2e5ff', counter: 'Deep freeze',
    id: 'frost', name: 'Frost Knight', arena: 'Frozen temple',
    hp: 420, speed: 3.15, scale: 1.51, stone: '#98d3ea', accent: '#baffff',
    moves: [
      { name: 'Ice lance', kind: 'bolt', wind: 48, radius: 2.2, damage: 16, slow: 108, rest: 38 },
      { name: 'Glacial cleave', kind: 'slam', wind: 42, radius: 3.35, damage: 25, slow: 60, rest: 55 },
    ],
  },
  {
    sky: '#64678c', counter: 'Thunderbolt',
    id: 'thunder', name: 'Thunder Titan', arena: 'Storm sanctuary',
    hp: 485, speed: 2.85, scale: 1.88, stone: '#8394c4', accent: '#ffe768',
    moves: [
      { name: 'Lightning strike', kind: 'bolt', wind: 40, radius: 2.35, damage: 24, rest: 50 },
      { name: 'Shockwave', kind: 'wave', wind: 45, radius: 0.72, damage: 22, rest: 46 },
    ],
  },
  {
    sky: '#96eb97', counter: 'Venom strike',
    id: 'venom', name: 'Venom Beast', arena: 'Toxic jungle',
    hp: 390, speed: 3.85, scale: 1.55, stone: '#7ba99a', accent: '#abff65',
    moves: [
      { name: 'Poison pool', kind: 'pool', wind: 46, radius: 2.65, damage: 8, rest: 37 },
      { name: 'Fang lunge', kind: 'charge', wind: 37, radius: 1.45, damage: 21, rest: 56 },
    ],
  },
  {
    sky: '#6671ba', counter: 'Neon barrage',
    id: 'cyber', name: 'Cyber Samurai', arena: 'Neon stronghold',
    hp: 365, speed: 4, scale: 1.42, stone: '#65799b', accent: '#36ffef',
    moves: [
      { name: 'Blade rush', kind: 'charge', wind: 36, radius: 1.35, damage: 18, rest: 27 },
      { name: 'Triple cut', kind: 'combo', wind: 36, radius: 2.85, damage: 11, hits: 3, rest: 57 },
    ],
  },
  {
    sky: '#71d7f2', counter: 'Undertow',
    id: 'abyss', name: 'Abyss Kraken', arena: 'Sunken harbor',
    hp: 450, speed: 2.15, scale: 1.72, stone: '#649fae', accent: '#75fff0',
    moves: [
      { name: 'Tentacle crush', kind: 'burst', wind: 49, radius: 2.95, damage: 26, rest: 38 },
      { name: 'Tidal wave', kind: 'wave', wind: 52, radius: 0.95, damage: 24, rest: 51 },
    ],
  },
];

// Draw only when the study cursor advances. A combat retry keeps its draw.
export function bossDeck(random = Math.random) {
  let bag = [], last;
  return function draw() {
    if (!bag.length) {
      bag = bosses.slice();
      for (let i = bag.length - 1; i > 0; --i) {
        const j = Math.floor(random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      if (bag[0] === last) {
        const j = 1 + Math.floor(random() * (bag.length - 1));
        [bag[0], bag[j]] = [bag[j], bag[0]];
      }
    }
    last = bag.shift();
    return last;
  };
}
