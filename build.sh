set -e
PY=$(command -v python3.12 || command -v python3)
$PY --version
$PY -m pip --version || { curl -sSL https://bootstrap.pypa.io/get-pip.py -o _gp.py && $PY _gp.py --user; }
$PY -m pip install -q --target _py piper-tts lameenc
$PY -m unittest discover -s tests -q
PYTHONPATH=_py $PY build.py
ls public public/audio | head -20
du -sh public
