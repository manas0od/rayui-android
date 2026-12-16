# Put Ray UI on GitHub and build the APK, from Termux

You do everything in the Termux app on your phone.

## 1. One-time setup

Run these one at a time:

```
pkg update -y && pkg upgrade -y
pkg install -y git gh unzip
termux-setup-storage
```

When Android asks for storage permission, tap **Allow**.

## 2. Unzip the project

Download `rayui_android_project.zip` to your phone's Downloads folder, then run:

```
cd ~/storage/downloads
unzip -o rayui_android_project.zip -d ~
cd ~/rayui_android
```

## 3. Push to your GitHub account

```
bash push-to-github.sh
```

The script will:
1. Ask for your name and email, the first time only (for git commits).
2. Log you in to GitHub. It prints a link and a code. Open the link in your phone's browser, enter the code, and approve.
3. Create a **public** repo named `rayui-android` in your account and push everything.

To use a different repo name, run `bash push-to-github.sh my-repo-name`.

Pushing to `main` starts the **Build APK** workflow automatically. Watch it at `https://github.com/YOUR-NAME/rayui-android/actions`.

## 4. Get the APK

When the build finishes (about 5 to 10 minutes the first time):

```
bash get-apk.sh
```

This saves `app-debug.apk` to `~/storage/downloads/rayui/`. Open it in your file manager and install it. If Android blocks it, allow **Install unknown apps** for your file manager.

You can also download it without Termux: open the repo's **Actions** tab, click the latest run, and download **rayui-debug-apk** under Artifacts.

## Updating later

After you change the files (for example, replacing the contents of `web/`):

```
cd ~/rayui_android
bash push-to-github.sh
bash get-apk.sh
```

## Useful commands

| What | Command |
|---|---|
| See recent builds | `gh run list -L 5` |
| Watch the latest build | `gh run watch --exit-status` |
| Open the repo in the browser | `gh repo view --web` |
| Log out of GitHub | `gh auth logout` |

## If something goes wrong

- **`gh auth login` does not open a browser.** Copy the link it prints into your phone's browser.
- **Push is rejected.** Run `git pull --rebase origin main`, then `bash push-to-github.sh` again.
- **The build fails.** Run `gh run view --log-failed` and send me the last part of the output.
- **Actions do not start.** On GitHub, open the repo's **Settings > Actions > General** and allow actions.
