# Setup: Vercel + Firebase

The app is a static site hosted on Vercel. All shop data is stored in Firebase Firestore; nothing is stored in the browser except the Firebase sign-in. An internet connection is required.

## 1. Before switching from the old version
On the PC that has the most complete data, open the old version and:
1. Go to **Settings** and press **Download Backup File**. Keep this file.
2. If it is signed in to Firebase, press **Sync Now & Test** and wait for success.

Then stop using the old version. Records added there later will not appear in the new one.

## 2. Firebase Console (project `pos-system-47e0c`)
1. **Authentication -> Sign-in method**: Email/Password must be enabled.
2. **Firestore Database -> Rules**: paste the whole contents of `firestore.rules` and press **Publish**. The app cannot load until this is done.

## 3. Deploy to Vercel
In this folder:
```
npx vercel login
npx vercel --prod
```
Accept the defaults. There is no build step.

## 4. First sign-in
1. Open the Vercel address and sign in with the **same shop email and password** as before. Data from the old cloud snapshot is copied in automatically, once. The old snapshot is not changed.
2. Sign in with your staff username and password. A new shop starts with `admin` / `admin123`: change that password immediately.
3. Compare the record counts with the old version. If anything is missing, use **Settings -> Restore from JSON Backup** with the file from step 1. Restoring replaces everything currently in Firebase.

Use **First-time setup** on the sign-in screen only if the shop has never had a Firebase account.
