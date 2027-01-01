#!/bin/sh

set -eu

REPOSITORY=terror/lab

fail() {
  echo "error: $1" >&2
  exit 1
}

quote() {
  case $1 in
    *[!A-Za-z0-9_./-]*) printf "'%s'" "$(printf %s "$1" | sed "s/'/'\\\\''/g")" ;;
    *) printf %s "$1" ;;
  esac
}

secret() {
  od -A n -t x1 -N 32 /dev/urandom | tr -d ' \n'
}

download() {
  curl --fail --silent --show-error --location --output "$1" \
    "${LAB_SOURCE:-https://raw.githubusercontent.com/$REPOSITORY/$version}/deploy/$1"
}

download_lab() {
  case $(uname -s) in
    Darwin) system=apple-darwin ;;
    *) system=unknown-linux-musl ;;
  esac

  case $(uname -m) in
    arm64 | aarch64) target=aarch64-$system ;;
    *) target=x86_64-$system ;;
  esac

  curl --fail --silent --show-error --location --output "$1/lab.new" \
    "${LAB_RELEASE:-https://github.com/$REPOSITORY/releases/$2}/lab-$target" ||
    fail 'Could not download Lab. Try again later.'

  chmod +x "$1/lab.new"
  mv "$1/lab.new" "$1/lab"
}

explain_path() {
  case :$PATH: in
    *:"$folder":*) return ;;
  esac

  case ${SHELL:-} in
    */fish) line='fish_add_path ~/.local/bin' ;;
    */zsh) line="echo 'export PATH=\"\$HOME/.local/bin:\$PATH\"' >> ~/.zshrc" ;;
    */bash)
      case $(uname -s) in
        Darwin) profile=.bash_profile ;;
        *) profile=.bashrc ;;
      esac
      line="echo 'export PATH=\"\$HOME/.local/bin:\$PATH\"' >> ~/$profile"
      ;;
    *) line= ;;
  esac

  if [ -n "$line" ]; then
    echo "To run it as \`lab\`, run this once and open a new terminal:"
    echo "  $line"
  else
    echo "To run it as \`lab\`, add $folder to your PATH."
  fi
}

link() {
  folder=$HOME/.local/bin
  name=lab

  if [ -e "$folder/lab" ] && [ ! -L "$folder/lab" ]; then
    name=$quoted/lab
    echo "There is another \`lab\` in $folder, so run this one as \`$name\`."
    return
  fi

  mkdir -p "$folder"
  ln -sf "$1/lab" "$folder/lab"

  echo "Put the \`lab\` command in $folder"
  explain_path
}

connect() {
  folder=$HOME/.local/bin

  mkdir -p "$folder"

  download_lab "$folder" latest/download

  echo "Put the \`lab\` command in $folder"
  explain_path

  if (: < /dev/tty) 2> /dev/null; then
    exec "$folder/lab" sign-in "$1" < /dev/tty
  fi

  echo "Run \`$(quote "$folder")/lab sign-in $1\` to sign in."
  exit
}

main() {
  [ $# -eq 0 ] || connect "$1"

  directory=${LAB_DIRECTORY:-$HOME/lab}
  port=${LAB_PORT:-3000}
  quoted=$(quote "$directory")

  command -v docker > /dev/null ||
    fail 'Lab needs Docker. Install it from https://docs.docker.com/get-docker'

  docker compose version > /dev/null 2>&1 ||
    fail 'Lab needs Docker Compose. Install it from https://docs.docker.com/compose/install'

  if ! problem=$(docker info 2>&1 > /dev/null); then
    case $problem in
      *'permission denied'*)
        fail "You don't have permission to use Docker. Run \`sudo usermod -aG docker \$USER\`, then sign out of this computer and in again."
        ;;
      *) fail 'Docker is not running. Start it and try again.' ;;
    esac
  fi

  if [ -e "$directory/.env" ]; then
    works=false
    ! "$directory/lab" start --help > /dev/null 2>&1 || works=true

    new=true
    ! docker volume inspect lab-server_postgres > /dev/null 2>&1 || new=false

    moved=$new
    [ ! -e "$directory/.moved" ] || moved=true

    if $works && ! $moved; then
      link "$(cd "$directory" && pwd -P)"
      fail "Lab is already in $directory. Run \`$quoted/lab start\` to start it, or \`$quoted/lab update\` to update it."
    fi

    cd "$directory"
    version=$(sed -n 's/^LAB_VERSION=//p' .env)

    [ -e compose.yaml ] || download compose.yaml

    $works || download_lab . "download/$version"

    link "$(pwd -P)"

    $moved || exec ./lab start

    ! $new || ./lab backups | grep '^[0-9]' | tail -n 1 > .moved

    backup=$(cat .moved)

    [ -z "$backup" ] || echo "Your chats are in the backup $backup"

    echo "Starting Lab $version with the settings in $directory"

    ./lab start || fail "Lab did not start. Fix what is above, then run this again to get your chats back."

    rm .moved

    [ -z "$backup" ] ||
      echo "To get your chats back, run \`$quoted/lab restore $backup\`."

    exit
  fi

  [ -z "$(ls -A "$directory/backups" 2> /dev/null)" ] ||
    fail "$directory/.env is missing. It holds Lab's settings and secrets, so put it back from a copy, such as the one you keep with your backups.
Without a copy, you can still get your chats and files back:
  1. Move $directory/backups somewhere else and run this again.
  2. Copy your backups into the new $directory/backups.
  3. Run \`$quoted/lab restore\` with the name of the newest one.
Then sign in, add your keys and connect your accounts again."

  other=$(
    docker ps --all --filter label=com.docker.compose.project=lab-server \
      --format '{{.Label "com.docker.compose.project.working_dir"}}' | head -n 1
  )

  [ -z "$other" ] ||
    fail "Lab is already installed in $other. To install it again, run \`docker compose --project-name lab-server down\` first."

  if docker volume inspect lab-server_postgres > /dev/null 2>&1; then
    fail "Docker still has the chats of an earlier Lab. To keep them, put its folder back in $directory and run \`./lab start\` there. To delete them for good, run \`docker volume rm lab-server_lab lab-server_postgres\`, then try again."
  fi

  case $port in
    '' | *[!0-9]*) fail 'LAB_PORT has to be a number, such as 3000.' ;;
  esac

  taken=0
  curl --silent --output /dev/null --max-time 2 --noproxy '*' "http://127.0.0.1:$port" || taken=$?

  [ "$taken" -eq 7 ] ||
    fail "Something else already uses port $port. Choose another, such as \`LAB_PORT=3100\` before \`sh\` in the command."

  email=${LAB_ADMIN_EMAIL:-}

  if [ -z "$email" ]; then
    (: < /dev/tty) 2> /dev/null ||
      fail 'Set LAB_ADMIN_EMAIL to your email and run this again.'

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

  mkdir -p "$directory/backups"
  cd "$directory"

  download compose.yaml
  download_lab . "download/$version"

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

  link "$(pwd -P)"

  echo "Run \`$name\` to see how to update it, back it up and more."
}

main "$@"
