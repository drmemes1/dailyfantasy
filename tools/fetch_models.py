"""Downloads the on-device speech models (listen/models.json) into .cache/models once, and copies them into .stage/models,
so the game serves them from its own domain. Vercel keeps .cache between builds, so a build downloads each file only once."""
import json, os, shutil, sys, urllib.request

ROOT = os.path.join(os.path.dirname(__file__), '..')
CFG = json.load(open(os.path.join(ROOT, 'listen', 'models.json'), encoding='utf-8'))
CACHE, STAGE = os.path.join(ROOT, '.cache', 'models'), os.path.join(ROOT, '.stage', 'models')


def fetch(repo, path, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return False
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    urllib.request.urlretrieve(f'https://huggingface.co/{repo}/resolve/main/{path}', dest + '.part')
    os.replace(dest + '.part', dest)
    return True


def main():
    sizes = {}
    for m in CFG['models']:
        total = 0
        for f in CFG['files']:
            src = os.path.join(CACHE, m['id'], f)
            try:
                if fetch(m['repo'], f, src):
                    print('  downloaded', m['id'], f)
            except Exception as e:
                if f.endswith('.onnx') or f == 'config.json':
                    print(f'  ! {m["id"]}: could not download {f}: {e}')
                    sys.exit(1)
                continue   # optional files (some models have no generation_config.json)
            dst = os.path.join(STAGE, m['id'], f)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copyfile(src, dst)
            total += os.path.getsize(src)
        sizes[m['id']] = total
    json.dump({'sizes': sizes}, open(os.path.join(STAGE, 'sizes.json'), 'w'))
    print('speech models:', ', '.join(f'{k} {v / 1e6:.0f} MB' for k, v in sizes.items()))


if __name__ == '__main__':
    main()
