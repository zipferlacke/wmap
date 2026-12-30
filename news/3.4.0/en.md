# WMap 3.4.0

This version tidies up “My tours”, shows sharp aerial images in 14 more countries and lets you create and share your own maps. It also brings themes, a direct route to your cloud and extensions you can build yourself. The map also appears faster, and houses in Germany have their real roofs.

## What’s new

### Tidier list of tours

“My tours” now only has search, filter and “+” at the top. Recorded tours are sorted by year and month.

The filter holds sorting, type, tag, period and what is shown on the map. “+” holds recording, planning and importing. The three dots on each tour hide it on the map, rename, share or delete it.

![Tidier list of tours](touren.webp)

### Map appears faster, even on a poor connection

What is already on your device appears at once. On a poor connection the flat map comes first, everything else after it.

First you see a rough map with larger roads and place names, then all roads and shops, and finally the relief. 3D buildings and the tilted view return by themselves once the connection is good again. Tiles are downloaded twice less often, and saved ones stay valid after a map update.

![Map appears faster, even on a poor connection](netz.webp)

### Real roofs and heights in Germany

Zoomed in close, the map shows houses with the roof shape and height from the German survey offices.

They load once the connection is good and replace the plain blocks, also on aerial photos and when looking around. On mobile data only if you allowed 3D there, as city centres take several megabytes. The data comes from basemap.de.

### Look around with façades

When looking around, houses now have windows, doors and shop windows. They are drawn and do not match reality.

A note at the top of the view always says so. Garages and sheds stay without windows. Shop names are written above the shop window, and larger roads have a centre line.

On a computer you can also fly: space bar goes up, Shift goes down, and you can look straight down. This replaces “Fly” in the menu. Press W twice and hold it to go faster. You can no longer pass through house walls. Fences and hedges now appear too, where OpenStreetMap has them.

![Look around with façades](umsehen.webp)

### Aerial photos in 14 more countries

When you zoom in, “Satellite” now also shows sharp official aerial photos in 14 countries outside Germany.

These are Austria, Belgium, Czechia, France, Luxembourg, the Netherlands, Poland, Portugal, Spain, Switzerland and the USA, each without distant areas such as overseas territories or Alaska. South Africa is included too, along with Ontario, Québec, New Brunswick and Saskatchewan in Canada, New South Wales, Queensland and Tasmania in Australia, and Réunion and Mayotte. The far north of Ontario and Québec is not covered. Everywhere else, and when zoomed out, you see the satellite image as before.

### Satellite image by year

Under “Layers” you choose the year for “Satellite”, from 2016 to 2025. “Sharpest” shows aerial photos where available, as before.

The satellite image under “Sharpest” now has a different source and may look slightly different. A specific year shows only the satellite image at about 10 metres per pixel; 2017 is not available.

### Share your own maps

Create a map with your own points, for example for a village flea market, and share it as a link or QR code.

Each point has a title, description, colour, one of more than 3000 icons and, if you like, a button with a link. You find it under “Layers” and “Extensions”. The map is contained in the link itself or comes from your cloud, GitHub or your website and then always stays up to date. If the server is in your home, you can hide its address. What others share with you is under “Extensions” › “Own”. Shared recordings of a tour are now view only. Maps from Google My Maps, KML, CSV and GeoJSON can be opened.

![Share your own maps](teilen.webp)

### Everything you share on one page

“Shared by me” shows all maps, tours and recordings others can see through a link from you, and how often they are opened.

You find the page in the overview. It also says how long a link is still valid and how much space it takes at WMap. Use the three dots to stop sharing. It lists what you shared from this device. Older short links are not included.

![Everything you share on one page](geteilt.webp)

### Themes for the app

Under “Extensions” › “Themes” you can pick another look or build your own, separately for light and dark.

You can set colours, corners, spacing, font and the colour of the route. Pass on your own theme as a link or file, or offer it in the catalogue.

![Themes for the app](themes.webp)

### Cloud without a detour

With the new app, WMap syncs directly with your cloud, even if it can only be reached at home.

Your login and tours then no longer pass through the WMap server. The browser still needs it, but nothing is stored there. Your own maps are now part of your sync too, in the folder “Karten”.

### Ski slopes and railway lines

New under “Extensions”: ski slopes with cross-country trails, ski tours and sledging runs, plus railway lines with a colour per type.

Rail, narrow gauge, metro and tram are easy to tell apart, tunnels are dashed.

### Download a map section

The visible part of the map is now available as a ZIP: as an image, with elevation data or both, plus coordinates and licences.

You find it at the very bottom of “Layers”. Drag the corners of the frame to fit. Each corner shows its coordinates, and you can also enter them exactly. Whatever is on your map right now is selected, and further layers appear in the preview as soon as you add them. Every layer shows who made it and how you may use it; the same is in the ZIP and, if you like, at the bottom of the image. You set the image quality by zoom level: the larger the section, the coarser the finest level. Elevation data comes as a GeoTIFF in metres, and all four corners are included in degrees, UTM and MGRS, so programs such as QGIS place everything correctly.

![Download a map section](ausschnitt.webp)

### Extensions, home-made and safe

Plugins are now extensions: build your own, load them from GitHub and even replace tabs in My tours.

Each one runs in isolation. Before you activate it, WMap shows what it may do. Whatever can see your tours cannot use the internet. Older extensions with their own code need to be adapted. You don't have to publish them: put them in a folder on your device or in your cloud, and everyone who connects it has the same ones.

![Extensions, home-made and safe](erweiterungen.webp)

### WMap on your website

Show a map on your website with search and directions to you.

You get the code at the very bottom of “Extensions”. If you build with MapLibre yourself, you also find map, satellite, 3D buildings and relief for your own map there.

### Clearer layers menu

“Layers” now only holds “Map”, “Satellite” and “Look around” (beta), relief, 3D buildings and whatever you have added yourself.

The menu now sits right next to its button, so you can see the map while you switch. If you have many layers, it only shows those that are on and those you used last. “All layers” opens the full list with a search.

You activate hiking trails, cycle routes, mountain biking, ski slopes and railway lines under “Extensions”, then switch them on and off in the layers menu. Whatever you had on stays on. “Hiking & cycling” no longer has its own switch: with hiking trails, cycle routes or mountain biking, major roads fade by themselves.

### Closures and roadworks always there

Closures and roadworks now always show on the map once you zoom in close enough.

There is no switch for them any more. Tap a sign to see the reason, dates and diversion. Reports cover parts of Germany, the Netherlands, Belgium, France and a few other areas.

### Line colour while planning

When you plan a tour, you choose at the very top how the line is coloured.

You can pick gradient, elevation, surface, way type or a single colour. Until now this was behind the three dots.

Move over the elevation chart and it also shows what the colour means at that point, for example gravel or an 8 % gradient. Planned tours also open much faster: the whole route is now saved, and only the parts where you move points are recalculated.

### Switch off 3D buildings

With “3D buildings” under “Layers” you turn the houses off. The map is then completely flat, on the satellite image too.

## Fixes

- **Fix 1:** Changing the folder first fetched everything from the old one before you could choose a new one. With the new app the folder’s path is shown too.
- **Fix 2:** When a tour was added during syncing, the list jumped and years opened or closed.
- **Fix 3:** Places in a category and bus lines often failed to load because the servers were busy. There is now another server and a cache.
- **Fix 4:** If a single file in the folder was missing during sync, everything stopped. It is now skipped, and the page names it.
- **Fix 5:** In the view of a recorded tour, its right edge was hidden under the map buttons on phones. There is now room for them.
- **Fix 6:** When storage was full, WMap deleted the oldest recorded tours without asking. It now asks first.
- **Fix 7:** When looking around, roof shapes from OpenStreetMap were missing and all roofs were flat.
- **Fix 8:** When looking around, the road was far too wide in front of you and too narrow further away, houses floated and signs sat too low.
- **Fix 9:** Zoomed out further, the numbers of motorways and main roads were missing.
- **Fix 10:** Coloured lines such as motorway roadworks and tours covered road numbers and place names. Labels now stay readable.
- **Fix 11:** In the Android app, navigation always spoke with a German voice, even in other languages. With the new app it speaks the language WMap is set to.
