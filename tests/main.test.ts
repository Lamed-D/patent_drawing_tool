// @vitest-environment node
import { mkdtemp, readdir, readFile, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { isDocPath, writeFileAtomic } from '../src/main/fsSafe';
import { parseRenderArgs } from '../src/main/renderArgs';

describe('parseRenderArgs', () => {
  it('is null outside render mode', () => {
    expect(parseRenderArgs(['electron', '.', 'a.pbd'])).toBeNull();
  });
  it('reads input, output and scale anywhere in argv', () => {
    expect(parseRenderArgs(['exe', '--render', 'a.pbd', 'b.png'])).toEqual({
      input: resolve('a.pbd'),
      output: resolve('b.png'),
      scale: 3
    });
    expect(parseRenderArgs(['exe', '.', '--render', '--scale', '2', 'a.pbd', 'b.svg'])).toMatchObject({
      scale: 2,
      output: resolve('b.svg')
    });
  });
  it('reports usage errors', () => {
    expect(parseRenderArgs(['exe', '--render', 'a.pbd'])).toHaveProperty('error');
    expect(parseRenderArgs(['exe', '--render', 'a.pbd', 'b.png', '--scale', '99'])).toHaveProperty('error');
    expect(parseRenderArgs(['exe', '--render', 'a.pbd', 'b.png', '--rotate', '45'])).toHaveProperty('error');
  });
  it('reads --rotate for a page turned on export', () => {
    expect(parseRenderArgs(['exe', '--render', '--rotate', '90', 'a.pbd', 'b.png'])).toMatchObject({
      input: resolve('a.pbd'),
      rotate: 90
    });
    expect(parseRenderArgs(['exe', '--render', 'a.pbd', 'b.png', '--rotate', '0'])).toMatchObject({ rotate: 0 });
  });
});

describe('fsSafe', () => {
  it('writes atomically and leaves no temp file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pdt-test-'));
    const target = join(dir, '도면.pbd');
    await writeFile(target, 'old');
    await writeFileAtomic(target, 'new');
    expect(await readFile(target, 'utf8')).toBe('new');
    expect(await readdir(dir)).toEqual(['도면.pbd']);
  });
  it('fails cleanly when the folder does not exist', async () => {
    await expect(writeFileAtomic(join(tmpdir(), 'no-such-dir-pdt', 'x.pbd'), 'a')).rejects.toThrow();
  });
  it('isDocPath', () => {
    expect(isDocPath('C:\\a\\b.PBD')).toBe(true);
    expect(isDocPath('/a/b.json')).toBe(true);
    expect(isDocPath('/a/b.png')).toBe(false);
    expect(isDocPath('/a/pbd')).toBe(false);
  });
});
