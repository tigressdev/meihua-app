/**
 * What the address asks for at this moment. The router tells the page a little later, and by then one more letter or
 * one more tap may have changed it: whoever rewrites the address starts from here, so that neither is lost. Under a
 * router that does not own the address, as in the tests, what the page knows is all there is.
 */
export const askedNow = (known: { pathname: string; search: string }): URLSearchParams =>
  new URLSearchParams(window.location.pathname === known.pathname ? window.location.search : known.search);
