import type { Model } from './models';

const VERSION = /(?<!\d)\d{1,2}(?:\.\d+)?(?!\d)/;

function describe({ id, name }: Pick<Model, 'id' | 'name'>) {
  const plain = name.replace(/\s*\(.*\)$/, '');
  const version = VERSION.exec(plain);

  const owner = id.includes('/') ? id.slice(0, id.indexOf('/')) : '';

  return {
    family: `${owner}/${plain.replaceAll(/\d+(?:\.\d+)*/g, '').toLowerCase()}`,
    line: `${owner}/${plain.slice(0, version?.index).toLowerCase()}`,
    version: version ? Number(version[0]) : undefined,
  };
}

export function newestModels<T extends Pick<Model, 'id' | 'name'>>(
  models: T[]
) {
  const described = models.map((model) => ({ model, ...describe(model) }));

  const latest = new Map<string, number>();
  const seen = new Set<string>();

  for (const { family, line, version = 0 } of described) {
    for (const key of [`family:${family}`, `line:${line}`]) {
      latest.set(key, Math.max(latest.get(key) ?? 0, version));
    }
  }

  return described.flatMap(({ family, line, model, version }) => {
    if (version === undefined) {
      return [model];
    }

    const newest = latest.get(`family:${family}`) === version;
    const current =
      Math.floor(version) >= Math.floor(latest.get(`line:${line}`) ?? 0) - 1;

    if (!newest || !current || seen.has(family)) {
      return [];
    }

    seen.add(family);

    return [model];
  });
}
