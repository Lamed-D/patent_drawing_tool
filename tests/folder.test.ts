import {
  baseName,
  countFiles,
  filterTree,
  flattenFiles,
  isInside,
  sortTree,
  type FileNode
} from '../src/shared/folder';

const file = (path: string, mtime = 0): FileNode => ({ name: baseName(path), path, isDirectory: false, mtime });
const dir = (path: string, children: FileNode[]): FileNode => ({
  name: baseName(path),
  path,
  isDirectory: true,
  mtime: 0,
  children
});

const root = 'C:\\case';
const tree: FileNode[] = [
  file('C:\\case\\도면10.pbd', 3),
  file('C:\\case\\도면2.pbd', 1),
  dir('C:\\case\\sub', [
    file('C:\\case\\sub\\도면1.pbd', 5),
    dir('C:\\case\\sub\\deep', [file('C:\\case\\sub\\deep\\흐름도.pbd', 2)])
  ])
];
const opts = { reverse: false, foldersFirst: true };

describe('folder helpers', () => {
  it('flattens with relative folder paths, natural order', () => {
    const items = flattenFiles(tree, root, 'natural', { ...opts, foldersFirst: false });
    expect(items.map((i) => i.stem)).toEqual(['도면1', '도면2', '도면10', '흐름도']);
    expect(items.find((i) => i.stem === '흐름도')!.folderPath).toBe('sub/deep');
    expect(items[0].ext).toBe('.pbd');
  });

  it('groups by folder and can reverse / sort by date', () => {
    expect(flattenFiles(tree, root, 'natural', opts).map((i) => i.folderPath)).toEqual(['', '', 'sub', 'sub/deep']);
    expect(flattenFiles(tree, root, 'modified', opts).map((i) => i.stem)).toEqual([
      '도면1',
      '도면10',
      '흐름도',
      '도면2'
    ]);
    expect(flattenFiles(tree, root, 'natural', { reverse: true, foldersFirst: false })[0].stem).toBe('흐름도');
  });

  it('sorts the tree with folders first', () => {
    const s = sortTree(tree, 'natural', opts);
    expect(s.map((n) => n.name)).toEqual(['sub', '도면2.pbd', '도면10.pbd']);
    expect(s[0].children!.map((n) => n.name)).toEqual(['deep', '도면1.pbd']);
  });

  it('filters by name and keeps the folders leading to hits', () => {
    const f = filterTree(tree, '흐름');
    expect(countFiles(f)).toBe(1);
    expect(f[0].name).toBe('sub');
    expect(countFiles(filterTree(tree, ''))).toBe(4);
    expect(countFiles(filterTree(tree, 'SUB'))).toBe(2);
  });

  it('isInside / baseName', () => {
    expect(isInside('C:\\Case\\sub\\a.pbd', 'c:\\case', true)).toBe(true);
    expect(isInside('C:\\case2\\a.pbd', 'C:\\case', true)).toBe(false);
    expect(isInside('/a/b', '/a/B', false)).toBe(false);
    expect(baseName('C:\\case\\sub\\')).toBe('sub');
    expect(baseName('/home/u/x.pbd')).toBe('x.pbd');
  });
});
