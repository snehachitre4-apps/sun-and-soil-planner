/**
 * Thin-line crop icons, one per crop family, drawn on a 24 x 24 grid with a 1.8 px stroke.
 * The carrot, bean and leafy-green paths come from Lucide (https://lucide.dev), ISC License:
 * Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT).
 * All other copyright (c) for Lucide are held by Lucide Contributors 2022.
 * Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee
 * is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE
 * INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE
 * FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
 * OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING
 * OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
 * The tomato, pepper, cucumber, flower and sprout icons are drawn for this app in the same style.
 */
export const ICONS = {
  "tomato": "M12 8c-4.4 0-8 2.9-8 6.5S7.6 21 12 21s8-2.9 8-6.5S16.4 8 12 8z M12 8V4 M8.5 9.5 12 8l3.5 1.5",
  "pepper": "M12 7c0-2 1-3.5 3-4 M9 7c-2.6 0-4 2.2-4 5 0 5 3 9 6 9s4-3 4-7c0-4-2-7-6-7z",
  "bean": "M10.165 6.598C9.954 7.478 9.64 8.36 9 9s-1.521.954-2.402 1.165A6 6 0 0 0 8 22c7.732 0 14-6.268 14-14a6 6 0 0 0-11.835-1.402 M5.341 10.62a4 4 0 1 0 5.279-5.28",
  "cucumber": "M5.5 18.5c-2-2-1-6.5 3-10.5s8.5-5 10.5-3 1 6.5-3 10.5-8.5 5-10.5 3z M10 12h.01 M13 9h.01 M14 13h.01",
  "leafy": "M2 22c1.25-.987 2.27-1.975 3.9-2.2a5.56 5.56 0 0 1 3.8 1.5 4 4 0 0 0 6.187-2.353 3.5 3.5 0 0 0 3.69-5.116A3.5 3.5 0 0 0 20.95 8 3.5 3.5 0 1 0 16 3.05a3.5 3.5 0 0 0-5.831 1.373 3.5 3.5 0 0 0-5.116 3.69 4 4 0 0 0-2.348 6.155C3.499 15.42 4.409 16.712 4.2 18.1 3.926 19.743 3.014 20.732 2 22 M2 22 17 7",
  "carrot": "M15 16a1 1 0 0 0-7-7q-4 4-5.987 12.385a.5.5 0 0 0 .602.602Q11 20 15 16l-3-3 M15 9q4 4 7 0-3-4-7 0 4-4 0-7-4 3 0 7 M8 15-2.58-2.58",
  "flower": "M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z M12 10a3 3 0 1 1 0-6 3 3 0 0 1 0 6z M12 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M10 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M14 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0z",
  "sprout": "M12 21v-9 M12 12c0-4 3-7 8-7 0 4-3 7-8 7z M12 14c0-3-2.5-6-7-6 0 3.5 2.5 6 7 6z M7 21h10"
} as const;

export type IconName = keyof typeof ICONS;

const CROP_ICON: Record<string, IconName> = {
  "beans-bush": "bean",
  "beans-pole": "bean",
  "beets": "carrot",
  "bok-choy": "leafy",
  "broccoli": "leafy",
  "brussels-sprouts": "leafy",
  "cabbage": "leafy",
  "carrots": "carrot",
  "cauliflower": "leafy",
  "chicories": "leafy",
  "chinese-cabbage": "leafy",
  "collards": "leafy",
  "cucumbers": "cucumber",
  "eggplant": "pepper",
  "fennel": "leafy",
  "garlic": "carrot",
  "kale": "leafy",
  "kohlrabi": "carrot",
  "leeks": "carrot",
  "lettuce": "leafy",
  "melons": "cucumber",
  "mustard": "leafy",
  "okra": "pepper",
  "onion-sets": "carrot",
  "onion-plants": "carrot",
  "parsnip": "carrot",
  "peas": "bean",
  "peppers": "pepper",
  "potatoes": "carrot",
  "pumpkin": "cucumber",
  "radish-spring": "carrot",
  "radish-fall": "carrot",
  "rutabaga": "carrot",
  "spinach": "leafy",
  "squash-summer": "cucumber",
  "squash-winter": "cucumber",
  "sweet-corn": "leafy",
  "sweet-potatoes": "carrot",
  "swiss-chard": "leafy",
  "tomatillo": "tomato",
  "tomato": "tomato",
  "turnips": "carrot",
  "watermelon": "cucumber"
};

/** The icon for a crop. A user's own crops get the sprout. */
/** Flowers grown beside vegetables get the flower icon; herbs and anything unknown get the sprout. */
const FLOWERS = new Set(['helper-marigold', 'helper-nasturtium', 'helper-sweet-alyssum', 'helper-calendula', 'helper-chamomile']);

export function iconFor(cropId: string): string {
  if (FLOWERS.has(cropId)) return ICONS.flower;
  return ICONS[CROP_ICON[cropId] ?? 'sprout'];
}
