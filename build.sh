set -e
# The whole build, as Vercel runs it: tests, content and recordings (Python, into .stage/), then the pages (Vite, into public/).
PY=$(command -v python3.12 || command -v python3)
$PY --version
$PY -m pip --version || { curl -sSL https://bootstrap.pypa.io/get-pip.py -o _gp.py && $PY _gp.py --user; }
$PY -m pip install -q --target _py piper-tts lameenc
[ -d node_modules ] || npm ci
$PY -m unittest discover -s tests -q
npx --no-install vitest run
PYTHONPATH=_py $PY build.py
node tools/content_schema.mts check .stage/content/bundle.json   # the same Zod schema the game uses
npx --no-install vite build --config vite.engine.config.mjs
npx --no-install vite build --config vite.cloud.config.mjs
npx --no-install vite build --config vite.screens.config.mjs   # the parked screens (React), loaded only when one is needed
npx --no-install vite build --config vite.ai.config.mjs   # Juniper's AI layer, loaded only with the voiceAi flag on
npx --no-install vite build --config vite.surprises.config.mjs   # the surprise layer, loaded only with the surprises flag on
npx --no-install vite build --config vite.welcome.config.mjs   # greetings by tier (welcomeTiers flag), fetched at the start of a trip
npx --no-install vite build --config vite.voiceplay.config.mjs   # how Juniper is played (even clips, live fill-in), fetched at the start of a trip
npx --no-install vite build --config vite.shop.config.mjs   # the star shop, fetched when the garage opens
npx --no-install vite build --config vite.convert.config.mjs   # the one-off hearts-to-stars move, fetched only when old counts exist
npx --no-install vite build --config vite.hear.config.mjs   # on-device listening's main-thread half, fetched only with onDeviceListening on
npx --no-install vite build --config vite.passenger.config.mjs
cp passenger.html .stage/
npx --no-install vite build --config vite.listen.config.mjs   # on-device speech (a worker), started only by the tester page or onDeviceListening
npx --no-install vite build --config vite.tesla.config.mjs   # the Tesla layer, loaded only with the teslaLink flag on
npx --no-install vite build --config vite.mapstyle.config.mjs   # the sharper map, loaded only with the map_style_v2 flag on
npx --no-install vite build
ls public public/audio | head -20
du -sh public
