# Shipping the iOS app to TestFlight

Builds run on Expo's cloud (EAS), so no Xcode setup is needed. The free Expo
plan includes a limited number of iOS builds per month in a lower-priority
queue, which is plenty for TestFlight testing.

App identity (change before the first build if you want something else; it
can't be changed after the app exists in App Store Connect):

- Name: **Ultimate Fantasy** (`apps/mobile/app.json` → `expo.name`)
- Bundle ID: **com.kneehawk.ultimatefantasy** (`expo.ios.bundleIdentifier`)
- Version: **0.1.0**; build numbers are managed by EAS and go up by one each build.

## One-time setup (about 15 minutes)

You need an Apple Developer Program membership and a free Expo account
(sign up at https://expo.dev/signup).

```sh
git clone https://github.com/kneehawk/ultimate-fantasy
cd ultimate-fantasy
pnpm install
cd apps/mobile
pnpm eas:login   # your Expo account
pnpm eas:init    # creates the Expo project and writes its id into app.json
```

Commit the `app.json` change that `eas:init` makes (it adds
`expo.extra.eas.projectId` and `expo.owner`; neither is a secret).

## Build and upload to TestFlight

```sh
cd apps/mobile
pnpm testflight
```

The first run asks you to:

1. Sign in to your Apple Developer account (Apple ID, password, 2FA code).
   EAS uses this once to create the bundle ID, distribution certificate and
   provisioning profile, and stores the signing credentials on Expo's servers.
2. Let it create the app in App Store Connect. If the name "Ultimate Fantasy"
   is taken, pick another display name when prompted.

The build takes about 15 to 25 minutes plus any queue time, then uploads to App
Store Connect. Apple then processes it for another 5 to 30 minutes.

## Invite testers

In App Store Connect → your app → TestFlight:

- **Internal testing**: add up to 100 people on your App Store Connect team.
  No Apple review needed.
- **External testing** (friends outside your team): create a group, add
  emails or turn on a public link. The first build for external testers needs a
  short Beta App Review (usually under a day).

Testers install the TestFlight app on their iPhone and accept the invite.

## Later builds

Run `pnpm testflight` again from `apps/mobile`. No more Apple prompts.

To build without uploading: `pnpm build:ios`, then `pnpm submit:ios`.

## Running this from CI later (optional)

Create an Expo access token and an App Store Connect API key, and store them
as GitHub Actions secrets (`EXPO_TOKEN`, etc.). Never commit them: this repo
is public.

## Android (later)

The app is already Android-ready: the package name is
**com.kneehawk.ultimatefantasy** (`expo.android.package`, matching iOS), and
EAS builds the Play Store bundle (.aab) and creates the upload key for you.

When you're ready:

1. Register a Google Play developer account (one-time fee) at
   https://play.google.com/console. New personal accounts must run a closed test
   with a group of testers for a while before they can publish to everyone;
   internal testing is available right away.
2. Create the app in Play Console with the same name.
3. Build: `pnpm build:android` in `apps/mobile`.
4. Upload that first build by hand in Play Console (Testing → Internal testing).
   Google requires the very first upload of a new app to be manual.
5. For later builds, create a Google Cloud service account with Play Console
   access, download its JSON key to `apps/mobile/google-service-account.json`
   (git-ignored, never commit it), then run `pnpm submit:android`. It uploads to
   the internal testing track as a draft.
