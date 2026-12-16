// Local development file storage (mirrors a blob container on disk).
import fs from 'node:fs';
import path from 'node:path';

export function createLocalStorage({ dir }) {
  fs.mkdirSync(dir, { recursive: true });
  const resolve = (key) => {
    const full = path.resolve(dir, key);
    if (!full.startsWith(path.resolve(dir) + path.sep)) throw new Error('Invalid storage key');
    return full;
  };
  return {
    provider: 'local',
    label: `Local folder (${dir})`,
    async put(key, buffer, contentType) {
      const full = resolve(key);
      await fs.promises.mkdir(path.dirname(full), { recursive: true });
      await fs.promises.writeFile(full, buffer);
      await fs.promises.writeFile(`${full}.meta`, JSON.stringify({ contentType }));
    },
    async get(key) {
      const full = resolve(key);
      const stat = await fs.promises.stat(full).catch(() => null);
      if (!stat) return null;
      let contentType = 'application/octet-stream';
      try {
        contentType = JSON.parse(await fs.promises.readFile(`${full}.meta`, 'utf8')).contentType || contentType;
      } catch { /* no meta */ }
      return { stream: fs.createReadStream(full), contentType, size: stat.size };
    },
    async remove(key) {
      const full = resolve(key);
      await fs.promises.rm(full, { force: true });
      await fs.promises.rm(`${full}.meta`, { force: true });
    },
    async ping() {
      await fs.promises.access(dir);
    },
  };
}
