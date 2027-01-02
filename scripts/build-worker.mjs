import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';

// Keep Worker-only assets out of the Node server's public directory.
const assets = '.wrangler/nexotv/assets';
const profiles = 'packages/backend/worker/generated';
rmSync(assets, { recursive: true, force: true });
rmSync(profiles, { recursive: true, force: true });
cpSync('packages/frontend/dist', assets, { recursive: true });
cpSync('packages/frontend/dist-customize', assets + '/customize', { recursive: true });

// Bundle profiles privately under /bundle/generated. Only logos are public.
const source = 'data/curation';
if (existsSync(source)) {
    for (const name of readdirSync(source)) {
        if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(name)) continue;
        const dir = source + '/' + name;
        if (!existsSync(dir + '/profile.json')) continue;
        mkdirSync(profiles + '/' + name, { recursive: true });
        cpSync(dir + '/profile.json', profiles + '/' + name + '/profile.json');
        if (!existsSync(dir + '/logos')) continue;
        for (const file of readdirSync(dir + '/logos')) {
            if (!/^[a-z0-9][a-z0-9._-]{0,63}\.(png|webp)$/.test(file) || file.includes('..')) continue;
            cpSync(dir + '/logos/' + file, assets + '/curation/' + name + '/logos/' + file);
        }
    }
}
