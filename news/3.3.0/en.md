# WMap 3.3.0

WMap now also syncs your tours directly with your cloud. The page of a tour is more compact. From now on you can see the most important changes in a new version before you update. Afterwards WMap shows everything new, in detail on a page like this one. And many new tours at once now appear in your list right away.

## What’s new

### Sync tours with your cloud

WMap now syncs your tours directly with Nextcloud, IONOS HiDrive or another WebDAV service, also in the browser and without a sync app.

Under “Backup & sync” choose “Cloud”, enter the address, user name and password, and pick a folder or create one. Connect the same folder on each device and you have the same tours, bookmarks and settings everywhere. Deleted files stay there in a trash folder for 30 days. Requests go through the WMap server, which stores none of it. A cloud that can only be reached in your home network therefore doesn’t work. The folder on your device remains as an alternative, just as before.

![Sync tours with your cloud](cloud.webp)

### More compact tour page

Date, line colour and all figures now sit close together, with the charts right after them. All other tours on the map are just pale grey.

At the top you find the date, sport, source and tags, below them narrow tiles with all figures. Instead of the step rate, walking and running now show the total number of steps, rowing, paddling and swimming the strokes. WMap calculates them from the rate, so your watch may differ slightly. Skiing and snowboarding show the metres downhill. “Compare with 4 tours” is now below the laps. In a comparison, the map shows only the compared tours: yours in blue, the one you tap in orange, the rest in grey.

![More compact tour page](tourseite.webp)

### Many new tours, there right away

New tours from the folder and from Health Connect appear in the list right away, even 150 at once. They are read in the background, and much faster.

Tap a tour WMap hasn’t read yet and it fetches exactly that one and shows it. With many new files, WMap asks right away whether to add them all instead of reading everything first. With Health Connect the routes come first, heart rate and cadence follow.

![Many new tours, there right away](viele-touren.webp)

### See what’s new before you update

The notice about a new version names the most important changes in your language. After updating you see all of them, in detail with pictures if you like.

As before, a notice opens as soon as there is a new version. What’s new is that it shows the three most important headlines, even if you skipped several versions. After updating, the full list opens. From there, “In detail with pictures” takes you to the page for that version, and the arrow at the top left takes you back.

![See what’s new before you update](hinweis.webp)

### Clearer release notes

New features first, most important at the top, then the fixes.

The fixes are numbered, so they are easy to find again on the detailed page. On a computer, the detailed page has an overview on the left that takes you straight to each item.

## Fixes

- **Fix 1:** “Later” now works right away: the notice about a new version used to appear up to three times in a row.
- **Fix 2:** GPX files in which the tour has no name could not be read.
