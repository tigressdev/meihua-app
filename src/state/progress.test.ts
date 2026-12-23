import { describe, expect, it } from 'vitest';
import { effectiveOrder, move, parseProgress } from './progress';

describe('progress', () => {
  it('rejects bad or foreign data', () => {
    expect(parseProgress('{')).toMatchObject({ stamps: [], order: null });
    expect(parseProgress('{"v":2,"stamps":["W0001"]}').stamps).toEqual([]);
    expect(parseProgress('{"v":1,"stamps":["W0001","<script>",3]}').stamps).toEqual(['W0001']);
  });
  it('repairs a saved order against the itinerary', () => {
    expect(effectiveOrder(['W0003', 'W9999', 'W0001'], ['W0001', 'W0002', 'W0003'])).toEqual(['W0003', 'W0001', 'W0002']);
    expect(effectiveOrder(null, ['W0001', 'W0002'])).toEqual(['W0001', 'W0002']);
  });
  it('moves within bounds', () => {
    expect(move(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(move(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
  });
});
