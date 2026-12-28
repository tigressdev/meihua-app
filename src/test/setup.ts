import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

// The code of a page is loaded and compiled when a test first opens it: on a busy machine that takes more than the usual second.
configure({ asyncUtilTimeout: 5000 });

// The tests read the interface in Portuguese; jsdom says it is an American browser.
Object.defineProperty(navigator, 'languages', { value: ['pt-BR'], configurable: true });

// jsdom lacks layout APIs used for scrolling and media queries.
Element.prototype.scrollIntoView = function () {};
window.scrollTo = () => {};
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  if (!this.open) return;
  this.open = false;
  this.dispatchEvent(new Event('close'));
};
