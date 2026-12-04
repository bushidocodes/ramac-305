# IBM 350 Disk Storage

Fifty 24-inch platters, one forked arm, and the moment random access became a machine you could lease.

The 350 was the disk file of the IBM 305 RAMAC, announced in 1956. This is a browser model of it: the stack turning at 1,200 rpm, the arm seeking with the published timings, and the same inventory lookups priced out against a reel of tape.

![The 350 with its access arm, and five lookups against an IBM 727 reel](docs/images/hero.jpg)

## Run it

```bash
npm install
npm run dev
```

Open the URL Vite prints. The platters are already spinning. **Run** fetches eight inventory records. **Step** fetches one. Speed is machine time: at 1× a seek really does take the better part of a second. Drag the picture to look around; the scroll wheel moves you in and out.

The other jobs are a sequential step through the file, the 800 ms worst-case seek (inner track of the top platter to inner track of the bottom), and a re-read of the track the arm is already on. Sound is a small synthesized hum and it stays off until you ask.

## The demo

`http://localhost:5173/?demo=1` plays a 56-second picture with no controls.

1. The cabinet, and the name of the machine.
2. The stack. Fifty recording platters, 24 inches across.
3. 1,200 rpm, and what 50 milliseconds feels like.
4. Five inventory lookups, in arrival order. The arm withdraws, rides, and comes back in. The corner card is the arm, the wait for the sector, and the 10 ms read.
5. The same five records, each scanned from the start of an IBM 727 reel.
6. The point of the machine.

The motion is slowed so the arm can be followed. The milliseconds on screen are the machine's, not the video's. Escape leaves the demo.

`?aspect=square` frames it for a 1080×1080 recording. The wide frame is 1920×1080.

![Between the platters](docs/images/platters.jpg)

## Record it

```bash
npm run build
npm run record
```

`scripts/record-demo.mjs` opens the production build in headless Chrome and steps the demo clock one frame at a time. Stills are 1920×1080 with the same lighting as the page. The moving picture is drawn at 1280×720, twelve frames a second, without the bloom pass or the shadow map — a software renderer cannot hold the full frame at 1080p — and then scaled to 1920×1080. It writes an H.264 MP4, a VP9 WebM, a 14-second sample of the lookups, and PNG stills under `tmp/wide/`. Square framing:

```bash
node scripts/record-demo.mjs --aspect=square
node scripts/record-demo.mjs --stills
```

Chrome is driven through Playwright (`channel: "chrome"`). ffmpeg must be on the path. The frame clock is the demo clock, so a software GPU still produces a smooth picture.

## What is real

The geometry, the address format, and the seek bands are from the 305 manuals and from Noyes and Dickinson's 1956 paper. The full citations, and the places the model simplifies, are in [docs/HISTORY.md](docs/HISTORY.md).

In short: a platter change is the published 400–800 ms, a same-disk slide is 100–250 ms, and a record already under the heads is the 50 ms seek instruction. Then the disk owes you up to 50 ms of rotation and a 10 ms read. The tape column is an IBM 727, which was not a 305 peripheral. It is the sequential store this file was built to replace. Unblocked 100-character records, scanned from the start of the reel.

## Tests

The timing model has no rendering in it.

```bash
npm test
npm run typecheck
npm run build
```

GitHub Actions runs those three on every push.
