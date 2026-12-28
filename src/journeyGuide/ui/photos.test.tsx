import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ContentProvider } from '../../content/ContentProvider';
import { LocaleProvider } from '../../i18n/locale';
import { realContent, realStore } from '../../test/content';
import { guide } from '../data';
import { gatesOf, photoOf, sceneOf } from '../photos';
import { PlaceArt, PlaceFigure, SceneFigure } from './PlaceFigure';
import { PortalThumb } from './PortalThumb';

const place = (id: string) => guide.place(id)!;
const c = await realContent();

describe('the photograph of a place', () => {
  it('is found by the id of the place, and says when it only shows the surroundings', () => {
    expect(photoOf(place('W0002-poi-03'), c)).toMatchObject({ id: 'journey-w0002-poi-03', use: 'subject' });
    expect(photoOf(place('W0011-poi-04'), c)).toMatchObject({ id: 'journey-w0011-poi-02', use: 'context', note: expect.stringContaining('não o drone') });
    expect(photoOf(place('W0008-poi-05'), c)).toMatchObject({ use: 'subject' });
    for (const id of ['W0011-poi-06', 'W0011-poi-07']) expect(photoOf(place(id), c)).toBeNull();
  });
  it('is not offered when its file is not in the app', () => {
    expect(photoOf(place('W0002-poi-03'), { media: c.media, localMedia: new Map() })).toBeNull();
  });
  it('gives its place back to the icon when it cannot be read, and tries again with another file', () => {
    const of = (...names: string[]) => <PortalThumb pictures={names.map((x) => ({ src: `/culture/thumb/${x}.webp` }))} fallback={<i>icon</i>} />;
    const { container, rerender } = render(of('a'));
    const shown = () => container.querySelector('.mh-portal-photo')?.getAttribute('src');
    expect(screen.queryByText('icon')).toBeNull();
    fireEvent.error(container.querySelector('.mh-portal-photo')!);
    expect(screen.getByText('icon')).toBeTruthy();
    expect(container.querySelector('.mh-portal')).toBeNull();
    rerender(of('b', 'c'));
    expect(shown()).toBe('/culture/thumb/b.webp');
    // The second picture stands in for the first, and only then comes the icon.
    fireEvent.error(container.querySelector('.mh-portal-photo')!);
    expect(shown()).toBe('/culture/thumb/c.webp');
    fireEvent.error(container.querySelector('.mh-portal-photo')!);
    expect(screen.getByText('icon')).toBeTruthy();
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
  it('leaves the gate to the landscape chosen for it, and only there', () => {
    const gateOf = (id: string) => gatesOf(place(id), c).map((x) => x.file.id);
    expect(gateOf('W0003-poi-15')[0]).toBe('huangpu-glow');
    expect(gateOf('W0003-poi-01')[0]).toBe('huangpu-ship');
    // Gongnong Bridge has a photograph of its own: the misty hills only join it inside.
    expect(gateOf('W0008-poi-01')).toEqual(['journey-w0008-poi-01']);
    expect(sceneOf(place('W0008-poi-01'), c)?.id).toBe('yulong-mist');
    expect(gateOf('W0011-poi-06')).toEqual([]);
    // The photograph of the place stays behind the landscape, for a device that does not have it yet.
    expect(gateOf('W0002-poi-05')).toEqual(['atlas-205', 'journey-w0002-poi-05']);
  });
  it('has 23 landscapes of the atlas, each with its own file, credit, four languages and the older photograph folded behind it', () => {
    const atlas = guide.guide.cities.flatMap((x) => x.places).map((p) => ({ p, scene: sceneOf(p, c) })).filter((x) => x.scene?.id.startsWith('atlas-'));
    expect(atlas).toHaveLength(23);
    expect(new Set(atlas.map((x) => x.scene!.id)).size).toBe(23);
    for (const { p, scene } of atlas) {
      expect(scene!.id, p.id).toBe(`atlas-${Number(p.id.slice(1, 5))}${p.id.slice(-2)}`);
      expect(scene).toMatchObject({ gate: true, fold: true, record: { url: expect.stringMatching(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/), licenseUrl: expect.stringMatching(/^https?:\/\/creativecommons\.org\//) } });
      for (const l of ['pt-BR', 'en', 'ru', 'zh-CN'] as const) expect(scene!.record.caption[l] && scene!.note[l], `${p.id} ${l}`).toBeTruthy();
      expect(photoOf(p, c), p.id).not.toBeNull();
    }
  });
  it('opens on the whole screen, grows by steps and keeps its credit', async () => {
    render(
      <ContentProvider store={realStore()}>
        <LocaleProvider>
          <SceneFigure scene={sceneOf(place('W0003-poi-15'), c)!} />
        </LocaleProvider>
      </ContentProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Ampliar/ }));
    const viewer = document.querySelector<HTMLElement>('dialog.mh-viewer')!;
    expect(viewer.textContent).toContain('O barco da foto não é a balsa.');
    expect(viewer.textContent).toContain('Thiago Hirai');
    fireEvent.click(viewer.querySelector('[aria-label="Aumentar"]')!);
    expect(viewer.textContent).toContain('150%');
    fireEvent.keyDown(viewer, { key: '0' });
    expect(viewer.textContent).toContain('100%');
    fireEvent(viewer, new Event('close'));
    expect(document.querySelector('dialog.mh-viewer')).toBeNull();
  });
  it('says that a drawing is a drawing', async () => {
    render(
      <ContentProvider store={realStore()}>
        <LocaleProvider>
          <PlaceArt src="/x.webp" />
        </LocaleProvider>
      </ContentProvider>,
    );
    expect(await screen.findByText('Ilustração Meihua')).toBeTruthy();
  });
});
