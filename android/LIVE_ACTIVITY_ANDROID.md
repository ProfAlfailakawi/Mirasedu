# Android live deadline notice

The current native notice follows the nearest exam or project only after the web page has loaded it. It does not start from server push while the app is closed. A waiting exam countdown now expires at opening; an active exam or project expires at its end. Reopening after a boundary depends on the next page sync. Doze and offline operation have not been validated on a device.

The public lock-screen text is fixed: “مِراس · لديك تحديث” or “Miras · You have an update”. The detailed notification is private. No title, course, name, grade or question belongs on the lock screen.

Rollback requires a reviewed replacement Android build; keep the generic lock-screen version in that build.
