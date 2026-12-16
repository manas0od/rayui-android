#!/data/data/com.termux/files/usr/bin/bash
# Pushes this folder to your GitHub account. Run it from inside the project folder:
#   bash push-to-github.sh            (creates a repo called rayui-android)
#   bash push-to-github.sh my-name    (creates a repo called my-name)
# Every push to main starts the "Build APK" workflow on GitHub.
set -e

REPO="${1:-rayui-android}"
cd "$(dirname "$0")"

pkg install -y git gh unzip >/dev/null

if [ -z "$(git config --global user.name)" ]; then
  read -r -p "Your name (for git commits): " NAME
  git config --global user.name "$NAME"
fi
if [ -z "$(git config --global user.email)" ]; then
  read -r -p "Your GitHub email: " MAIL
  git config --global user.email "$MAIL"
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "Log in to GitHub. Open the link it prints, then type the code it shows."
  gh auth login --git-protocol https --web
fi

[ -d .git ] || git init -b main
git add -A
git diff --cached --quiet || git commit -m "Update Ray UI Android app"

if git remote get-url origin >/dev/null 2>&1; then
  git push -u origin main
else
  LOGIN="$(gh api user -q .login)"
  gh repo create "$LOGIN/$REPO" --public --source=. --remote=origin --push
fi

URL="$(gh repo view --json url -q .url)"
echo ""
echo "Pushed. The APK build has started:"
echo "  $URL/actions"
echo "When it finishes, download it with:  bash get-apk.sh"
