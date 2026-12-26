# Changelog

Every release of Tripboard, newest first, in words a person using it would
use. Written only by `node tools/release.js x.y.z`, from the notes in
`changes/`.

## [0.10.0] - 2026-12-26

### Added
- Android: the phone's Google backup carries your trips, covers and settings to a new phone, with no sync token or map key in it. Files go in up to about 15 MB. Connect GitHub sync and shared trips again there. Android only.

### Fixed
- Android and iPhone: Save a copy on a file and Save a backup open the phone's share sheet, where you pick what to do with it. They did nothing in the phone apps before.
- Android: Send… is there for an invite link and a published trip's link, as it is in the browser.
- On a computer, dragging a place to another day moves it again. Since 0.7 it stayed where it was and lost its location and address, with no Undo.

## [0.9.0] - 2026-12-25

### Added
- Give a category its own icon in Settings › Categories: choose one of 32, or upload an image. It shows on cards, map pins, the menus and the place panel, and goes with trips you share or publish.
- The CLI and MCP can set a category's icon too (add/update_category, `icon` or an image).
- On a computer, the mouse wheel and dragging move sideways rows, such as the map's days.

### Changed
- Importance shows as a flag in its colour (solid for Must see, half for Want to, outline for Maybe) in the place's Importance switch, Paste a list and the Importance filter.
- Picking a category in a place (and in Paste a list) opens a menu with each category's icon.
- The Rating filter shows stars, and Time and Destination have icons. On a wide screen the Categories, Importance and Rating chips have icons too.
- Sync uses less data: when nothing changed on GitHub, it no longer downloads the list of every file in your sync repo.

### Fixed
- If a device loses many of a trip's places, sync brings them back instead of deleting them everywhere.
- A Tripboard too old for your trips says to update instead of saving over them.
- Menus stay clear of the phone's navigation bar.
- Test builds install over the latest release again.

## [0.8.0] - 2026-11-27

### Added
- Share a place from Google Maps (or any app) to Tripboard on Android: it asks which trip, the one under way or next first, or a new one, then opens Add a place with the name filled in and searched for. The Google Maps link goes on the place's Attachments. The web app does the same once installed from Chrome on Android.
- Settings › About › Changelog: what changed in each version, with the one you have marked. On a test build or an unreleased build, what it has beyond its version shows on top as Not released yet.
- The first launch of a new version says so, with What's new to open the changelog.
- Android: Settings › About › Updates chooses between releases and unreleased builds (every change once it's merged, before it's a release), on that phone only.
- Your own sharing server (Settings › Sharing server) now works in the phone and desktop apps, not only the web app.
- Publish a trip from its Sharing screen: a read-only link anyone can open, showing the plan by day, with or without your real dates (Day 1, Day 2…) and descriptions. Publish again updates the same link; Stop publishing ends it. Expenses, files, ratings, been there, a cover photo and who is on the trip are never published.
- Copy to my trips on a published trip makes it your own trip, on the start date you pick. The publisher sees only how many times it was copied.
- AI tools: publish_trip, unpublish_trip and copy_published.

### Fixed
- Tapping Save or Done twice, or pressing Back or Escape twice, on a sheet no longer adds the trip, place or expense twice. Duplicate and Edit trip with a new cover wait for the first tap too.
- A tap on the next place right after closing a sheet opens it instead of being lost while the sheet slides away.
- On Android, the first tap after a long press (picking places, a trip's menu) is no longer swallowed.
- An AI's publish_trip and unpublish_trip now act on the server a trip was published on. For a trip you published on your own sharing server, unpublish used to say it had stopped while the trip stayed public there and its key was dropped, so nothing could stop it afterwards; publish made a second copy on Tripboard's server.
- A trip published through the cloud connector on your own server gets a link that names that server, so the link opens.
- In Hebrew, a journey's card on the Plan reads in the right direction: it showed "Zurich ← Tokyo" for a flight from Zurich to Tokyo, as if it went the other way.
- On a phone narrower than 360 px (a small phone, or a large display size), the + beside the tabs was pushed off the screen. The tabs now get a little narrower there so it fits.
- A shared trip opened for the first time on another of your devices no longer undoes what others changed since: it used to delete places they'd added, put back what they'd edited, and could take people who'd joined off the trip. Now each change goes by its newer copy and the list of who's on the trip is the server's.
- Joining a trip through a link the server refuses (someone with your id is already on it), or sharing a trip the server already has, now says why instead of breaking the trip's sharing on this device.
- GitHub sync, the CLI and the AI connector no longer overwrite a change another device or a chat committed at the same moment. Each commit now goes on exactly the version of the repo it merged with, or starts over.

## [0.7.1] - 2026-11-25

### Added
- Duplicate a trip: right-click or long-press it on Home (or Duplicate in Edit trip). Choose whether its places keep their locations, dates and attachments; with dates, pick a new start and every day moves with it. The copy is yours alone: ratings, been there, expenses and sharing stay with the original.
- Adding a place is quicker: type its name and press Enter, and the matches show right under it. Pick one and its location and category are filled in, or keep just the name. Add another saves it and starts the next one.
- Paste a list: in Add a place, paste names or Google Maps place links, one a line, from your notes, a blog or a chat. You see what it understood before adding, and can give them all one importance, category and day. They're found on the map one by one after adding.
- To check: when finding places from a list or an import isn't sure (it found something with another name, or nothing), the place goes under a To check filter on the Plan until you set its location or tap Looks right.
- A phone turned sideways gets a layout for it: the trip's tabs and + move to a rail at the side, the Plan's Time | Destination switch and filters sit in the top bar, the cover picture steps aside, and the Plan shows in columns with no folding, as on a computer.
- A day's heading on the Plan (Time, and the days in Destination) opens that day on its own page, the way Today shows it, for any trip and any day. Arrows step to the day before and after, a swipe does the same on a phone, and while the trip is under way a Today button goes back to today. Next and Navigate show only on today.
- A Rating filter in the Plan and on the map: 5 stars, 4 or 3 stars and up, or not rated yet. It shows once a place in the trip has a rating.

### Changed
- A hotel kept on while you sleep somewhere else (the Tokyo room on a Hakone night) shows under "Also booked" at the bottom of the day instead of in the day's plan, and the walk and drive guesses leave it out. get_day lists it as alsoBooked.
- Phone: swiping on a trip's page no longer changes tabs; swipe on the bottom bar for that. Swiping on the Plan now switches between Time and Destination, mirrored in Hebrew.
- The Plan goes by Time or Destination only. Category, Importance and Rating are filters next to them instead of views of their own, and the map uses the same filters.
- Plan › Destination: Set the days for all with a range puts every place not already on one of those days on the range's first day, instead of leaving it with no day.
- Plan › Destination on a computer: the "Drop here to give it a block of its own" strip is gone; drop a destination on empty space in the board instead.
- On a computer, the side bar always shows the sync state when GitHub sync is on: "Synced" with a cloud and tick, turning arrows while it syncs, a crossed cloud when it couldn't.
- Plan › Destination on a phone: when the board has only one block, it stays open and has no fold arrow.

### Fixed
- A saved place can be turned into a journey, and a journey back into a place: the Place / Journey switch now shows when editing too, not only when adding.
- With a right-click menu open, right-clicking another place (or destination) opens its menu straight away, instead of needing a click somewhere first.

### Removed
- The Distance view. The Map's locate button shows what's near you.
- The Plan has one look now, Expanded (each place's details and note under its name). The List look and the View sheet's Look choice are gone; a device that had List picks up Expanded by itself.

## [0.7.0] - 2026-11-24

### Added
- Plan › Destination: right-click (or long-press on a phone) a destination's name for Set the days for all (one day moves everything in it to that day; a range becomes the destination's dates, and what isn't on one of them goes to its Any day), Remove from Tokyo (its parent's name, when it's inside one), and Add a place.
- Plan › Destination: put a destination inside another, dates or not (Nara as a day trip from Tokyo). On a computer, drag a block's name onto another block, or a column's name onto any empty space in the board to take it out again; a place dragged onto a block goes with that destination. On a phone: Edit trip › a destination's dates › In Plan › Destination. AI tools: update_trip destInfo "in".
- Plan › Destination: right-click (or long-press) No destination for "Set the days for all" and "Set the destination for all". A destination with dates grows to take in the days of the places moved into it.
- Right-click a place in the Plan (or the menu key) for "Show on map" when it has a location: with the map beside the Plan it's centred and opened there, otherwise the Map tab opens on it.
- Double-click (or double-tap) a pin on the map to zoom in on it.

### Changed
- A place's Attachments show a link's address in grey after its name, as much as fits.
- A journey's type (Flight, Train…) under it in the Expanded Plan follows View › Categories: with "Icon only" it shows just the icon.
- The Open menu offers what fits the device: Apple Maps only on iPhone, iPad and Mac, Waze only on phones, and on Android an "Other apps…" item that opens the phone's own list of map apps it has.
- Plan › Destination on a computer: blocks no longer fold; every one stays open. They still fold on a phone.
- Plan › Destination: a destination's only stay, over the destination's own dates, shows just its check-in and check-out under its name, not the dates again.
- Shared files from keel 0.17.0: the app now knows which kind of device it's on, for offering the right map apps.
- On map, for a place that already has a location, centres the map on its pin and lets you drag it, or tap where it should go, as many times as you like; Done takes you back to the place.

### Fixed
- Picking places in Plan › Destination and pressing Move now offers days, not importance.
- On a computer, dragging the line between the Plan and the map no longer makes the map flash.
- On a computer, the handle that folds the map away no longer covers the plan's scroll bar, open or folded, and the map slides away and back quickly instead of jumping.
- On a computer, pointing at a place in the Plan made its pin on the map jump away from where it is; it now grows in place.
- The place panel's Open menu (Google Maps, Apple Maps, Waze, Street View) was cut off by its card; it now opens in full, toward whichever side has room.

## [0.6.0] - 2026-11-24

### Added
- Plan › Destination: the trip by destination, in date order, like a sheet with a block for each city. Each block has its stay, its days and what has no day yet; a destination whose dates sit inside a longer one's (a day trip, a night in Hakone from Tokyo) is a column beside it on a computer and under it on a phone. Blocks fold to one line, so a long trip reads as an outline. AI tools get the same with get_board sort "area".
- Sync keys (Settings › Services): turn it on once and your Google and MapTiler keys travel to your other devices through GitHub sync. A key you change or remove changes everywhere; turning it off takes the keys out of the repo's current copy (its history keeps them).

### Changed
- The Add and Edit place panel is reorganised, on a phone and on a computer: the name is the header, beside its category's icon, then Where, When, Details (with the description) and Attachments, each as a card of short rows. Open in Google Maps, Apple Maps, Waze or Street View is one Open menu. Until waits behind "Lasts more than one day", unless the place already lasts several days or is a stay, whose check-in and check-out get a row each. Place or Journey is picked only when adding.
- A journey shows its route as From → To in the header, with Leaves and Arrives each on one row.
- New devices start with categories as icons only and importance as colour only (View sheet). A device that already saved its View choices keeps them.

### Fixed
- AI tools can't read anything in the sync repo outside covers and trip files, even with a crafted file id.
- The List look shows the category and importance words after a place's name when View asks for them (Icon and label, or Label), as Expanded does. With importance as Label only, the name keeps the usual colour.
- Expanded shows a place's time once, at the end of its row, not again on the line under the name.
- The time and date fields' drop-down arrow sat against the border on Android; it's inset like the other drop-downs now.
- In Hebrew, a place's From and To time fields said "from date" and "to date"; they say "from time" and "to time" now.

## [0.5.2] - 2026-11-23

### Changed
- A provider's Key field in Settings shows how the key last went, beside the word Key: a green dot when it worked, red when the provider refused it, amber until it's been tried. Test sets it, and so does the map or a search refusing the key. A new key starts over.
- The key's show and hide button is now an eye icon inside the field.
- Home on a computer: trips fill the width in as many columns as fit, the New trip button has its label, and a dashed card at the end of the list starts a new trip.
- Adding or editing a place on a computer: a panel down the side over the map, so the plan stays in view. A click outside it or x closes it.
- Settings on a computer: two panes, the list and search on one side and the open page on the other (Display when none is). Back from a top page goes to Home.
- New trip and Edit trip on a computer: a wide dialog over the page, with the name, dates and destinations on the left and the cover, places to start with, offline and backup on the right. It closes with x.
- The phone's Plan uses the List look too, one row a place with its rating, category and time, or Expanded with the details and note under the name (View sheet). Rows stay finger-sized. The old cards are gone.

## [0.5.1] - 2026-11-23

### Added
- Back and Forward (the browser's buttons, a mouse's side buttons, Alt+arrows, a phone's Back) now move through the app: Back closes an open editor or sheet first (an edited place keeps what you typed), then goes back a tab or screen, out of a trip to Home; Forward opens them again.
- Settings › About has Check for updates. The Android and desktop apps check GitHub for a newer release and offer it right there; the web app fetches the latest version and offers a reload.
- PC Plan: an Expanded look, the List with each place's details (category, times, attachments) and its note under the name. Pick List or Expanded in View › Plan › Look.
- On a computer, drag the line between the plan and the map to make either one wider. Arrow keys move it too when it has focus, and a double click puts it back. Each device remembers where you left it.
- The View sheet (sliders button) has a Map part, on the Map tab and, on a computer, beside the Plan's: Place names under the pins when pointed at or selected, or always. Pins keep their category icon on their importance colour.
- View › Plan › Ratings: show or hide the star ratings on places.

### Changed
- PC Plan: the Cards look is gone, and List is the default. The Cards | List switch above the Plan moved into the View sheet.
- PC List look: each rating number has a small filled grey star at its bottom corner, with a thin gap around it.
- Expenses and Files rows are more compact on phones too (still at least 44 px to tap), and smaller still on a computer with a mouse, where Files lays its links and notes out in columns.
- The View button is on the Map tab now, and no longer on Expenses and Files, where it did nothing.
- The Files tab is now Attachments, since it holds links and notes as well as files. Edit place's Files section is Attachments too, and its Attach button offers a file, a link or a note.
- Right-clicking a place on the Plan (or the menu key) opens a small menu: Select, Edit, Delete. Select starts picking places; Delete asks first and can be undone. A long press on a phone still starts picking straight away.

### Fixed
- The app's own back arrow (and "All trips" on a computer) added a step, so the browser's Back after it went straight back into the trip you'd left. It now goes back in history.
- Unticking the last picked place left the Plan's ticks as selection boxes instead of "been there" ticks.
- PC List look: even gaps between the tick, the category icon and the name.
- PC List look: the category icon and name now line up in one column whether or not a place has a rating, and the rating number sits level with the tick.
- Map: opening or folding the "places have no location yet" list no longer moves the map's buttons; the list sits beside them. On a PC a place's card no longer pushes them up either.
- PC map: the map credit sits at the bottom corner, under the place's card or the no-location list (bottom right in Hebrew).
- Google Maps "How to get a key" step 5 no longer sends you to lower each API's quotas, which Google doesn't allow for Places API (New). It now says to set a budget with a spend cap of a small real amount, plus email alerts.

## [0.5.0] - 2026-11-23

### Added
- On a computer, a trip has a side bar with its cover, Plan, Map, Expenses, Files and Add, in place of the phone's bottom bar, and the map stays beside the Plan, Expenses and Files. The handle on the map's edge folds it away for a full-width page, and Map in the side bar shows the map alone.
- On a computer with a mouse, the Plan has a Cards | List switch: List shows each place on one line (done, rating, category, name in its importance colour, time), with each destination's "Any day" list open, like a spreadsheet.
- On a computer, pointing at a place in the Plan highlights its pin on the map.

### Changed
- On a computer with a mouse, the Plan's cards are compact, so about twice as much of the trip fits on screen.
- On phones, the Plan's cards, days and destination headers are more compact, so a full day usually fits on one screen. Every card and tick is still at least 44 px tall to tap.
- On a computer, a trip's tabs fade over in place instead of sliding across the whole window, and the top bar fades in at its new width instead of jumping when you move between Home and Settings.
- The "want to" green and "maybe" orange are a shade darker, so names in those colours are easy to read.
- The Plan's Time / Category / Importance switch now slides its pill to the one you pick, with the same small bounce as the bottom bar.
- Places you've ticked as been to no longer have a line through their name; the filled tick shows it.

### Fixed
- On a computer, the screen you leave no longer jumps wider or narrower as it slides away (opening a trip from Home, going back to Home or Settings).
- On a computer, nothing shifts sideways when the scrollbar comes or goes between a short screen and a long one (Windows-style scrollbars).
- On a computer, a closing sheet or dialog fades out with its dimming and lets go of the page as soon as it's gone, instead of blocking clicks for a moment after.
- The dimming behind a sheet from the bottom (Add a file, an expense, a place) now fades in and out with the sheet, and the page is usable again as soon as the sheet is gone.
- On a wide screen (a computer), the plan shows the whole trip: its days now wrap into rows you scroll down through, instead of one long row that only scrolled sideways and hid all but the first few days. Each destination starts a row of its own.

## [0.4.0] - 2026-11-23

### Added
- Destinations can have their own dates ("Osaka, Feb 6 – 13"). Edit trip lists them as rows; tap a row's dates to set them, or Dates from your stays to fill them from your hotels.
- With dates, the Plan goes by destination: each one's days under its name, with an "Any day in Osaka" list of its places that have no day yet. Places go with the nearest destination by themselves; Edit place can pick another.
- Today says where you are and lists the places there you haven't given a day yet.
- No date is split by destination (day trips like Nara), then places with none.
- AI tools: update_trip takes destInfo (dates and a location per destination) and datesFromStays; add_place and update_place take dest; get_board and get_day show the destinations.
- Files holds links and notes too. The + on Files asks File, Link or Note. A link opens its site; a note (a phrasebook, directions) opens full screen to read or edit. Both can belong to a place, sync and share like files, or stay on this device only. Files is grouped into Notes, Links and Files.
- CLI and AI tools: add_link and add_note; update_file, delete_file, get_file and get_trip work on links and notes too.
- Flights, trains, buses and ferries as journeys: + offers Place or Journey, with where it leaves from and goes to, when it leaves and arrives (each in its own local time), and the flight or train number. The Plan shows them with their times, an overnight flight lands the next morning, and the wait for a connection shows ("Change at Zurich · 3 h 20 min"). On Today the next leg says when it leaves, and the distance to the next place counts from where you arrive. On the map a journey is a line between its two ends (a flight is a dotted arc). Add the next leg starts a new one from where the last arrives. AI tools can add, change and find journeys too.
- The map has a Categories and an Importance filter under the days. Each opens a sheet of chips with counts. Importance is the same filter as the board's, which the map was already using without showing it.
- Eight ready-made covers (mountains, beach, city, desert, forest, snow, lake, countryside) to pick in one tap under the cover, instead of a photo. They're tiny and work offline, and a chat can set them too (`set_trip_cover` with `art`).
- Rate places you've been to: 1 to 5 stars in Edit place, shown on the card, and a Rating sort on the Plan (drag or move places between ratings). AI tools can set, filter and sort by rating too.
- You can see when trips sync: turning arrows in the top bar while they do, and a crossed cloud when the last sync didn't finish (tap it to see why in Settings › Data).
- A note when a sync brings something in, from your other devices, an AI tool or a shared trip: "New trip: Japan 2023." with Open, "Updated: Kyoto." or "Rome was deleted on another device."
- A View button (sliders) in a trip's top bar. It sets how place cards show their category (icon only, icon and name, or name only) and their importance (colour only, colour and name, or name only). It's kept on this device.

### Changed
- Files kept on this device only show a phone icon in the list, instead of their own group.
- The map's "places have no location yet" list folds to one line, and opens and closes with a tap. The app remembers which way you left it.
- New trip has two clear buttons at the bottom: Import from file and Add from link. Import from file also takes a trip saved from Tripboard, which comes in whole.
- The cover is one box: tap it to pick or change the photo, and × takes it off. On a big screen it's at most 200 px tall, so Create trip stays in view.
- The Plan's filters are now two drop-downs, Categories ▾ and Importance ▾, the same ones as on the Map, in place of the three Must see / Want to / Maybe chips. Each opens a list under it with All and a box for each choice. A filter picked on the Plan shows on the Map too.
- Settings is a gear now, not sliders, and it's only on Home: inside a trip the top bar has just Sharing and Edit trip. Go back to Home for Settings.

### Fixed
- A stay (a place in Stays over several days) no longer shows its check-in time on every day. For Stays, From and To are now Check-in and Check-out: check-in shows on the first day, check-out on the last, and the nights between have no time. Check-out can be earlier than check-in.

## [0.3.5] - 2026-11-21

### Added
- The map has its own buttons above the +: Map style, Show all places and Where am I (zoom buttons too, on a computer). They move up over a place's card when one is open, and to the left in Hebrew.
- Map style: pick Auto, Light, Dark, Liberty or Bright for free, or Satellite, Outdoor and Terrain with a MapTiler or Google key. Settings › Services › Map has the same choices, plus Terrain for Google.
- A place on the map has a Street View link, which opens Google Maps there.
- Pick several places on the Plan: hold one (or right-click it on a computer), tap more, then Move them to another day and time, category or importance, or Delete them all. On a computer, dragging one of the picked places moves them all.
- Hold a trip on Home (or right-click it on a computer) for a quick menu with Edit and Delete. A tap still opens the trip at once; Delete asks "Delete …?" first, then shows Undo.

### Changed
- Settings › Data shows GitHub sync, storage and backup on the page itself, with no pages to step into. The setup steps fold away, and the code for adding another device shows only when you tap Show setup code, since it holds your sync token.
- The map's credit is a short "© OpenStreetMap" chip at the top left; tap it for the full credits. It was hidden under the bottom bar.

### Fixed
- A place picked on the map no longer shows the word "null" when it has no files.
- The arrow in drop-downs no longer touches the right edge (the left edge in Hebrew); it now sits inside the field with room around it.
- "Synced 2 min ago" and the GitHub sync line in Settings are now in Hebrew too, not left in English.

## [0.3.4] - 2026-11-21

### Added
- Each category has an icon: before a place's name, on its group when grouped by category, and inside map pins.

### Changed
- The bottom bar is centred on the screen, with the + beside it.
- A place saves itself: there's no Save or Add place button any more. Leaving the place's screen (Back, its arrow, or tapping outside) keeps what you typed. A new place is added with an Undo, and one left without a name isn't added.

### Fixed
- Android's Back button closes an open screen (a place, an expense, Settings' sheets) instead of leaving it open behind the page, and from the first screen it puts the app away.

## [0.3.3] - 2026-11-21

### Added
- AI tools can put a day's places in order without inventing times (order_day, or an order on a place). Today, the board and the map's route follow it; times still come first.
- AI tools can make many changes in one go (batch_update): one commit instead of one call per place, and nothing changes if any step fails.
- Settings › AI tools: a switch for whether AI chats and the command line may delete. It's off at first, only the app can turn it on, and it follows you to every synced device.
- Settings › Display: a 12- or 24-hour clock and, in English, the date order (Nov 21 or 21 Nov). Both follow the device until you pick.

### Changed
- The cloud connector for AI apps now has the delete tools too, and they work only while that switch is on. On the command line and the local MCP, deleting now needs the switch as well.
- Settings has six rows instead of ten: Display (theme, language, °C or °F, clock, dates), Categories, Services (map, search, weather, AI tools), Sharing (your name and the sharing server), Data (GitHub sync, backups, storage) and About.
- Delete in a place's sheet deletes on the first tap. Undo in the message that follows brings the place back.
- Importance has new colours: Must see is blue, Want to is green, Maybe is orange. Warnings keep their red.

### Fixed
- An AI tool's day view (get_day) called a day of a finished trip "now". Its status is now the trip's against today, and it says whether the day itself is past, today or upcoming.
- An AI tool that changes a trip, place, expense or file now answers with the record as saved, including its new change time, instead of the time from before the change.

## [0.3.2] - 2026-11-21

### Added
- Settings › Sharing server: share trips through a server you run yourself (your own free Cloudflare account) instead of Tripboard's. Invite links name the server, and joining a trip on someone else's server asks first. Web app only for now.

### Changed
- A release now builds and publishes the Android app by itself, so the update bar sees it without a hand-run build.

### Fixed
- Going Back no longer shows the screen underneath through the one sliding away.
- Tapping a trip on Home, the +, or Save no longer waits for an animation first: the next screen or sheet comes up on the tap, with the motion running alongside.
- Switching tabs again before a slide finishes carries on from where it was instead of jumping.
- A screen sliding in or out no longer shows a strip of the one under it (such as a trip's cover) between it and the top bar.
- The Android app's update offer is now a small bar at the bottom with an Update button: it downloads the new version inside the app, shows its progress, and opens Android's installer. The first time, Android asks to let Tripboard install apps. The bar can be closed until the next version.

## [0.3.1] - 2026-11-21

### Added
- An AI chat or a terminal can import a Google Maps list by its shared link too (`import --link`, or `import_places` with a link), into a trip or as a new trip named after the list, including through the cloud connector.

## [0.3.0] - 2026-11-21

### Added
- AI apps in the cloud (Claude's connectors, ChatGPT's developer mode) can connect to your trips with a GitHub sign-in, once the server is set up (server/README.md). They can read, add and change, but not delete.
- Add another device: once GitHub sync is on, Settings › GitHub sync shows a code to scan and a setup link to copy. Opening it on the other device asks before connecting, then the trips come over. A device that isn't connected yet can also paste the link.
- Tripboard for Android: Tripboard.apk on the GitHub release page installs Tripboard as a phone app. It has the whole app inside, so it opens with no connection from the first launch, and later versions install over it and keep your trips.
- An AI chat or a terminal can now do everything the app can with your trips: besides trips, places and expenses, it can add, read, rename and delete files, set or remove cover photos, manage your categories, take someone off a shared trip, import a Google Maps list, back up and restore, look up where a place is, and ask for a trip's board, a day's plan (as Today shows it) or places matching filters.
- A chat sees your files' contents only if you turn it on (TRIPBOARD_MCP_FILES=1).
- Screens slide: opening a trip, Sharing, Settings and each page inside Settings come in from the right (the left in Hebrew) and settle with a small bounce, and Back sends them out the same way. The screen underneath drifts a little and dims.
- On a phone, Edit trip and the place editor slide in from the side the same way.
- The buttons at the top and the trips on Home bounce when pressed; with a mouse they also grow a little when you point at them. A trip opens just after its bounce.
- The Settings button is now at the top of a trip too, in the same corner as on Home. Back from Settings returns to the trip you came from.
- Sharing a trip is on: invite people with a link, and they see and edit it with you. Importing a Google Maps list by its link works too.
- Swipe sideways to move between a trip's tabs (Today, Plan, Map, Expenses, Files): on the bottom bar anywhere, and on the page on every tab but Map, where a swipe still pans the map. In Hebrew the direction is mirrored.
- Moving between a trip's tabs now slides: the new tab comes in from its side of the bar and settles with a small bounce, and the old one leaves the other way (mirrored in Hebrew). The circle in the bar slides to the new tab with a little stretch and bounce, and the icon swells, settles back and turns white. The circle never goes past the ends of the bar. With Reduced motion on in the device's settings the screens cross-fade quickly instead.
- New trip can start from a Google Maps list: pick the list's file and the trip takes the list's name, and Create adds every place in it. Places without a location are then found on the map by name, so add the city under Destinations.
- Weather for each trip day: the forecast on Today (high and low, chance of rain, sunrise and sunset) and beside each day on the Plan, from Open-Meteo, up to 16 days ahead. It's off until you say yes (it sends your places' rough locations), can be turned off or switched to °F in Settings › Weather, and the last forecast stays for when there's no signal.
- `weather` in the CLI and `get_weather` in the MCP server give the same forecast.

### Changed
- The CLI acts as you when your sync repo knows who you are: new trips are yours, changes carry your id, and a trip shared with you to view can't be changed.
- The + sits beside the bottom bar, at its end (the left in Hebrew), as a rounded square of its own, instead of on top of the bar.
- Adding a place from the + opens a sheet that comes up from below over the trip, instead of a full screen. Editing a place is still a full screen.
- Tapping the + makes its icon swell and flash green, like a tab's icon; the square itself stays still.
- Animations are on again across the app, so sheets, windows and the map move too. With Reduced motion on in the device's settings, screens fade quickly instead and nothing bounces.
- On a phone, a trip's "Ready offline" badge in the top bar shows only its tick, so the trip's name still fits next to the buttons. On a wider screen it keeps its words.
- The selected tab's circle is solid green with a white icon.
- While a trip is under way, Today is the middle tab: Plan, Map, Today, Expenses, Files.
- The update check (phone and Windows apps, once they are on) follows keel's channels: releases by default, or the newest build of main on the unreleased channel. The web copy serves those builds under `unreleased/`, never the Releases page.

### Fixed
- Opening a trip's map straight from a link no longer leaves Home's new-trip + in the header.
- The +'s swell now shows when it opens Add a place or Add an expense; before, the sheet covered it straight away.

## [0.2.0] - 2026-11-16

### Added
- Google Drive backups (Settings → Google Drive): a dated copy of every trip, with its cover photos and files, in a Tripboard folder in your Drive. Back up now, back up by itself every day to every month, restore a backup (Undo takes it back) or delete one; the newest three are kept. It shows once Tripboard's Google sign-in is set up (docs/DRIVE.md).
- Expenses in a trip: a Plan / Expenses switch under the trip's cover. Add what you spend with +: amount and currency, what it was, a category, and optionally a day, a place and a note. See the total per currency, per category and per day. Expenses go into backups and GitHub sync.
- GitHub sync (Settings → GitHub sync): your trips, places and cover photos go to a private GitHub repo of yours, so every device you connect sees the same trips. It syncs a few seconds after each change, when Tripboard opens and every few minutes. Changes made on two devices are merged, and a deletion on one device reaches the others.
- Tripboard in Hebrew: pick the language in Settings › Appearance › Language (System follows the device). Hebrew lays the app out right to left, and dates and amounts follow the language.
- Import a Google Maps list into a trip (Edit trip → Import places from Google Maps): pick a file from Google Takeout (Saved, as CSV), My Maps (Export to KML) or Saved Places.json, or paste a shared list's link once the sharing server is on. Places already in the trip are skipped, Undo takes the import back, and places without a location are found by name one by one.
- Adding files asks whether they sync (every device, and everyone the trip is shared with) or stay on this device only. The Files tab shows the two apart, and a file's sheet moves it between them.
- Attach files to a place from its sheet. Tap one to open it. A place with files shows a paperclip and how many on its card, and the map's place panel lists them too.
- A command line tool and an MCP server (cli/, see cli/README.md): list, read, create and change trips, places and expenses in your GitHub sync repo from a terminal or an AI chat. Your devices pick the changes up on their next sync.
- A place can last several days (a hotel, a festival): pick its last day under Until. It shows under each of its days on the board, with "2 of 3 days", and on each day's map route. Dragging it to another day moves the whole stay. The CLI and MCP server take `endDay` too.
- Save a trip for offline, in Edit trip: the map around its places, down to street level, is kept on this device so it works with no signal. It can wait for Wi-Fi, shows its progress while you keep using the app, and has Update now and Remove. A saved trip says "Ready offline" next to its name. Maps from OpenFreeMap only: Google's terms don't allow saving its map.
- Your own place categories (Settings → Categories): add, rename, reorder and remove them, or go back to the defaults. One list for all your trips; GitHub sync keeps it in categories.json so your devices share it (the newer list wins). Removing a category moves its places in your trips to Other, and Undo brings both back. A trip carries the names of the categories its places use, so people on a shared trip see them by name.
- Share a trip with people: on its Sharing page, make an invite link and send it. Whoever opens it joins with their name, and the trip syncs between everyone through Tripboard's sharing server. The owner can take someone off the trip, stop a link, or stop sharing; anyone else can leave.
- The sharing server enforces the share settings for everyone else: someone who can only view can't change the trip, and expenses or files hidden from someone never reach their device.
- The server itself (server/, a Cloudflare Worker) and a workflow that deploys it once its account is set up.
- Settings → You: your name, for when trips can be shared. Trips you make are marked as yours, and each change records who made it.
- Today: while a trip is under way, a sun first in its bar opens today's places in time order, with a rough walk or drive time between each two, Navigate on the next place not yet been to, and tomorrow's places below. Opening a trip that's under way from Home lands on Today.
- Files in a trip: a Files tab next to Plan and Expenses. Add tickets, bookings and PDFs with + (or drop them on the page with a mouse), up to 25 MB each. They're kept on the device to open without a connection. Give one a place and a note, open it, save a copy or delete it. Files go into backups and GitHub sync.
- A trip's sharing page (the people button at the top right): what everyone on the trip can do (edit or only view) and see (expenses, files), and a different setting for any one person. The app follows them: someone who can only view gets no +, no editing and read-only sheets, and a hidden section's tab goes away. They aren't a lock, since the sync repo holds the whole trip.
- Your devices that sync now share one person id, kept in the sync repo as me.json, so they count as one person on a trip.
- CLI `share` and MCP `update_sharing`; `get_trip` lists the people and what each gets.
- Home: make a trip and see your trips, soonest first, each with its cover, dates and number of places.
- A trip: name, dates, destinations and a cover photo, all changeable later.
- The trip board: places as cards, by time (each day in morning, afternoon and evening, then "No date"), by category, by importance or by distance from you, with importance as a filter too. Tick a place once you've been.
- Add a place with +, or with the + on a day: name, importance, category, day, time and a description.
- A map of each trip (the map button at the top): every place with a location is a pin, coloured by importance. Tap one to see it, edit it or move its pin; tap a place without a location, then the map, to pin it.
- Find a place by name in its sheet (from OpenStreetMap), which fills in its location and address, and usually its category.
- Sort by distance now works for places with a location.
- Services in Settings (the sliders at the top of Home): set up OpenFreeMap, OpenStreetMap, Google and MapTiler, and for the map and for Find by name pick which to use and which to fall back on. Google and MapTiler use your own key, with steps to get one and a Test button.
- Open a place in Google Maps, Apple Maps or Waze, from its sheet or the map.
- Settings is one list, with a search bar: Storage (what's kept, space used, and asking the browser to keep it), Appearance (system, light or dark), Services (the map and Find by name, and each provider's setup) and About (version and credits).
- With a mouse, drag a place to another group on the board to change it: to another day or time of day (by time), category or importance. Empty days, times of day and categories open up as places to drop it while you drag. It works with the importance filter on.
- Back up your trips to a file and restore them (Settings → Storage), or save one trip as a file from its sheet. Cover photos come along.
- Undo after deleting a trip or a place, moving a place by dragging, or restoring a backup.
- The map can show one day: pick it at the top, and its places are numbered in planned order with a dashed line between them.
- A location found with Google is fetched again after 30 days, as Google's terms ask; if Google can't answer, the pin is removed until it can.

### Changed
- Adding or editing a trip or a place opens a full-screen page, like Sharing, with a back arrow in its own bar, instead of a sheet over the board. Save stays at the bottom of the screen.
- Settings: GitHub sync and Google Drive are now below Services.
- Your devices that use GitHub sync all open a shared trip as you: joining on one brings the trip, with its sharing, to the others.
- Leaving a shared trip, being taken off it, or its owner stopping sharing no longer deletes anyone's copy: it stays as their own trip, no longer synced with the others.
- Plan, Expenses and Files are now a bar at the bottom of a trip (a floating bar on a wide screen), instead of tabs under the cover.
- A trip's Plan, Map, Expenses and Files are now icons in a small floating pill at the bottom, and the map moved into it from the top bar.
- Editing a trip, place, expense or file no longer opens the phone keyboard straight away; tap a field to type.
- With animations off, the map stops moving on its own too: zooming and moving to a place jump, a flick doesn't glide on, and labels and Google's tiles don't fade in.
- Animations are off for now: sheets, screens and the map open and move without motion. Turning them back on is removing data-motion="off" from index.html.
- Home: New trip is a + button at the top, just before Settings.
- Adding a trip, place, expense or file no longer opens the phone keyboard either: every sheet opens with nothing in focus.
- The theme you picked shows from the first frame after a reload, instead of light first.

### Fixed
- Hebrew and Arabic place names on the map read in the right order, with Arabic letters joined (MapLibre's right-to-left text plugin, kept offline with the app).
- In Hebrew, + stays on the right over the map, clear of the map's panel.
- "not on this device yet" on a file now shows in Hebrew too.
- Pins on the map sat lower than their places, more so for each pin.
- The app opened to a blank page after the Today view and the Hebrew units fix landed together (a name was declared twice); it starts again.
- Edit trip no longer shows the Google Maps link box while the sharing server isn't set up; it couldn't work without it. The file import is unchanged.
- With a keyboard, a row of choices (importance, theme, who can edit, where a file is kept) is one Tab stop, the arrow keys move between its options, and picking one no longer drops the focus to the top of the page.
- "Choose a photo" and "Choose a file" show a focus ring when tabbed to.
- In Hebrew, + keeps clear of a phone's notch on the side it sits on.
- In Hebrew, distances on the board read in Hebrew units (350 מ׳, 1.2 ק״מ) instead of m and km.

## [0.1.0] - 2026-11-15

### Added
- The first version: an empty app that works offline in the browser.
