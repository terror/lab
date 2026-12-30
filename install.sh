#!/bin/sh

set -eu

REPOSITORY=terror/lab

fail() {
  echo "error: $1" >&2
  exit 1
}

secret() {
  od -A n -t x1 -N 32 /dev/urandom | tr -d ' \n'
}

main() {
  directory=${LAB_DIRECTORY:-$HOME/lab}
  port=${LAB_PORT:-3000}

  [ ! -e "$directory/.env" ] ||
    fail "Lab is already in $directory. Run \`$directory/lab start\` to start it, or \`$directory/lab update\` to update it."

  command -v docker > /dev/null ||
    fail 'Lab needs Docker. Install it from https://docs.docker.com/get-docker'

  docker compose version > /dev/null 2>&1 ||
    fail 'Lab needs Docker Compose. Install it from https://docs.docker.com/compose/install'

  docker info > /dev/null 2>&1 || fail 'Docker is not running. Start it and try again.'

  email=${LAB_ADMIN_EMAIL:-}

  if [ -z "$email" ]; then
    printf 'Your email, which you will sign in with: '
    read -r email < /dev/tty
  fi

  case $email in
    *[[:space:]]* | '') fail 'Enter an email address.' ;;
    ?*@?*.?*) ;;
    *) fail 'Enter an email address.' ;;
  esac

  version=${LAB_VERSION:-$(
    curl --fail --silent --show-error --location \
      "https://api.github.com/repos/$REPOSITORY/releases/latest" |
      sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p'
  )}

  [ -n "$version" ] || fail 'Could not find the latest version of Lab.'

  source=${LAB_SOURCE:-https://raw.githubusercontent.com/$REPOSITORY/$version}

  mkdir -p "$directory/backups"
  cd "$directory"

  for name in compose.yaml lab; do
    curl --fail --silent --show-error --location --output "$name" \
      "$source/deploy/$name"
  done

  chmod +x lab

  (
    umask 077

    cat > .env << EOF
BETTER_AUTH_SECRET=$(secret)
LAB_ADMIN_EMAIL=$email
LAB_ORIGIN=http://localhost:$port
LAB_PORT=$port
LAB_VERSION=$version
POSTGRES_PASSWORD=$(secret)
EOF

    if [ -n "${LAB_IMAGE:-}" ]; then
      echo "LAB_IMAGE=$LAB_IMAGE" >> .env
    fi
  )

  echo "Starting Lab $version in $directory"

  ./lab start

  echo "Run \`$directory/lab\` to see how to update it, back it up and more."
}

main
