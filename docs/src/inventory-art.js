const categoryArt = { Fridge: 'meal', Pantry: 'basket', Produce: 'cook', Household: 'basket' };

const productArt = [
  [/\b(fabric softener|suavitel|suavizante|detergent\w*|shampoo)\b/, 'softener.png'],
  [/\b(water|agua)\b/, 'water.png'],
  [/\b(mayonnaise|mayonesa)\b/, 'jar.png'],
  [/\b(olive oil|aceite)\b/, 'oil.png'],
  [/\b(cookie\w*|galleta\w*)\b/, 'cookie.png'],
  [/\b(milk|leche)\b/, 'milk.png'],
  [/\b(minino|cat food|dog food|croquetas)\b/, 'pet.png'],
  [/\b(curry)\b/, 'curry.png'],
  [/\b(taruyaki|rice crackers?)\b/, 'cracker.png'],
  [/\b(baby star|popcorn|palomitas)\b/, 'snack.png'],
  [/\b(tonkotsu|ramen|udon|noodles?)\b/, 'noodles.png'],
  [/\b(sauce|salsa)\b/, 'sauce.png'],
  [/\b(takuan|pickled daikon)\b/, 'takuan.jpg'],
  [/\b(bonito flakes|fish|pescado)\b/, 'fish.png'],
  [/\b(chahan|seasoning|salt|sal)\b/, 'seasoning.png'],
  [/\b(natto|beans|frijol\w*)\b/, 'beans.png'],
  [/\b(kimchi|kimuchi|chile\w*)\b/, 'kimchi.png'],
  [/\b(rice|arroz)\b/, 'rice.png'],
  [/\b(potato\w*|papas?)\b/, 'potato.png'],
  [/\b(cucumbers?|pepinos?)\b/, 'cucumber.png'],
  [/\b(carrots?|zanahorias?)\b/, 'carrot.png'],
  [/\b(lettuce|lechugas?)\b/, 'lettuce.png'],
  [/\b(avocados?|aguacates?)\b/, 'avocado.png'],
  [/\b(apples?|manzanas?)\b/, 'apple.png'],
  [/\b(bananas?|platanos?)\b/, 'banana.png'],
  [/\b(zucchini\w*|courgettes?|calabacitas?)\b/, 'zucchini.png']
];

export function inventoryImage(group, productName = '') {
  const label = productName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const image = productArt.find(([pattern]) => pattern.test(label))?.[1];
  return image ? `./assets/inventory/${image}` : `./assets/activity-${categoryArt[group] ?? 'basket'}.webp`;
}
