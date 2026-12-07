#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
REPO="https://github.com/spytech26gamer-maker/geniusbug-animated-dhh-lyrics-studio.git"
VERSION="$(node -p "require('./package.json').version")"
TAG="v${VERSION}"

printf '\nGenius Bug Studio — one-time GitHub publisher\n'
printf 'This will publish the source files in this folder to the public repository:\n%s\n' "$REPO"
printf 'It will create tag %s and trigger the macOS release build.\n\n' "$TAG"
read -r -p 'Continue? Type YES: ' CONFIRM
if [[ "$CONFIRM" != "YES" ]]; then echo 'Cancelled.'; exit 0; fi

if ! command -v git >/dev/null 2>&1; then
  echo 'Git is required. Install Xcode Command Line Tools with: xcode-select --install'
  exit 1
fi
if ! command -v gh >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo 'Installing GitHub CLI with Homebrew…'
    brew install gh
  else
    echo 'Install GitHub CLI from https://cli.github.com/ and run this script again.'
    exit 1
  fi
fi
if ! gh auth status >/dev/null 2>&1; then
  echo 'A browser window will open for GitHub authorization.'
  gh auth login --hostname github.com --git-protocol https --web
fi
gh auth setup-git

if [[ ! -d .git ]]; then git init; fi
git branch -M main
git config user.name "Genius Bug"
git config user.email "299216171+spytech26gamer-maker@users.noreply.github.com"
if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$REPO"
else
  git remote add origin "$REPO"
fi

git add -A
if ! git diff --cached --quiet; then
  git commit -m "Publish Genius Bug Lyrics Studio ${VERSION}"
fi

echo 'Pushing source to GitHub…'
git push -u origin main
if git ls-remote --tags origin "refs/tags/${TAG}" | grep -q .; then
  echo "Tag ${TAG} already exists on GitHub. Source push completed; check the Actions tab for the existing release build."
else
  git tag -a "$TAG" -m "Genius Bug Lyrics Studio ${VERSION}"
  git push origin "$TAG"
fi
printf '\nDone. Open the repository Actions tab to watch the macOS build:\nhttps://github.com/spytech26gamer-maker/geniusbug-animated-dhh-lyrics-studio/actions\n'
printf 'When the release finishes, download its DMG and install the app once into ~/Applications. Future app.asar updates can be installed from Settings.\n'
