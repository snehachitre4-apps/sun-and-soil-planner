// The app runs in the browser only: the free static host sends one page (index.html) for every address,
// and the browser draws the rest. Gardens live in the browser or behind /api, so nothing needs a server render.
export const ssr = false;
