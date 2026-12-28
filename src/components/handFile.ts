/** What became of a file that was offered to the reader. */
export type Handed = 'shared' | 'saved' | 'cancelled';

/**
 * Gives a file to the reader. On a phone the share sheet can put it in Files or pass it to another app, which a plain
 * download may not; elsewhere, or when the sheet refuses this kind of file, it is downloaded.
 */
export async function handFile(name: string, text: string, type: string): Promise<Handed> {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
