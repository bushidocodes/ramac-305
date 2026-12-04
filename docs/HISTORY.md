# The IBM 350, briefly, and what this model uses

The IBM 350 Disk Storage Unit was the file of the IBM 305 RAMAC (Random Access Method of Accounting and Control). It was IBM's first magnetic disk product: fifty aluminum platters on a vertical shaft, one forked access arm, and a promise that any record could be fetched without reading the records in front of it. That is the contrast this demo is built to show.

Every number in the simulator is taken from the sources below. Where a manual gives a band instead of a formula, the formula is a fit to the published anchors, and it is labeled as a fit.

## The file

| | | Source |
|---|---|---|
| Recording disks | 50, 24 inches across, 0.1 inch thick | Noyes & Dickinson; Pugh 2014 |
| Spacing | 0.3 inch between disks (0.4 inch pitch). The stack of fifty is about 20 inches tall | Noyes & Dickinson |
| Extra disks | 52 in the array. The top and bottom are dummies, to calm the air. They are not addressed | CE manual 227-3534 |
| Coating | Iron-oxide paint on aluminum, spin-coated | Pugh 2014, on Jake Hagopian's process |
| Rotation | 1,200 rpm. One turn is 50 ms | Reference manual; CE manual |
| Tracks | 100 data tracks on each disk, 20 to the inch, occupying the outer five inches. Track 00 is outermost | Reference manual; IBM Archives |
| Heads | One fork. A head for the top face and a head for the bottom. The fork must be fully withdrawn before the carriage can move to another disk | Reference manual; CE manual (fail-safe interlock) |
| Flying height | About 800 microinches, on an air bearing fed by a compressor | IBM Archives; CE manual |
| Cabinet | 60 inches long, 68 high, 29 deep | IBM Archives |

The 1956 file held **5,000,000 alphanumeric characters**: 50 disks × 100 tracks × 10 records × 100 characters. The same total counted the other way is 100 faces × 100 tracks × 500 characters. Both are in the sources. Noyes and Dickinson count a track as one face (500 characters). The programming manuals count a track as both faces together (ten 100-character records, five on top and five on the bottom). This program uses the programming count, because that is how a record was addressed.

On the disk each character was written as eight bits: a space bit, the six BCD bits X, 0, 1, 2, 4 and 8, and a parity bit. A. S. Hoagland describes it as a 6-bit character code plus a parity bit and a space bit. It is not a modern 8-bit byte, and this page does not call the file "5 megabytes."

## Addressing

A record is a five-digit address `DDTTR`.

- `DD` is the disk, 00 at the top through 49 at the bottom.
- `TT` is the track, 00 outermost through 99 innermost.
- `R` is the record. 0–4 are on the top face, 5–9 on the bottom. The two faces share five angular slots, so record 0 and record 5 pass the heads together.

The customer-engineering manual's own example: address 35439 is disk 35, track 43, record 9. The April 1957 *Manual of Operation* describes direct addressing, in which the account number *is* the disk address, and works an inventory layout in addresses 20000–39999. The demo's lookups are part numbers in that band. They are an illustration of that layout, not a claim about a particular customer's file.

Innermost and outermost detent positions were reserved for the customer engineer (102 detents, 100 data tracks). The model only addresses the 100 data tracks.

## How long a fetch takes

A seek instruction moves the arm and selects the sector. A later read waits for that sector and copies the record. The 1960 reference summary (G26-3540-0) gives the seek bands the programmers used:

| Move | min | avg | max |
|---|---:|---:|---:|
| Disk to disk | 400 ms | 600 ms | 800 ms |
| Track to track, same disk | 100 ms | 175 ms | 250 ms |
| Record to record, same track | 50 ms | | |

The 1958 reference manual (A26-3502-0) gives two worked examples. Fifty tracks on the same disk, track 05 to track 55, is 150–200 ms. Twenty-five disks, disk 15 to disk 40, is 550–650 ms, depending on how far the arm travels radially. The April 1957 manual gave a slower same-disk example and marked the timings approximate and tentative. The simulator follows the 1958 examples and the 1960 summary.

The graphs themselves (figures 146 and 147) were not printed as a table. The model is a straight line through the published anchors:

- Same disk, `d` tracks (1–99): `100 + 150·(d−1)/98` milliseconds. One track is 100. Ninety-nine tracks is 250. Fifty tracks is 175, the summary's average and the middle of the 1958 band.
- A different disk: `400 + 6.25·(disks−1) + 100·(fromTrack+toTrack)/198`. One disk, both tracks 00, is the 400 ms minimum. Twenty-five disks runs from 550 to 650 as the tracks go from 00 to 99. Forty-nine disks, both tracks 99, is the 800 ms maximum. Track 00 is outermost, nearest the withdrawn position, which is why a platter change costs more when the tracks are inner: the arm has to come all the way out, then all the way back in.

The average of the disk-to-disk band is the famous "about 600 milliseconds" (IBM Archives; also the quarter-century disk-file paper). A random address almost always changes disks, so a long run of random seeks lands near that figure. The tests check that it does.

After the arm is locked, the disk still has to bring the sector to the head. Five record-start pulses per revolution, one for each slot, so the chosen record comes around once per turn: 0 to 50 ms, 25 ms on average. The record-stop pulse is 10 ms after the start pulse, and the 100 characters, gaps included, are read in that window (CE manual). The on-screen total is arm + rotational wait + that 10 ms.

The 1960 summary also lists a "transfer disk to drum" of roughly 30–80 ms. That instruction is the read *after* the seek, and it already includes waiting for the sector. The simulator does not add it on top of the rotational wait. Noyes and Dickinson's "about 0.8 second" to reach a track and sector is the same order as the summary's 800 ms maximum seek; the two documents round differently, and the program follows the programming summary for the arm and adds the rotational wait separately.

### What is not from a manual

The split of a seek into "withdraw / ride / move in / lock" is proportional to those distances, so a longer trip takes longer on screen and the arm never changes disks while it is extended. Only the total is calibrated. The clutch and cable servo is not simulated; there is no acceleration curve beyond a smoothstep on the pose.

## Tape, for the same job

The 305 did not ship with a tape drive. The comparison is with the IBM 727, the standard IBM tape unit of the mid-1950s (announced 1953), which is the sequential store disk was meant to get out from under. From the 727 customer-engineering manual (22-6681-0, 1956):

- 75 inches per second
- 200 characters per inch, so 15,000 characters per second
- about 3/4 inch of start/stop gap in which nothing can be written
- 2,400 feet on a reel

An unblocked 100-character record, the same size as a RAMAC sector, occupies 0.5 inch of data plus a 0.75 inch gap, 1.25 inches. Fifty thousand of them are about 5,208 feet, more than two reels, and most of that tape is gap. Blocking would spend less tape on gaps. It would not let you read record 30,000 without passing the records in front of it.

The demo times each lookup as a scan from the beginning of the reel to that record, at 75 inches per second, charging the gap at full speed. The manual gives the gap as a distance, not an acceleration curve. Five such lookups are a few seconds on the disk and on the order of half an hour of tape. The exact totals are computed, not typed in.

## What the picture leaves out

- One arm and one 5-million-character file. A second arm, and a second 350, were later options. A double-density file held 10 million characters. None of those are in the model.
- The 305 could do other work during a seek. The demo times the fetch itself.
- The processing drum (6,000 rpm, 10 ms per revolution), the 100-character core buffer, the card reader, and the printer are not on screen.
- Servo error, the exact clutch velocity, and head-loading time beyond the published seek total are not modeled.
- The phase split inside a seek is a visualization, as noted above.

## Sources

- IBM Archives, "IBM 350 disk storage unit." Model 1 announced September 4, 1956. Capacity, dimensions, 1,200 rpm, 20 tracks per inch, up to 100 bits per inch, 800-microinch spacing, seek "about 600 milliseconds." [Archived copy](https://web.archive.org/web/20080531032031/www-03.ibm.com/ibm/history/exhibits/storage/storage_350.html).
- T. Noyes and W. E. Dickinson, "The Magnetic-Disk, Random-Access Memory," *IBM Journal of Research and Development*, Vol. 1, No. 1. Presented at the Western Joint Computer Conference, San Francisco, February 7–9, 1956. Disk dimensions, 0.3-inch spacing, 20-inch stack, 500 characters per track per face, about 0.8 s to a track and sector. [Bitsavers PDF](https://bitsavers.org/pdf/ibm/IBM_Journal_of_Research_and_Development/011/ibmrd0101K.pdf).
- IBM, *305 RAMAC Reference Manual*, form A26-3502-0, 1958. Organization, the forked arm, seek examples. [Bitsavers PDF](https://bitsavers.org/pdf/ibm/305_ramac/A26-3502-0_305_RAMAC_Reference_Manual_1958.pdf).
- IBM, *305 RAMAC Manual of Operation*, form 22-6264-1, April 1957. Direct addressing and the inventory address band used in the demo. [Bitsavers PDF](https://bitsavers.org/pdf/ibm/305_ramac/22-6264-1_305_RAMAC_Manual_of_Operation_Apr57.pdf).
- IBM, *RAMAC 305 Reference Summary*, form G26-3540-0, 1960. The seek bands. [Bitsavers PDF](https://bitsavers.org/pdf/ibm/305_ramac/G26-3540-0_RAMAC_Reference_Summary_1960.pdf).
- IBM, customer-engineering manual of instruction for the 305 RAMAC and 350 file, form 227-3534-0. Dummy disks, the withdraw-then-ride sequence, record placement, the 10 ms record window, air heads. [Excerpt](https://www.ed-thelen.org/RAMAC/IBM-227-3534-0-RAMAC-305-350-pgs-62-98.pdf), [full scan](https://www.ed-thelen.org/RAMAC/IBM-227-3534-0-305-RAMAC-r.pdf).
- IBM, *727 Magnetic Tape Unit and Tester*, customer-engineering manual, form 22-6681-0, 1956. Tape speed, density, and the 3/4-inch gap. [Bitsavers PDF](https://bitsavers.org/pdf/ibm/magtape/727/22-6681-0_IBM_727_Magnetic_Tape_Unit_and_Tester_CE_MOI_1956.pdf).
- Emerson W. Pugh, "Creating Magnetic Disk Storage at IBM," *Proceedings of the IEEE*, 2014. [doi:10.1109/JPROC.2014.2320314](https://doi.org/10.1109/jproc.2014.2320314). Restates the shipped geometry and the air bearing. Pugh records John M. Harker telling Reynold Johnson he was "backing a mechanical folly."
- A. S. Hoagland, "IBM 350 RAMAC," Computer History Museum, March 1, 2013. Six-bit character plus parity and space bit; 0.8 s maximum; 1,200 rpm. [PDF](http://s3.computerhistory.org/groups/ibm-350-ramac.pdf).
- Computer History Museum catalog, RAMAC model 350 head, [102715952](https://www.computerhistory.org/collections/catalog/102715952). Corroborates 1,200 rpm, 100 bits/inch, 20 tracks/inch, 800 microinches.
- Charles J. Bashe, Lyle R. Johnson, John H. Palmer, and Emerson W. Pugh, *IBM's Early Computers*, MIT Press, 1986. The narrative history this project is built in the spirit of. Figures in the simulator are cited to the manuals and papers above, not to recollection from that book.

The project does not invent quotations. The one sentence quoted above is Harker's, as Pugh published it.
