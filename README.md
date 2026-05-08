# ScholarTrack

ScholarTrack is a static Firebase web app for scholarship document submission, admin verification, and slot booking.

## Current App Flow

1. Student registers from `index.html`.
2. Student logs in and uploads six required documents from `student-dashboard.html`.
3. Admin logs in from `index.html` and reviews documents from `admin-dashboard.html`.
4. After approval, the student books a college visit slot from `slot-booking.html`.

## What Was Cleaned Up

- Removed old unused pages/scripts that referenced missing files.
- Fixed slot booking JavaScript so it matches the current HTML.
- Blocked public admin self-registration.
- Added basic role redirection for the student dashboard.
- Added safer text rendering for student/admin-provided values.
- Added `firestore.rules` as a starting security rules file.

## What You Must Do In Firebase

1. Open Firebase Console.
2. Go to Firestore Database > Rules.
3. Paste the contents of `firestore.rules`.
4. Create your admin user manually:
   - Create the user in Firebase Authentication.
   - Create a matching Firestore document at `users/{ADMIN_UID}`.
   - Set at least these fields:

```json
{
  "uid": "ADMIN_UID",
  "firstName": "Admin",
  "lastName": "User",
  "email": "admin@example.com",
  "role": "admin",
  "status": "active"
}
```

5. In Cloudinary, use a restricted unsigned upload preset for this project. Do not leave broad upload presets enabled for production.

## Local Testing

Because the app uses JavaScript modules, run it through a local web server:

```powershell
node dev-server.js
```

Then open:

```text
http://localhost:5500/index.html
```

## Next Improvements

1. Move Cloudinary uploads behind a backend or Firebase Cloud Function.
2. Replace public Firebase role checks with custom claims for stronger admin security.
3. Add Firestore transactions or server-side booking logic for perfect slot capacity control.
4. Add email verification before allowing document upload.
5. Deploy to Firebase Hosting.
