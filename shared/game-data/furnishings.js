// These IDs belong to the furnishings in the apartment, including repeated fixtures.
export const furnishingIds = [
  'sitting-room-lamp', 'desk-lamp', 'bookshelf', 'desk-book', 'atlas-pages',
  'dresser-drawer', 'cutlery-drawer', 'postcard-drawer', 'linen-drawer', 'button-drawer', 'chart-drawer',
  'desk-sketch', 'table-napkin', 'recipe-books', 'mantel-clock', 'stacked-plates', 'fruit-bowl', 'rug',
  'kitchen-tap', 'cupboard', 'tea-cupboard', 'sink-cupboard', 'baking-cupboard', 'china-shelf', 'brass-pot', 'ceiling-lamps',
  ...Array.from({length:4}, (_,i) => 'curtains-'+(i+1)),
  ...Array.from({length:3}, (_,i) => 'plant-'+(i+1)),
  ...Array.from({length:6}, (_,i) => 'picture-'+(i+1)),
  ...Array.from({length:5}, (_,i) => 'sconce-'+(i+1))
];

// Kitchen stock and remote controls can appear only after another interaction.
export const householdActivityIds = [
  'orange-1', 'orange-2', 'orange-3', 'orange-4',
  'fridge-door', 'fridge-apple', 'fridge-pear', 'fridge-cheese', 'serve-fish', 'season-fish',
  'tv-next', 'tv-previous', 'tv-guide',
  'study-globe', 'wind-toy-train', 'joel-schoolbag', 'toto-schoolbag'
];
export const consumedFoodIds = ['orange', 'apple', 'pear', 'cheese', 'fish fry'].map(name=>'eat:'+name);
