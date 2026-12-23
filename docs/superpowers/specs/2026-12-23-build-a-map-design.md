# Build a map: design

## Intent
Someone uploads a blueprint or a hand sketch of any building and gets a 3D map they can walk around like a game. For simulation: trainees can explore buildings of their own, not only the lesson layouts (our reading of the why).

## Goals
- A "Build a map" button on the home page.
- Upload: photo, image or PDF. One drawing per floor for buildings with several floors.
- Check: walls, doors and windows are traced over the drawing. The user can drag, add or delete anything.
- Scale: a blueprint with measurements needs no manual scaling (user requirement, added after the first design). The app reads the measurements and sets the scale. With none on the drawing it estimates from door widths and says so. Setting a known length by hand stays as an optional correction.
- Play: first person. Keyboard and mouse on a computer. On a phone it opens in landscape, with the movement stick on the right; moving a finger anywhere else on the screen looks around (user requirement). Walls are solid, doors open, stairs work, a small map shows where you are.
- Surroundings (user requirement): given pictures of the area, the map gets a little scenery outside, such as roads, alleys and nearby buildings. It is for viewing only; you can't go into those buildings.
- Maps are saved on the device. Drawings are never uploaded. Everything works offline.
- Wall height starts at 2.4 m and can be changed.

## Non-goals (decided: explore only for now)
- No targets, timer, score, enemies or teammates. A clearing drill may come later.
- No server and no AI service.
- No sharing of maps between devices.

## Anti-goals
- A drawing leaving the device.
- A wrong trace that the user can't fix.
- Slowing or changing the existing lessons.

## Constraints
- Static site plus an Electron copy; one built `index.html`, no server.
- Must work with touch, keyboard and at phone size, in the app's current look.
- Drawings may show real buildings: nothing about them goes in the public repository.

## Approaches
1. **Read the drawing on the device, then check and fix (chosen).** Private, offline and free to run. Rough sketches need more fixing.
2. **Send the drawing to an AI vision service.** Better with messy sketches, but needs a server, a paid key and a connection, and sends real building plans to a third party.
3. **Trace by hand only.** Simplest and always right, but slow, and not what was asked for. Its editor is included in 1 as the fallback.

## Our calls
- Furniture, text and dimension lines are filtered out where possible; what slips through is deleted in the check step.
- Stairs are placed by the user in the check step, not detected.
- Reuse the app's three.js copy and surface textures.
- Measurements are read from the PDF's own text where there is some, otherwise by a text reader (Tesseract, WebAssembly) running on the device. Metric and feet-and-inches are both understood. Several measurements vote, so one misread number can't set the scale.
- The PDF and text readers are separate files, saved for offline use the first time Build a map is opened, so the course itself doesn't get heavier.
- Floors are lined up with each other automatically.
- Phones that don't let a web page turn the screen (iPhone) get the view turned sideways instead, so it is landscape either way.
- Surroundings: a photo is added for a side of the building (front, back, left, right). The app looks at the sky, greenery and ground in it, suggests what that side is (road, alley, buildings, open ground), and uses the photo's own fronts and colours on the scenery. The suggestion can be changed with one tap. This is simple picture analysis on the device, not a true 3D copy of the street.
