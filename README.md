# Ray UI Android app

This folder wraps the Ray UI web app (in `web/`) in a small Android WebView app.
GitHub Actions builds the APK. You do not need Android Studio.

## Easiest: follow TERMUX_GUIDE.md

On your phone, the guide in `TERMUX_GUIDE.md` covers the full push and build from Termux.

## Build the APK on GitHub

1. Create a GitHub repository and push this whole folder to it (the `main` branch).
   The `.github/workflows/build-apk.yml` file must be at the top level of the repo.
2. Open the repo's **Actions** tab, choose **Build APK**, and click **Run workflow**.
   (It also runs on every push to `main`.)
3. When the run finishes, open it and download the **rayui-debug-apk** artifact.
   It contains `app-debug.apk`.
4. Copy the APK to your phone and install it. Allow "install unknown apps" for your file manager when asked.

## Updating the web app

Replace the contents of `web/` with a new build of Ray UI, commit, and push. The next workflow run
packages the new version.

## Notes

- The APK is a debug build, signed with the standard debug key. It installs for testing, but it is
  not for the Play Store. A store release needs a signing key and a release build.
- Minimum Android version: 8.0 (API 26). The WebView is the one on the phone; keep it updated.
- Projects are saved in the app's local storage (IndexedDB) on the phone. Uninstalling the app deletes them,
  so use Export to keep a copy.
- Export downloads a file. Plain WebViews do not handle downloads, so Export may do nothing in this app.
  Exporting needs a download handler added to `MainActivity.kt`.
- Links to other websites open in the phone's browser.
- This project was written without a build run, so the first CI run may show a small error to fix.
