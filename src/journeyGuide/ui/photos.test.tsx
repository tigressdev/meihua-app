import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ContentProvider } from '../../content/ContentProvider';
import { LocaleProvider } from '../../i18n/locale';
import { realContent, realStore } from '../../test/content';
import { guide } from '../data';
import { photoOf } from '../photos';
import { PlaceFigure } from './PlaceFigure';
import { PortalThumb } from './PortalThumb';

const place = (id: string) => guide.place(id)!;
const c = await realContent();

describe('the photograph of a place', () => {
  it('is found by the id of the place, and says when it only shows the surroundings', () => {
    expect(photoOf(place('W0002-poi-03'), c)).toMatchObject({ id: 'journey-w0002-poi-03', use: 'subject' });
    expect(photoOf(place('W0011-poi-04'), c)).toMatchObject({ id: 'journey-w0011-poi-02', use: 'context', note: expect.stringContaining('não o drone') });
    for (const id of ['W0008-poi-05', 'W0011-poi-06', 'W0011-poi-07']) expect(photoOf(place(id), c)).toBeNull();
  });
  it('is not offered when its file is not in the app', () => {
    expect(photoOf(place('W0002-poi-03'), { media: c.media, localMedia: new Map() })).toBeNull();
  });
  it('gives its place back to the icon when it cannot be read, and tries again with another file', () => {
    const { container, rerender } = render(<PortalThumb src="/culture/thumb/a.webp" fallback={<i>icon</i>} />);
    expect(screen.queryByText('icon')).toBeNull();
    fireEvent.error(container.querySelector('.mh-portal-photo')!);
    expect(screen.getByText('icon')).toBeTruthy();
    expect(container.querySelector('.mh-portal')).toBeNull();
    rerender(<PortalThumb src="/culture/thumb/b.webp" fallback={<i>icon</i>} />);
    expect(container.querySelector('.mh-portal-photo')?.getAttribute('src')).toBe('/culture/thumb/b.webp');
  });
  it('names author, licence and source, and nobody when the picture is not there', async () => {
    const p = place('W0002-poi-03');
    const { container } = render(
      <ContentProvider store={realStore()}>
        <LocaleProvider>
          <PlaceFigure place={p} photo={photoOf(p, c)!} />
        </LocaleProvider>
      </ContentProvider>,
    );
    expect(await screen.findByText(/Fanghong/)).toBeTruthy();
    expect([...container.querySelectorAll('a')].map((a) => a.href)).toEqual(['https://creativecommons.org/licenses/by-sa/3.0/', 'https://commons.wikimedia.org/wiki/File:FuziMiao.jpg']);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('figure')).toBeNull();
  });
});
