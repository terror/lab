command -v python3 >/dev/null || exit 3
export PIP_BREAK_SYSTEM_PACKAGES=1 PIP_RETRIES=1 PYTHONSAFEPATH=1
if ! python3 -c 'import pymupdf' 2>/dev/null; then
  python3 -m pip --version || python3 -m ensurepip --user
  python3 -m pip install --user --upgrade --only-binary=:all: pymupdf || exit 4
fi
