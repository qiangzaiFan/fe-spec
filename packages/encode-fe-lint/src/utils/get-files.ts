import fg from 'fast-glob';
import path from 'path';
import type { ScanOptions } from '../types';

/** Resolve files relative to the project, including when the API is called from another cwd. */
export default async (options: ScanOptions, extensions: string[], ignore: string[]): Promise<string[]> => {
  if (options.files) {
    return options.files
      .filter((name) => extensions.includes(path.extname(name)))
      .map((name) => path.resolve(options.cwd, name));
  }

  return fg(extensions.map((ext) => `**/*${ext}`), {
    cwd: path.resolve(options.cwd, options.include || '.'),
    ignore,
    absolute: true,
    onlyFiles: true,
  });
};
