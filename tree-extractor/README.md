# tree-extractor

Extracts phylogenetic trees from figure images and writes them as Newick and Nexus. Built for the
[Open Paleo](https://github.com/open-paleo) project, where published cladograms are the only
machine-unreadable source for many fossil groups, but general enough for any tree figure drawn
with straight branches.

Everything runs in TypeScript with no native image library and no machine-learning model: the
figure is reduced to dark pixels, its straight lines are traced into a graph, and labels are read with
[Tesseract.js](https://github.com/naptha/tesseract.js) and matched against a list of taxon names.
Supply that list: it is what makes the names reliable, and [OCR accuracy](#ocr-accuracy) gives
the figures. The same core runs in the browser and in Node, so the interactive viewer and the
batch command line give identical results.

## Status

Early, and measured. Three sets of figures say where it stands.

**Benchmark** (`npm run bench`): twenty-five published figures with gold trees and fifteen
synthetic ones. Fourteen of the published figures come out identical, tips, names and splits, among
them a 75-tip staircase consensus with clade arrows, a 74-tip and a 68-tip strict consensus, a
60-tip stegosaur consensus and a 28-tip centrosaurine time tree. Of the rest, most name nearly
every tip and recover most splits: a 69-tip sauropodomorph time tree names 66 with all 47
scored splits, a 52-tip paravian time tree names 51 with 46 of 47, a 30-tip centrosaurine tree
with node discs, range ovals and silhouettes names all 30 with all 19. The weakest is a 15-tip
time tree that names 12 with 8 of 9 scored splits; a 15-tip slanted cladogram from a
low-resolution 1990s scan names 14. Twelve
of the fifteen synthetic figures are identical. Nineteen of the published figures are openly
licensed and ship with the benchmark; `bench/README.md` says how to supply the rest. The
figures that must stay identical are listed in `bench/expectations.json` and checked on every
change.

**Gold sample** (`npm run bench:holdout`): 278 more figures with gold trees. Two hundred and
sixty of them were drawn at random, in batches of twenty and one of eighty: most from the
census below, five batches from a second census of 124 trees drawn the same way from
captions the first had not drawn, and the last two from a third of 88. Their scores so
estimate accuracy on the typical figure and not on figures picked for being hard. Each batch
was first run cold, before any change was made for it, and only then worked on;
`bench/holdout/random-sample.md` gives the draws and each batch's cold result. The last ten
batches of twenty named 67, 74, 89, 68, 80, 88, 86, 74, 81 and 89 percent of their tips
cold, five of those being the ones from the second census and the last two from the third.
Five of the two hundred and sixty are out of scope, kept as drawn but not worked on: three
diagrams drawn on a slant with no rectangular branches, a cladogram drawn as a V on its
root, and a tree whose names stand beside pictures and not at its branch ends. Eight more
were picked for a feature, four for marks for character changes drawn on the branches and
four for pie charts set on the nodes, and count in no estimate. Over all 303 figures with
gold trees the pipeline now names 9,770 of 9,960 tips, and 150 figures come out identical.
Eight of the cases are read with a person's help, as the tool is meant to be used on such
figures: three with areas beside the tree left out, four with their colored ground lifted,
and one, a tree drawn in two columns, with its two trees joined at the tip that stands for
the second (`join_at` in the case).

**Census** (`npm run bench:census`): 178 tree figures drawn from the Open Paleo corpus
(`bench/holdout/census.md` gives the sampling), run with the batch runner and not scored
against gold trees. All 178 run without a crash and 176 give a tree of three tips or more, at
a median of about six seconds a figure; rectangular figures yield a median of 30 tips, slanted
14, vertical 19. On the 66 figures with a taxon list, 94 percent of the tips in the tree carry
an accepted name; the other 112 are read without a list. The class that still lags is the
time-calibrated figure: 12 percent of the tips found on those have no label read, against 2
percent elsewhere, mostly from range bars and node markers that stand between a tip and its
label. The census itself lives in the private corpus archive, not here; the gold sample above
was drawn from it.

**What it handles**

- Layouts: rectangular trees with the root on the left; vertical trees, which are turned a
  quarter, with their labels set on their side read in a level frame; slanted trees, traced
  from the skeleton of their line art, with slanted names told from the lines where the two
  are as heavy; trees drawn with forks or fans in place of verticals, and with rounded
  corners; staircases whose nodes stand a few pixels apart.
- Tree content: polytomies, also drawn as fans; support values and node labels, beside a node
  or printed on it; clade names, told from tip names; filled, open and numbered node markers,
  and pie charts on nodes; collapsed clades drawn as wedges or bars; rows of marks for
  character changes along the branches, with their numbers; squares of color marking the
  tips.
- Time trees: stage charts, time axes and range bars, with ages assigned when an axis reads;
  bars that begin at their node's line; dotted guide lines; stage bands and clade boxes
  behind the tree, including ones as dark as ink.
- What stands around a tree: silhouettes, legends, frames, callouts and icons set on
  branches; pictures in full color, which are left out.
- Several trees on one image: each is read and written. Where they are parts of one tree, a
  figure in two columns, they are joined in the viewer.
- Scans: small type, read at twice its size as well; an old print in pale hairlines, read
  again with ink taken lighter when no tree is found.
- Names: labels matched to a list of taxa, with the abbreviations of nomenclature ("sp.",
  "cf.", "gen. et sp. nov.", "nom. dub.") left out of the match; specimen numbers; names set
  apart from their branch ends, beside a drawing of each taxon, paired in order.

`docs/design.md` describes each step and its known gaps.

**When it fails, it says so.** Most figures are read nearly whole and a few hardly at all, so
every reading is judged by what it shows of itself: how many tips the tree has, how many were
named, how many of the tips found are joined to it, and how many rows that look like labels
were left over. A reading that fails one of these begins its quality checks with the warning
`reading-doubtful` and the reason; the viewer shows it above the results. Over the gold
figures the warning marks 6 of the 7 readings that named under 70 percent of their tips and
6 of the 282 that named 90 percent or more.

## OCR accuracy

Give the tool a list of names. Nothing else a person can do improves a reading as much.

The labels of a tree figure are small, often italic, and set against lines. The text reader
(Tesseract.js, reading one row at a time, with no dictionary) returns many of them a letter
or two off. With a list of the names the figure can hold, such a reading is matched to the
entry nearest it and written exactly as the list has it. Without a list the tool can only
compare the reading with every taxon it knows of, and it has to be strict there, because
many taxa have names a letter apart: "Pisanosaurus" and "Isanosaurus", "Asilisaurus" and
"Agilisaurus". A name that was read right must not be turned into its neighbor.

Over the 303 figures with gold trees:

| | Tips named as in the gold tree |
|---|---|
| With the paper's name list | 9,770 of 9,960 (98.1%) |
| With no list | 8,826 of 9,960 (88.6%) |

The tree is the same in both runs. Nearly all of the difference is in making a name of what
was read.

**Where a list comes from.** Whoever has the figure usually knows its field better than a
general list of taxa can: the taxa of the paper's character matrix, the names in its text or
its supplement, the members of the group it treats. The list may hold more names than the
figure shows. Open Paleo, the tool's main user, builds the list for each figure from the
records in its data repository, and no one types it.

**With a list** (`--names`, or the names box in the viewer). Each label is matched to the
nearest entry. Names that no label matched are then paired with the tips left over, where one
fits clearly better than the rest (`leftover-names` in the quality checks, to be checked). A
specimen's number is matched as any name is. A label the list does not explain is offered to
the known taxa at the stricter bar, and a name taken from there is reported
(`known-name-used`).

**Without one.** A reading is kept as read unless it is a known taxon's name, or close to one
and clear of the runner-up, or differs from one only as the reader misreads: its first letter
lost, or letters taken for others that look like them. A species the known taxa do not hold is kept as
read on a genus they do (`species-as-read`). Every tip whose label matched nothing is reported
(`label-unmatched`). Expect to correct about one name in eight by hand, in the viewer.

**What a list does not mend.** A tip the trace did not find, and a label that was not paired
with its branch: those are most of what is still lost with a list, and the viewer is where
they are put right.

**What else helps.**

- Resolution. Letters ten pixels tall or more read well. A figure with smaller type is read at
  twice its size as well, and still reads worse. Render a page at 300 dpi or more before
  cropping a figure from it.
- A region or excluded areas, where the image holds more than the tree (`--crop`,
  `--exclude`).
- A second text reader for the labels the first could not match, in the viewer (see
  *Embedding the viewer*).

`npm run bench:no-names` repeats the measurement above; `bench/README.md` describes it.

## Use

Requires Node 24 or later.

```sh
npm install        # from the repository root or from this folder

# Batch: one image in; Newick, Nexus, a redrawn SVG and the JSON document out, with a QC report on stdout
npm run extract -- extract figure.png --names taxa.txt --out results/ --overlay
# A tree drawn on a colored ground, a wash or a gradient behind the whole drawing: say so, and
# the ground is lifted to white before anything is read. The extractor does not do this by
# itself, since it cannot tell such a ground from colored boxes that belong to the figure.
npm run extract -- extract figure.png --names taxa.txt --out results/ --lift-ground

# Where the image holds several trees, or one drawn in parts, each is written: one to a line
# in the Newick file, one TREE statement each in the Nexus file, the main tree first. They are
# not joined, and the QC report says there are several. They can be joined in the viewer.

# A folder of figures, each with its own name list beside it (figure.txt next to figure.png),
# or a shared names.txt in the folder; one summary line per figure
npm run extract -- extract figures/ --out results/

# Interactive: build the browser bundle and serve the viewer at http://localhost:8787/src/web/
npm run web
```

The viewer page loads Tesseract.js, its core and its language data from `node_modules`, so it
makes no request to any other host.

`--crop x,y,w,h` restricts the analysis to one region of the image (for example to leave out a
time scale or a second panel); results are still reported in full-image coordinates.
`--exclude "x,y,w,h;x,y,w,h"` leaves areas out of the analysis, a legend, a pie chart or a
silhouette beside the tree; each is painted out before the figure is read. The tool also
leaves out, by itself, pictures in full color that stand beside the tree, a photograph or a
shaded drawing: it lists where they were in its notes (`pictures-blanked`) and records them in
the document as `image.foundExclusions`, and `--no-auto-exclude` stops it looking, so that the
areas wanted can be given with `--exclude` alone. `--no-rotation` takes the figure as drawn
where the tool would turn a tree on its side.

`--names` is a text file with one taxon name per line, for example the taxa of the paper's
character matrix; [OCR accuracy](#ocr-accuracy) says why to give one and what happens without.
The known taxa that a label is offered to after the list are those of the Open Paleo data set
(`names/known-taxa.txt`, every genus, species and synonym). `--known-names` substitutes
another list, `--known-clades` does the same for the list of clades that mends the spelling
of clade names, and `--no-known-names` skips that tier.

The viewer runs the same pipeline on a dropped image, in a Web Worker so the page stays
responsive, and draws what it found over the figure.
Scroll to zoom, drag to pan (or use the view controls on the figure), and use *Select region*
beside the extract button to mark where the tree is when the figure holds more than the tree.
*Exclude area* marks things to leave out, a legend, a pie chart or a silhouette beside the tree:
drag a rectangle over each, and click one to take it away. They are painted out before the
figure is read. A picture in full color beside the tree is left out without being asked for:
after an extraction such an area is shown among those left out, in another color and an
unbroken outline, and is taken away with a click like the rest. Extracting again then uses
the areas as they stand and does not look for pictures a second time, so one that was put
back stays in.

Clicking a tip or node on the canvas selects it in the lists and the other way round; labels
are editable in place and the Newick updates. Missed or spurious
elements can be fixed by hand: *Add tip* then click a branch end, *Add node* then drag along the
missing vertical connector (it takes over the branches it crosses), *Move* then drag a tip or
node onto the node it should hang from (the parent it leaves collapses if only one child
remains), or the root of a second tree onto the tip that stands for it in the first, which
joins the two and keeps the tip's name as the clade's, and *Delete* removes the selected tip or node, dissolving a node into its parent. A
piece the trace could not connect stays in the results, drawn in red; the quality check that
names it selects it when clicked, and moving its root onto the right node restores it. Every
edit can be undone and redone (Ctrl+Z and Ctrl+Shift+Z, or the buttons), back to the extraction.
Below the Newick, the traced tree is redrawn clean: root on the left, tips evenly spaced, branch
lengths from the time axis when one was read; unchecking *Draw branch lengths* sets every tip
on one line with each level apart, which is easier to compare with the figure. It updates with every edit, doubles as a check on
the trace, and downloads as SVG, so a figure that went in on its side with silhouettes and bands
comes out as a plain horizontal tree.

## Embedding the viewer

The viewer is a component a page can mount; the standalone page above is a thin wrapper over
the same function. The package ships built JavaScript with type declarations as a tarball
attached to each GitHub release.

```ts
import { mountTreeExtractor } from "@open-paleo/tree-extractor/viewer";
import "@open-paleo/tree-extractor/viewer.css";

const viewer = mountTreeExtractor(document.querySelector("#tool"), {
    workerUrl,                      // URL of the package's ./worker module, built or bundled
    loadTesseract,                  // returns the Tesseract.js module; omit to trace without reading labels
    tesseractPaths: { workerPath, corePath, langPath },
    knownNames,                     // an array of names, or the URL of a text file, one per line
    knownClades,                    // the same, for clade names above the genus
});

viewer.getNewick();                 // the tree with the user's edits, or null
viewer.getDocument();               // the extraction document, or null
viewer.destroy();                   // removes listeners, worker, OCR engine and markup
```

The same viewer is available as a custom element, which mounts when it joins the page and
removes itself when it leaves. Locations are attributes; the Tesseract.js loader and a list of
names are properties, set before or after the element is defined:

```html
<tree-extractor worker-url="/assets/worker.js" known-names-url="/data/taxa.txt" known-clades-url="/data/clades.txt"
    tesseract-worker-path="/assets/tesseract/worker.min.js" tesseract-core-path="/assets/tesseract-core/"
    tesseract-lang-path="/assets/tessdata"></tree-extractor>
```

```ts
import { defineTreeExtractorElement } from "@open-paleo/tree-extractor/element";

defineTreeExtractorElement();           // importing alone defines nothing
document.querySelector("tree-extractor").loadTesseract = loadTesseract;
```

A second OCR engine is optional. Given `loadSecondOcr`, a function that returns an engine, the
viewer shows a checkbox, *Read unmatched labels a second time*; when it is checked, a label
whose first reading matches no name is read again and the second reading kept if it matches
one. `createPaddleOcr` from `@open-paleo/tree-extractor/paddle` makes such an engine from
PaddleOCR's PP-OCRv5 recognition model: it takes the ONNX Runtime module (`onnxruntime-web`
1.31.1 is what the tests ran against), the model's location or bytes, and its dictionary as
text, one character to a line. On the custom element the loader is the `loadSecondOcr`
property, set before the element joins the page. The runtime's WebAssembly binary and the model come to about
11 MB compressed, fetched on the first run that uses them.

The viewer requests nothing the host did not name. Tesseract.js loads three things of its own,
and a host that allows no third-party requests serves them itself and passes their locations:
the worker script (`tesseract.js` 6.0.1, `dist/worker.min.js`), the core (`tesseract.js-core`
6.1.2, the whole package directory) and the English language data (`@tesseract.js-data/eng`
1.0.0, the `4.0.0_best_int` directory). Those are the versions the tests here run against.
`sharp` is an optional peer, needed only by the command line, so installing the package for
the viewer does not bring it in.

Everything the viewer adds sits inside the element it is given, which gets the class
`tree-extractor`; ids carry a `te-` prefix. Its stylesheet has no rule outside that class and
takes its colors, fonts and corner radius from custom properties the host may set:
`--te-background`, `--te-surface`, `--te-ink`, `--te-muted`, `--te-line`, `--te-accent`,
`--te-accent-soft`, `--te-on-accent`, `--te-caution`, `--te-danger`, `--te-font-sans`,
`--te-font-mono`, `--te-font-size`, `--te-radius` and `--te-canvas-height`. No text is smaller
than 14 px. The fallbacks follow the page's
`color-scheme`. The controls form a bar across the top with the figure and the results side by side below;
under 760 px of its own width the viewer becomes one column, down to 320 px.

Controls are labeled and reachable from the keyboard: an entry in the tip or node list selects
on focus, Delete, Undo and Redo are buttons and keys, and *Move the selection under* moves the
selected tip or node to a node chosen from a list; for the root of a tree the list begins
with the tips of the other trees, to join it in the place of one. Adding a tip or a node needs a pointer. The
browser test checks the page with axe at WCAG 2.2 AA in light and dark.

## Scope

Trees drawn with straight branches: rectangular, with the root at the left, bottom or top,
slanted, and drawn with forks, fans or rounded corners. Tip labels, support values at nodes,
polytomies, collapsed clades drawn as wedges or bars. When a time axis with readable numbers
is found, nodes and tips get ages and the Newick carries branch lengths in the axis's units; a
phylogram with no readable axis, told by its tips not lining up, gets its branch lengths in
pixels.

Not yet, or not well:

- Circular trees.
- A tree with the root on the right.
- One tree drawn over several images, a figure continued on the next page: each image is a
  reading of its own, and nothing joins them.
- Labels that are PDF text laid over a picture are not in the picture: render the page with
  its text and crop to the figure.
- Small type, with letters under about ten pixels tall: read at twice its size as well, and
  still the weakest class.
- Level lettering as heavy as the branches and set against them.
- Node lines drawn a pixel or two apart, and names with a drawing of the specimen set
  against them.
- Names, when no list is given: see [OCR accuracy](#ocr-accuracy).

## Development

```sh
npm test                 # unit tests (node:test)
npm run test:web         # drives the built viewer in headless Chromium through an editing session
npm run bench            # benchmark against gold trees; see bench/README.md for supplying images
npm run bench:strict     # the same, failing when a case expected identical is not
npm run bench:holdout    # the gold sample: 278 more figures with gold trees
npm run bench:causes     # after the two above: lost names by the step that lost them
npm run bench:no-names   # both again with the name lists withheld, and the same tally
npm run bench:census     # the corpus census, from a checkout named corpus beside this repository
npm run bench:generate   # render synthetic figures in several styles for the benchmark
npm run lint             # eslint, same style as the other Open Paleo repositories
npm run typecheck
npm run spellcheck
```

The benchmark commands spread their cases over several processes, one fewer than the
machine has cores and eight at most; `-- --jobs=N` sets the number, and `-- --only=text` keeps
the cases whose names hold that text.

Any change under `src/core` must leave `npm run bench:strict` green; the cases it must keep
identical are listed in `bench/expectations.json`.

A release is a version tag: pushing `tree-extractor-v1.2.3` with that version in `package.json`
and its entry in `CHANGELOG.md` runs the checks, attaches the packed tarball to a GitHub
release, and notifies `open-paleo/web`, which pins the tarball by URL and hash. Releases up to
0.7.2 were tagged `v1.2.3`, before this tool shared its repository with others.

Code style follows the Open Paleo conventions (Allman braces, four-space indent, `type` over
`interface`, no abbreviated names, JSDoc on everything exported).

## License

MIT. Tesseract.js is Apache-2.0; sharp (used only by the command line for image decoding) is
Apache-2.0. The optional second OCR engine runs on ONNX Runtime (MIT) with PaddleOCR's PP-OCRv5
recognition model (Apache-2.0, published by PaddlePaddle); neither ships with this package, and
a host that serves the model keeps the Apache-2.0 text with it.
