# Changelog

## Unreleased

- A tip's name is read where a clade's name set beside it, level with the gap between
  two tips, made one row two lines deep of the two.
- Two pie charts that overlap on a slant are read as two nodes, the second a child of
  the first, and no longer as one node with the children of both.
- The `reading-doubtful` warning no longer counts branch ends with no label against a
  reading when it weighs the rows of text left without a tip, as long as the paper's
  list is given and half the tips or more are named. Over the gold figures it marks 2
  of the 282 readings that named 90 percent or more of their tips, down from 6.
## 0.26.0 (2026-12-10)

- Three more tips with no name are dropped at framed range boxes and drawings: the
  unnamed tip at a box's far wall where the name's tip was made inside the box, the
  second line of a two-line name read again by itself, and a small map or silhouette on
  a node's line read as a row.
- The long, thick bar of a tip's range near the figure's edge is no longer taken for
  the time axis, and the tips beside it are no longer dropped as tips on the axis.
- The two lines of a framed range box no longer end in two tips: where a named tip and a
  tip read as nothing end together with the box's far wall between them, the second is
  dropped.
- A name beside a node's line gets its tip where the mark of its range is a framed box
  with a pale fill and a symbol inside it, and the name's row took in the box.
- The top and the bottom of a large open circle that marks a node are no longer traced
  as short branches, which took the name beside the circle.
- A tip with a name of its own that ends over or under the line read as the time axis,
  clear of it, is no longer dropped as a tip on the axis.
- A node drawn as an open ring is read where its stem is an upright that ends against
  the ring's side: the line of the node before, run down to the ring of a clade inside it.
- The middle name of three on a node gets its tip where its row took in the disc on the
  node and the stub after it, and the row then begins after the stub.
- A named tip that hangs on nothing is joined to the named tip of the next row where
  pieces of one upright stand between the two: the node of a pair whose pale line came
  out broken (`loose-sister-tips-joined`).
- The disc of a node is found where a branch crosses it, where it carries a number in
  white, and where the row above took in the arm that leads to it. It must be black, and
  the step is left out where the lines are a third as thick as the type is tall or more.
- Two names with the disc of their node midway between them, before both, share a node
  where the disc's arms are too thin and pale to follow (`disc-tips-recovered`).
- The middle name of three on a node, level with the stem that comes to the node, gets a
  tip where the stem's ink runs on past the node's line (`middle-tips-recovered`).
- A name at one end of a short upright gets its tip where the branch that comes to the
  upright's other end stops a glyph short of it, at a support value printed in the corner.
- A branch with a clade's name printed under its last stretch is no longer cut short at
  that name where the first pass over the text took it and the tip's name after the
  branch's end for one row two lines tall: the branch is left whole where all the
  lettering it passes in the row lies on one side of it.
- Benchmark: one more gold figure is read with `lift_ground`, four of its names standing
  on a dark purple clade box and being lost without it.
- Trees drawn with rounded corners: two names on a bracket the size of a letter get their
  tips and a node of their own, a name at the rounded end of a node's line gets a tip of
  that node, and an elbow that leads on to a node found at the next elbow gets its tip
  too.
- Time trees with the age of each node printed beside it: a name whose first letters stand
  under the end of an age is joined to them and read without the age, where the two had
  been a row of the age and two letters and a row of the rest; and a row that took in an
  age printed between the arms of a pair of tips is cut at the upper tip all the same, so
  that tip keeps its name.
- With a name list, a label that goes on after a wide gap on its own level is read with
  the row after it when the two together are a listed name: a name, a dash and a region,
  or the second word of a name set apart from the first.
- Names centered in a column, the short ones beginning far from their tips: a tip still
  without a name takes the free row on its own level, up to fifteen glyphs on, when the
  row stands in the column of the names, most tips hold a name already, and the tip does
  not end short of a line the named tips share.
- Benchmark: the region of `lockwood2021a_fig23` stopped short of its six lowest labels;
  it is widened, with the other panels' part of it excluded.

## 0.25.0 (2026-12-08)

- Time trees whose tips' ranges are thick solid bars: the node of two sister tips, shorter
  than the bars let an upright be, is found where it stands against a bar's end and past it
  by its own breadth; and the step between two successive node lines is found where the
  lines stand so close that their boxes touch.
- Two node lines side by side, a hairline apart: the upper one runs on to the step at its
  foot and is no longer cut at the lower one's top, so the line before can step into it;
  the step between two lines that touch is looked for in ink with no gap closed, and none
  is made between two lines with a third standing between them.
- A node line shorter than the shortest upright is found where it stands against its
  parent's line and reaches below it; and a range bar that turns the corner of a node's
  line is no longer taken for the rule of a stage chart and removed.
- A name read with a word of one or two characters after it, as a drawing set after a
  specimen's number reads, matches when the rest of the read is the name exactly, spaces
  aside.
- Tips marked with a square of color: a square whose dashed outline lies over its corners
  is read as a marker too; and a branch that ends at a marker ends there, joined to no
  piece of line past the name and reaching no upright across it.
- Fewer than four dashes are drawn as a solid branch where they run from the tree to a
  small shape filled with color, as to a solid bar: the square that marks a tip.
- A dotted line ruled across the figure is erased between the branches that cross it too:
  a stretch of five dots or more in line with the erased line, at its spacing and of its
  dots' size, had been left and read as a node's line.
- Where one row of text ran from a number by a node over the upright of a pair of tips to
  their names, on lines thick for the type: the upright is kept though it stands inside
  the row, when it is taller than the letters and turns a corner into a branch at each
  end; a name is glued to the upright that stands within its row's first three glyphs,
  where a stem runs to it from the one before the row; and the row is then cut back to the
  end of that tip's branch. A branch whose end was carried a few pixels past the corner it leaves is read
  from that corner and not from a line that runs on past it.
- Four faults on a tree with lines thick for its type, all on one figure. A second tip
  recovered at the corner of another tip's branch is paired with the tip whose branch
  begins at that corner, and not with one a row below whose branch passes under it. With
  the paper's list, a word of m's or w's read before a name, the end of the thick branch, is
  set aside in matching, and a two-letter name read with a small L for its i is matched. A
  nameless tip beside a row of two letters is paired with it where the list holds a name
  that short. A short tip whose row read as strokes only is dropped.
- Two nodes drawn one above the other in one column stay two where the branches at their
  facing ends are not among the lines found: a branch a letter or two long is clipped
  away by the margin of its own name, or goes with the name's lettering, and the two
  uprights were joined into one node holding the tips of both. The corner each upright
  turns is now also looked for in the ink itself, for lines four pixels thick or more. A
  stem a glyph or two long between two such uprights is kept whatever row of text it lies
  in.
- Slanted trees with bold names set against the ends of their branches: where half the
  tips and more end on one line, a branch that runs on past it and forks in the letters is
  ended at the line, and the letters past it are no longer painted out as line art; and
  the fat strokes of letters inside a slanted row are no tip markers, so a tip is not
  moved into its name.
- Slanted trees drawn without a root stub: where the ends stand in one column or one row,
  the tips' side is taken level or upright when the corner is looked for; measured from the
  middle of the tree it leaned as much as 45 degrees, and the last tip was taken for the
  root.

## 0.24.0 (2026-12-04)

- A row of text that took in a support value, its tip's node and the tip's branch is cut
  back to the name (`rows-cut-at-branches`): the tip stood inside the row that names it and
  was paired with nothing. A branch that begins on a node's line is also kept where a disc
  on the node stands between the two, and where the row before it ends at the far side of
  a line made broad by such a disc.
- A node drawn as an open ring is read (`ring-nodes-read`): where a stem ends on the ring
  and a branch leaves its top and another its bottom, each through a few pixels of
  upright, a line is set through the ring. The stem had ended as a tip and the two branches
  hung from nothing.
- A row of text that began with the solid bar of its tip's range, a bar as dark as ink and
  as tall as a letter set against the name, is cut back to its letters
  (`rows-cut-past-bars`): the tip at the bar's far side stood inside the row, and the
  name went to no tip.
- A node with one branch and one tip on a bar that begins at its line is made again. It had
  been left with a single child and dissolved, and the name beside its line had no node to
  hang from.
- README: a section on OCR accuracy, which says to give the tool a name list and what the
  difference is (9,689 of 9,960 names with the paper's list, 8,754 without); what the tool
  handles and what it does not brought up to date; the census run again.
- Without a name list, a read below the bar for the known taxa is still taken for a known
  name in two cases where the way it differs is how the engine misreads: the read begins
  with a small letter and is the name without its capital, or it differs from the name
  only in letters the engine takes for one another (l and i, n and u, "rn" and m). A name
  read right that is a letter from another taxon's is left as read, as before.
- Benchmark: a tip's name is taken as the gold tree's when the two have the same letters
  and digits and differ in spaces or punctuation alone ("IGM 100 44" for "IGM 100/44"),
  and each such name is printed. A reading that was right had counted as missing in the
  table of cases, though not in the tally by cause. With name lists nothing changes;
  without them 158 names and eight identical figures are no longer turned down.
- Without a name list, a tip whose genus the known taxa hold and whose species they do not
  keeps its species as read also where more is printed after the species: a region, a note
  in brackets or a specimen's number, which stays as read too. Such tips had been written
  as the genus alone, several species of one genus alike.
- Benchmark: `npm run bench:no-names` reads every case with its name list withheld and
  tallies the result by cause, beside the regular run. At 0.23.0 the gold figures name
  9,689 of 9,960 tips with their lists and 8,651 without.

## 0.23.0 (2026-12-02)

- A row of text that took in a support value, a node's line, the stub of a tip and the
  tip's name is parted at the stub also where the row begins farther left, with the end of
  the parent node's value and that node's line in it. The value is measured from the last
  upright before it; such a row had been left whole, and the stub in it was lettering that
  no branch could be.
- A short tip's branch between two names is kept where the type is large. Each row of
  text clips branches for a letter's height past its letters, and a clade's name left of a
  node together with the tip's name right of it covered a branch a letter and a half long
  from end to end. A row's margin no longer clips a branch that begins in it on a node's
  line.
- A specimen number read with a letter wrong is matched to the paper's list. A reading all
  in capitals is a collapsed clade's name and is kept as printed unless the list has it
  exactly; "AQODF 836" for AODF 836 and "ISIR306 C" for ISIR306c were taken for such names
  and left unmatched. Capitals with a digit among them are now matched as any name is.
- A tip whose range bar begins at its node's line is read in four more cases
  (`stub-tips-recovered`): the bar is a strong color as pale as paper by its luminance,
  orange or yellow; the node's line ends on the bar's upper or lower part, short of the
  name's middle, or the bar hangs on a second upright a few pixels right of it; the name
  begins closer after the bar than the gaps passed within a mark; and both children of a
  node are such bars, so that the node had no branch and its stem ended as a tip with no
  name.
- Two trees of a reading can be joined in the viewer. In *Move*, the root of one tree
  dropped on a tip of another takes the tip's place, and the tip's name becomes the
  clade's: a tree drawn in two columns, where one column ends in a branch named for the
  clade the other begins with. *Move the selection under* lists those tips first for the
  root of a tree. The root of the main tree can now be moved into another tree; it had
  been refused, and on a figure in two columns the main tree is often the one to move.
- The viewer's Newick box shows every tree of a reading, one to a line, as the Newick
  file has them.
- Benchmark: a case may name the tip its second tree is joined at (`join_at`), and is then
  scored as one tree, read as a person reads such a figure with the tool. Cau 2018 fig. 3,
  one tree in two columns, is the first: 128 of 131 names in one tree, where the larger
  column alone had 66.
- Tips marked with a square of color are read: a small filled square with a thin outline
  at the end of each branch, with the tip's name beginning a few pixels after it, is
  redrawn as the end of the branch (`square-markers-read` in the QC list). The outline had
  been traced as four lines and its corners taken for tips.
- A short tip whose name is a number is kept when the number is a name of the paper's
  list: the tips of a tree of specimens are catalog numbers. It had been dropped as a
  support value that a fragment of a branch took for its label.

## 0.22.0 (2026-12-01)

- A figure drawn in hairlines too pale to count as ink, an old print scanned, is read:
  when a reading finds no tree at all the figure is read again with ink taken up to
  luminance 230, and that reading is kept when it places its tips (`pale-ink-read` in the
  QC list).
- On a slanted tree, a tip whose branch broke off short of the tip line is set at the
  start of the name its branch points at, when no tip has that name
  (`tip-carried-to-name`); it had been dropped. A tip may also stand anywhere in the
  height of its slanted name, not only in the lower part.
- Slanted names whose letters are as thick as the drawing's lines, small type from an old
  scan or bold type, are read. They had passed for line art: no row was found where they
  stood, the reading erased them from its crops, and the trace ran on from each tip along
  its name. In the level frame of the labels they are told from line art again, kept for
  the reading, and the tree is traced once more without them (`slanted-retraced` in the QC
  list).
- A tree with its character changes drawn on it is read: rows of small circles, open and
  solid, along every branch, with a number over and under each. The numbers, far smaller
  than the figure's type, are erased (`tiny-lettering-erased` in the QC list) and the
  circles taken off the branches (`branch-marks-removed`). On such a figure a node's line
  may bend into each child through a shoulder up to four letter heights long, and a node
  that is all shoulder, with no straight piece, is given a line.
- Slanted tip labels that stand several letters apart are all found: the rows in the
  slanted frame are taken for far apart, one to a tip. They had been taken for one row in
  pieces, the letter height raised, and the lower names lost.
- Names written over the tips of an upward tree in stacked letters, each letter upright and
  one under another, are read (`stacked-names-paired` in the QC list): the letters are
  found as a column in a frame turned back and set side by side for the reader.
  `TextLine.stack` holds the letters' boxes.
- Names printed level over the tips of a tree drawn upward are read (`level-names-paired`
  in the QC list): after the figure is turned they stand on their side at the branch
  ends, and are found again in a frame turned back. A name in several lines is read line
  by line; `TextLine.lines` holds the lines' boxes.
- Shaded pictures in color with no frame, set by each tip, are left out
  (`renders-blanked`): three or more of one size.
- A branch drawn as a solid bar is read where it leaves the end of the first of several
  node lines a few pixels apart, held as one broad vertical at that stage, and a name
  follows the bar.
- A name printed light on a dark label is read (`dark-labels-turned` in the QC list): a
  solid dark box a few letters tall with its lettering left white is turned dark on light
  before the text is found.
- A label that is a name of the paper's list with a note in brackets after it is matched
  to that name.
- `duplicate-name` is reported only for two tips of one tree: a figure of two trees over
  the same taxa has each name once in each.
- A node of three branches or more is taken apart where a second upright a few pixels
  right of its own holds some of them (`ladder-nodes-split` in the QC list): on a ladder
  of nodes drawn close together a pair came out as part of a polytomy.
- A tree whose root line is the frame of the figure is read (`edge-root-read` in the QC
  list): where the tree's stem and one other branch both leave a line of ink on the
  image's left edge, that stretch of the line is the root.
- A branch that runs through a line of another piece of the drawing, the frame of a chart
  beside the tree, keeps the tip at its end, where the tip has a name beside it.
## 0.21.0 (2026-11-30)

- The second tip of a node too short to trace is read (`sister-stub-tips-recovered` in the
  QC list): a name with no tip under or over a named tip's name, where a short upright
  joins the two rows' heights and a stub leaves it toward each name.
- A tip is no longer dropped as the end of a time axis where it ends on the column most
  tips end on and has a row of its own: a long branch crossed by several others was
  taken for an axis, and the two tips of the node at its end were dropped.
- On a ladder of nodes a few pixels apart, the stem from one node to the next is no longer
  taken into the row of the name printed after it: a row is cut back to a line of the
  tree that crosses it near its start, where a stem runs to that line from the end of
  another. The name went to the end of the stem, at the wrong node.
- A tip that ends on the line of its own sister node, a connector's length from its
  parent, is that node's stem read twice, and is handed to the node.
- A name beside a node's line gets its tip also where the line stands inside the row's
  first two letters' width.
- A row of four letters or more that reads as nothing is read once more with a wider
  margin; a short name cropped close on a colored ground gave the reader no line to find.
- A name beside a node's line with a hollow box between, the range of a tip drawn as an
  outline, gets a tip as one with a solid mark does.
- A branch drawn as nothing but a thick solid bar is read where the bar is one piece of
  ink with its node's line: the line may stand in the bar's own first columns.
- In a nest of dashed ghost lineages, three kept lines each way or more, the pieces left
  dashed are joined by where they are: ink of the nest and small pieces within its box,
  along rows and columns across a gap of a dash and a quarter. The stems one dash long at
  the base of such a nest are read, and its tips join the tree in the right order.
- The stub that joins a tip's dot to the pie of its node is cleared with the dot when the
  dot's branch is redrawn: a piece of it left before the name was read into the name's
  row, and the tip had no name.
- A tip whose marker is drawn on the pie of its node, with its name beside the pie and no
  branch, is read: a small outlined box of the pie's own color inside the pie is met as
  a tip's dot is.
- Faster, with the same readings: the step that lifts gray bands no longer estimates the
  background of a figure that cannot have bands, and the background estimate costs one
  pass per line whatever its radius. About a fifth off the time of a reading.
- The survey for boxes and pies makes its first masks once for its two passes; the step
  is about a seventh faster, with the same readings.
- The time each step takes can be measured: `stepTimings` in the options adds it up by
  step, and `--steps` on the benchmark prints it for every case. The stage timings left
  out the nine image steps that run first.
- A small tree whose names stand far apart is no longer read with letters several times
  too tall, which made every branch shorter than a letter's stroke: where the printed type
  height is a quarter or less of what the text pass found, on a figure that is not
  slanted, the pass is run again with the rows taken as far apart.
- A name beside a node's line with only the mark of its range between, a dash and a
  small bar too short to trace as a branch, gets a tip (`stub-tips-recovered` in the QC
  list). Where the mark leaves a short second upright that runs on to a sister, the two
  share a new node.
- A branch drawn in dashes as small as dots is no longer erased as a dotted guide line: a
  run of marks longer than they are thick, from a line of the tree to the bar of a tip, is
  kept, also where a rule of the time scale crosses it.
- Lineages drawn as outlined bars, filled where there are fossils and white where there
  are none, are read once each (`outlined-bars-read` in the QC list): on a figure with
  ten such bars or more, half of them five times as long as broad, each is redrawn as a
  line along its middle. The two long sides of a bar were read as two branches.

## 0.20.0 (2026-11-29)

- Names set in bold colored type in rows so close that letters run together are read from
  their first letter: a piece of ink taller than a row, mostly white and no broader than
  two letters is lettering, where it was taken for what is left of a range bar and the
  row begun after it. A row is joined across such a piece, and run back over one.
- A tip is carried through a shaded bar to the name past it, as through a bar of one
  color: a bar that fades from white to black and back is followed by its gradual change,
  and may begin a little past the branch's end.
- A nest of dashed lines that meet one another at corners, the ghost lineages at the base
  of a time tree, is drawn solid in both directions. A dashed line is kept when each end
  meets ink and one of them stops at a kept dashed line running the other way; the
  dashed rules of a time scale cross such a line and are left.
- A polytomy drawn as one fan of slanted risers, each to a level branch, is read as one
  node: the branch that arrives gives the point, and each branch that begins at the end
  of ink running straight from it is a child, four or more of them. Fans of two or three
  were read already, and one whose steep risers come out as a single leaning upright.
- On a slanted tree, a row of white dots set on the nodes of a thick backbone is a row of
  nodes: rings that share a point are cut at the arc with no branch, where they were
  contracted one into the next and every other node was lost.
- Two lines of a fan that run together as one stroke for a way are moved back to the
  fan's node from up to five line thicknesses off, where the stretch between is broader
  than the branch. A tip with no name exactly two glyphs behind the tip line is dropped
  as those further behind are.
- A name that a rule runs through, a line of a time grid or the side of a frame, is one
  name: two pieces of a row join across a gap a letter wider than a word's when a column
  in the gap is ink for nine tenths of the image's height and a letter touches it on each
  side.
- A branch that turns level a few pixels off a pie's rim, and so lies along the ring that
  is sampled, is met on pies of the usual size as on small ones. An outlined bar three
  times as long as it is thick is a tip's bar, where four times was asked.
- A band of slanted hatching ruled across a tree, with its frame, is taken out before
  anything is measured (`hatched-band-erased` in the QC list): eight or more thin strokes of
  one slant, evenly spaced, that end on the sides of one rectangle. A branch that crosses
  a stroke is kept, and a pale bar a stroke was ruled over gets its color back.
- On a figure with pies, the outlined bar of a tip's range is read as its branch: it is
  redrawn as a line along its middle. Such bars were lines or no lines by how thick the
  figure's other ink happened to be.
- Two pies set one over the other, touching, are drawn as one upright, with a nearby line
  from either turned into it; a branch that leaves level from a pie's far shoulder leaves
  from the node's own upright.
- A pie run together with bars, the pale bar of its node's age or the bars of tips, is
  found by its rim: a point inside solid ink with dark ink at the pies' radius on three
  quarters of the compass. A strip too thin to hold a pie is no clump of pies, whatever a
  hatched band puts around it.
- A branch that leaves a pie by a stub of a few pixels and turns level under the outer ring
  is met. Two pies that touch and have a branch drawn round a corner between them are
  joined by the branch alone.
- A tip whose dot stands against the pie of its node, with no line between or a stub of a
  few pixels, is read: the dot is met as a small round piece of ink that runs into the
  pie's, and its branch is drawn from the node to the dot's far edge. The last digit of a
  support value beside a pie, with white between, is no dot.
- Small pies on a pale gray ground are found: bands of light gray down a figure were
  solid ink to the search, and a pie on one was no piece of its own. A piece of a pie's
  size that fails the tests of a disc by its shape is taken by its outline, and a branch
  that grazes a small pie's edge is met.
- The tracer keeps an upright as short as the shortest the pie step drew at a node. Where
  pale bars along the branches make each branch a tall box, uprights under one and a half
  such boxes were dropped, and with them the nodes of sister tips a row apart.
- Among overlapping pies: a pie the squares place a quarter of a radius off is put where
  its outline is; a pie drawn over two others is found by its whole outline; a line met
  on two overlapping pies is the branch of the one it leaves nearer the middle of; and
  on such a pair a branch that runs level from a pie's foot is read as level.
- Pies that overlap by a third or more, in a chain, are found by their outlines: a middle
  is a point with dark ink at the figure's pie radius around most of the compass. Where a
  square was fitted around each middle it ran on into the next pie, and a chain down a
  slope was not looked at for filling too little of its square.
- Where two pies overlap, the outline of one is no longer taken for lines that meet the
  other: a line met inside the neighboring pie is kept only when it comes out of the
  neighbor's far side or goes on clear of it. The two edges of a tip's square set hard
  against a pie are one branch, and an upright is drawn from where its line met the rim.
- A pie on a node is met by a branch that leaves along its edge, level from its top or its
  foot, and by a stub that ends at once in the tip's own dot. Neither showed as a line at
  the rim, and a pie met so by its branches was taken for a disc on its stem alone.

## 0.19.1 (2026-11-27)

- On a tree drawn in thick lines a solid dot on a node is taken from a line and a third
  broad, and the stubs of the node's line either side of it, shorter than a letter and
  set off by the dot's white rim, are followed from the dot and read as line.
- A range drawn as a hollow box at the tip, on the end of its branch or straight on its
  node's line, is read as one branch. Boxes one under another have their ends in a column,
  which read as a node, and neighboring tips came out as sisters.
- A row of round marks strung on a branch, open or solid, touching or overlapping and drawn
  larger than the lettering, is taken as marks and the branch drawn through it: such a
  row was a row of lettering, and the branch had a hole as long as the row.
- A plain open circle on a node is taken as a ring down to nine tenths of a letter's
  height, when it is as broad as it is tall to a pixel and as full as a circle is.

## 0.19.0 (2026-11-27)

- `--lift-ground`, and `liftColoredGround` in the options of `extractTree`: the person says
  the tree is drawn on a colored ground, a wash or a gradient behind the whole drawing,
  and it is lifted to white before anything is read. Off unless asked: no measure of the
  image tells such a ground from the colored boxes and bands other figures read well with.
  A benchmark case may set `lift_ground`.
- A tip is made for a label beside the end of an upright also where the label's row begins
  with a support value left of the upright: with a stub no longer than a letter, the
  value, the corner, the stub and the name are one row.
- In the viewer, a quality check about one tip or node is a list item holding a button, not
  a list item with a button's role: a list may hold only list items, and the old form
  failed the accessibility check wherever a reading had such a check.
- A piece right of the tree's tips whose own tips have labels is kept as a tree, not dropped
  as decoration: of a tree drawn in two columns, the right one went whenever the left was
  the larger.
- `reading-doubtful` does not count the tips of a second tree that stands in a part of the
  image of its own as tips the tree is missing.
- The benchmark prints, for each figure, the names read over the whole figure and the
  number of trees, beside the score of the one tree scored.
- A row of text is parted where a support value, a node's upright, the tip's stub and the
  tip's name stand in one row: the value printed left of a short node, level with its lower
  tip, made the stub lettering and the tip was not made.
- A figure of small type is read enlarged as well unless the reading as it stands placed
  nearly all the names of the paper's list, not only nearly all of its own tips; and the
  enlarged reading replaces a sound one for a twentieth more names.
- Every tree of a reading is written, not the largest alone: one to a line in the Newick
  file and one `TREE` statement each in the Nexus file, the main tree first. A piece apart
  from the main tree is a tree when a label was read at four of its tips and at half of
  them. `formatDocumentTreesAsNewick`, `collectTreeTaxa` and `findTreeRoots` are exported,
  and `formatNexus` takes several trees.
- A reading with several trees says so (`several-trees`), and whether each stands in a part
  of the image of its own or some may be pieces of one tree. The trees are not joined.
- Two tips that claim one name are settled within their own tree: a second tree on the
  image that repeats the first's taxa no longer takes names from it.
- The benchmark scores the tree of a reading that shares most names with the gold tree.

## 0.18.0 (2026-11-27)

- A name is numbered in the Newick only for the other tips of its own tree that carry it.
  Tips of a piece left apart, such as a second tree on the image, were counted too, and
  names in the tree written came out numbered for twins that were not in it.
- A solid dot on a node is taken down to eight tenths of a letter's height, and the lines
  that stop a few pixels short of such a dot are carried in to it.
- An upright cut by a clade's name is joined where the name stands in a strip cleared of
  line for up to half the letters' height and a little, when the name lies well across the
  line and both pieces stop clear of its letters.
- Names in bold type of middling size are read: where the figure's pieces of ink are well
  taller than the letters the first text pass found, the pass starts from their height.
  Every stroke of such type is longer than the pass allowed a letter, and the names were
  taken for line art.
- Line thickness is measured across the uprights where the usual estimate, from runs of
  ink down the columns, comes out several letters tall: a tree of a few tips on long
  uprights with short stubs has little level line to measure by.
## 0.17.0 (2026-11-26)

- Names set at a slant are found where the figure's letter height is far off: where too
  few pairs of letters are found to measure the slant by, it is measured again with the
  height of the pieces of ink in the label zone itself. Norman 2020 fig. 41, an upward
  tree with slanted names whose letters of 16 pixels were taken for 81, goes from none of
  its 18 names to 11.
- A tree whose rows of names stand far apart is read. The spacing of the rows sets a floor
  under the letter height, for thin type that breaks into pieces; with rows five letter
  heights apart the floor was twice the letters' height and the names were dropped as
  too small for rows. The floor is now kept only where most of the letters still stand
  in rows with it, on a figure that is not slanted. Paulina-Carabajal 2019 goes from 1 of
  12 names to 11.
- A tree drawn upward in thick colored lines is turned: the step that judges a figure's
  orientation takes colored ink for lines up to the thickness the colored ink itself has,
  as the masks do, where before only thin colored strokes counted. Meso 2024 fig. 5 was
  read as drawn and named none of its 23 tips; it names all of them.
- The upright strokes of a name printed large and bold are left out of the lines
  (`bold-strokes-dropped`): short verticals near twice as broad as the drawing's lines,
  two or more standing on one line and reaching one height. A stroke of such a name beside
  a node was taken for the node's stem. Cau 2015 goes from 64 of 121 names to 121 and is
  identical to its gold tree.
- Gold sample 8: twenty cases drawn at random from census 2, 848 tips.
- Small pies on nodes are found: where a figure has no pies of the usual size, discs are
  looked for again with a smaller square. On a ladder of nodes a few pixels apart such a
  pie lies over its neighbors' uprights too; the upright nearest its middle is its own,
  and the others are drawn straight through. Zhang 2024 goes from 39 of 56 names to 42,
  and from 25 to 31 correct splits.
- A pie with a plain bar across it, for the uncertainty of its node's age, is found: level
  strips of one color with no outline are left out where discs are looked for, and taken
  out of a figure with pies. A line that crosses such a bar is drawn dark in the bar's
  color, and is kept and made black. Sallam 2018 goes from 2 of 20 names to 7.
- Pie charts set on the nodes of a tree of ancestral ranges are read (`node-pies-read`):
  each pie is taken out and the lines that met its rim are joined where the node is, as a
  lettered box on a node is. Pies that touch or overlap are taken apart into discs and
  joined where they touch. A figure is one with pies when five or more of its discs are met
  as a node is, by an upright through them or a stem and two branches, and those are half
  of the discs that lines meet; dots drawn on a branch and round pictures are left alone.
  Fanti 2015 fig. 22 goes from 12 of 29 names to 22, and Poole 2022 fig. 9 from 35 of 68
  to 51.
- Four gold cases picked for pie charts on nodes: fanti2015a_fig22, sallam2018a_fig3,
  poole2022a_fig9 and zhang2024a_fig7.

## 0.16.0 (2026-11-26)

- A flat ground that many branches cut into strips is lifted whole: the small pieces of a
  ground's color that lie against it are counted as part of it, where before only the
  pieces large enough to begin a ground were. Hu 2009, whose nodes all lie in a gray band
  across the plot, goes from 11 of 18 names and 2 of 8 splits to 17 and 12 of 14.
- A node with a support value printed on it is mended where its children leave close
  above and below the number: the stub of upright between a child's corner and the number
  is too short to be a line. With the stem ending at the number's left and a branch
  beginning over it and under it in the column that runs beneath the number, the upright
  is drawn back in. Hwang 2004 goes from 48 of 55 names to 55 and is identical to its
  gold tree.
- A clade collapsed to a plain triangle at the end of its branch is read: the wedge step,
  which took only wedges four times as long as tall, also takes a triangle about as tall
  as long whose height grows in proportion along it. The triangle is taken out and the
  branch ends at its point, where the name printed along the branch is paired with it.
  Brusatte 2014 goes from 46 of 55 names to 53, with all 32 splits.
- A flat ground of muted color behind a clade is lifted to white (`flat-grounds-lifted`): a
  box darker than faint ink is taken to be, which made the whole box count as lettering.
  The pieces the lines cut it into are taken together, and everything in the box is
  redrawn in gray by how much darker than the ground it is. Raven 2023 goes from 34 of 47
  names to 47, with all 44 splits; Rauhut 2019 and Xu 2018 gain a name each. Grounds in
  strong colors, those of a time scale, are left alone.
- A tip is carried through a range bar too pale to be ink to the name at its end
  (`tips-carried-through-bars`): from a branch's end the image is followed for as long as
  the pixels at its height are one color that differs from the rows above and below. A
  row that took such a bar in with its letters is cut back to the letters. Pol 2020 goes
  from 36 of 46 names to 42.
- A tree of ancestral ranges is read: a figure with a lettered box of color on every node
  and a lettered bar on every tip, where the lines stop at the boxes' edges. Before
  anything else reads the image, each node's box is replaced by a junction of the lines
  and bars that meet it, each tip's bar by a branch through it, and the pale bars and
  bands behind the drawing are taken out (`node-boxes-read`). The step acts only where five
  or more compact boxes of one height are met by lines on two sides and the tips are
  lettered too. Vila 2022 goes from 3 of 21 names, in five pieces, to 20 with all 17
  splits.

## 0.15.0 (2026-11-25)

- The strict benchmark fails when a case cannot be run. With the image library missing on
  the build machine every case failed to run and the check passed.
- Nested nodes whose verticals stand a line's width apart are joined by their steps: the
  step is looked for in the fuller ink, where it is too short to be a run of the line ink,
  and across up to one line width between two verticals each as broad as a line.
  Hendrickx 2024 goes from 15 of 27 names to 23; Pol 2020 gains two, Poole 2022 one, and
  Poropat 2014 is identical to its gold tree.
- Fixed: a connector added between two verticals could take the identifier of a segment
  already there, and that segment's node was lost.
- A stem that steps aside into the next node's vertical is followed across a step of up
  to two and a half line widths, where a branch arrives at that stem and none leaves it.
  The limit was three pixels. Hendrickx 2024 goes from 8 of 27 names to 15, with one
  split wrong at a node drawn as an open circle.
- A clade whose stem is broken by a picture set on the branch is joined to the tree
  (`interrupted-branch-joined`): a branch end with no name and a piece with no parent,
  level with each other and under a quarter of the figure apart with no upright between,
  are one branch. Pei 2020 goes from 30 of 37 names to 37.
- A rule of a time scale two pixels broad is erased whole. One of its rows was left when a
  gray pixel of a heading lay in it, and the nodes of the tree standing on that rule were
  joined by it into one upright the height of the figure, which was dropped as a chart
  line. Rotatori 2023 goes from 60 of 73 names to 69.
- A tip on a stub too short to trace, at the end of an upright, is recovered in more cases:
  where the upright's other end leads to a clade and not a tip, where the label's row
  begins on the upright itself, and where the branch stops a letter's height short of the
  tip it leads to. Nine names on seven figures, among them Rotatori 2023 (69 to 72 of 73)
  and Alarcón-Muñoz 2023 (76 to 77 of 77).
- Two tips that claim one name of the list are settled: the tip whose label is nearest the
  name keeps it, and the other is offered the best name that no tip holds, or is left
  unmatched. A name held twice counted as not found, so the tip that was that taxon was
  lost with the one that was not. 16 names on seven figures, among them Turner 2007 (56
  of 58 to 58) and Maidment 2020 (21 of 23 to 23, identical to its gold tree).
- A tip is made where a traced branch ends at a name of the list and none was left
  (`named-tip-recovered`): the branch starts on the vertical of a node of the tree that has
  no child at that height, and the row reads as a name no tip holds.
- The pictures the extractor leaves out by itself are shown and can be put back. The
  document records them (`image.foundExclusions`). The viewer adds them to the areas left
  out after an extraction, in another color, to be clicked away like any other; extracting
  again uses the areas as they stand and does not look a second time. On the command line
  they are listed in the notes, and `--no-auto-exclude` stops the search.
- Pictures in full color set beside a tree, photographs or drawings, are blanked before the
  figure is read (`pictures-blanked`): their texture outnumbered the figure's letters and
  pieces of them passed for a tree larger than the tree (Regalado Fernández 2022, four
  micrographs beside a tree of fourteen tips: no names to 13).
- A hollow range bar that ends at a thick node bar is read: its two lines and the node bar
  were one piece of ink with two lines to a column, and no branch came out of it. Such a
  bar is now found in the ink and drawn as one line before the segments are taken (Zaher
  2011, where a clade of five hung on one: 17 of 24 names to 22).

## 0.14.0 (2026-11-24)

- A range drawn as a hollow bar, two thin lines side by side closed at both ends, is read as
  one branch (`hollow-bars-read`); it was two branches from one short node. And the rules
  of a time scale are erased on a figure whose tree is itself drawn in thin gray lines,
  which a guard had left alone: with gray bands lifted first it is no longer needed.
  Zaher 2011: 10 of 13 scored splits with 1 wrong to 13 of 14 with none.
- Gray bands behind a figure are lifted to white before it is read (`gray-bands-flattened`),
  each pixel set against the ground about it. Where a tree is drawn over the bands of a
  stage chart, the darkest band was ink in patches and the edge between two bands a line
  the length of the figure. Zaher 2011 goes from 3 of 12 scored splits with 5 wrong to 10
  of 13 with 1; Apaldetti 2018 from 5 of 11 names to 11; Voris 2020 from 15 of 18 to 18,
  identical to its gold tree; Gohlich 2006 from 4 wrong splits to none.
- A label that begins with a quotation mark is one row. The mark's two small strokes stand
  high on the line and set the row's center there, so the lowercase letter after the capital
  began a row of its own. A glyph now joins a row that has just begun and whose center
  stands high when it lies within the height of a letter already in it (Averianov 2018,
  fig. 6, now identical to its gold tree; Gasca 2015 as well; Poropat 2014 and 2023 and
  Arbour 2015 gain names).
- At a small fork, the short riser to a tip is the size of a letter and began the text row
  of the tip's name, which then covered the tip's branch. A row is parted after a short,
  sparse piece at its start that ends in a riser and is followed by a stretch of line
  (Averianov 2018, fig. 6: 31 of 35 names to 34).
- A short stretch of a branch drawn in another color than the rest is kept as line where it
  joins two ends of the colored line: where branches are colored by a rate, a stretch in a
  muted color was by itself too short for a line and left a gap (Meso 2024, figs 6 and 7:
  16 of 19 scored splits with one wrong to 18 of 19 with none).

## 0.13.0 (2026-11-24)

- A riser drawn at a slant and cut by a clade's name printed across it is mended. Whether a
  branch stands at the cut is judged by the breadth of the riser's line and not of its
  box, which is as broad as the riser leans (Averianov 2018, fig. 6: 20 of 35 names to 31).
- A band of a saturated color behind the tree, lighter than text ink but dark enough to
  pass for a colored line, is cleared as a ground: it was one block of colored ink and
  every branch on it was lost (Poole 2022, fig. 8, the blue of the Early Jurassic: 49 of 68
  names to 64).
- The rules of a time scale ruled across the plot in thin gray lines are erased before the
  tree is traced (`scale-rules-erased`). Turned on its side, an upward time tree has them
  as uprights the height of the tree, which were nodes with every branch they cross as a
  child. Lamanna 2014 goes from 6 of 21 splits with 4 wrong to 24 of 24 and matches its
  gold tree; Rotatori 2023 gains five names and Pérez-Pueyo 2019 two.
- Collapsed clades drawn as wedges are read as branches (`wedges-flattened`): a solid
  triangle with its point at the node is replaced by a line to its broad end. Three or more
  that open to the right also settle that the root is on the left, and the names set under
  them are paired with their tips (Yu 2018, fig. 4: no names of 18 to 15).
- A name set under its branch, along it, is paired with the tip as one over it is, when it
  reads as a name of the list (Penkalski 2018 and Qiu 2025 gain names).
- A figure with letters under ten pixels tall is read at twice its size as well, when the
  reading as it stands leaves tips unplaced, and the reading that places clearly more tips
  is kept (`figure-enlarged`). Pretto 2018 goes from 1 of 44 names to 39, Dai 2022 fig. 9
  from 80 of 88 to 88, Thompson 2011 fig. 1 from 13 of 16 to 16.
- Labels are taken for slanted only when half the letter pairs agree on the angle, not a
  quarter: small italic type run together gave a false slant, and the frame made for it
  took the labels of most tips (Pretto 2018).
- A benchmark case may give areas to exclude (`exclude` in `case.json`). Pretto 2018's
  region stopped short of fourteen of its labels and is corrected.

## 0.12.0 (2026-11-23)

- Slanted strokes no longer count when the figure's thickest lines are measured: four arrow
  shafts made the shortest vertical longer than a node's own (Carr 2010, Monolophosaurus).
- A text row that is one solid, long, flat piece is a range bar and no row: it was taken as
  its own tip's label, and the name set over it went unpaired (Carr 2010, Cf.
  Alectrosaurus).
- A slanted stroke that ends on a branch no longer takes the branch with it: the shaft of
  an arrow pointing at the tree was joined, step by step, into one level segment as tall as
  the arrow climbs (Carr 2010, where it detached a clade of nine tips).
- A name set over its branch in two lines or more is read whole, and a name over a branch
  is paired with its tip when it begins before the node or ends short of the branch's end,
  provided it reads as a name of the list (Carr 2010, 16 of 25 names to 22).
- You 2009 reads as one tree (14 of 35 names to 34). A solid dot that a branch runs through
  is found by the two caps it leaves over and under the line, and no longer joins the
  lettering. A row of numbers printed along a branch is not given a tip of its own. A figure
  whose names are large while a crowd of small digits holds its median letter height down
  is read reduced. And a tree drawn in two halves, joined by a branch that runs to the
  margin and returns across the page, is joined there (`wrapped-branch-joined`).
- Marks for character changes drawn on a branch no longer cut it (Serrano-Brañas 2016, 6 of
  12 names to 12): a row of solid squares is not taken for a row of text, and a chain of
  open rings joined by short pieces of the branch is taken out of the lettering and the
  branch drawn through it.
- Sen 2025 reads as one tree (21 of 38 names to 31): a stem is joined to the end of its
  run where a digit stands on its corner, and pieces of one run that touch are joined
  where a letter stands at the seam; a vertical cut by a name just under a node's dot is
  mended though the node's stem arrives at the cut; and the soft edge of a cleared gray
  ground goes with it, which had stayed as a hairline down each side.
- A gray ground under part of a tree is cleared: a clade's box with the tree running into it
  was joined by the soft rims of its lines to every line of the figure and never passed for
  a solid area. Gray is now also looked for worn by two pixels, and such a ground is cleared
  by its tone, with the pieces of it shut inside letters (Sen 2025; Hu 2009, 4 of 18 names
  to 11).
- The first text pass lets its measure of the letter height settle, over six rounds at most
  and not three: in large type it stopped short, and the upright strokes of digits were
  taken for lines (Sen 2025, a false upright on nearly every stem).
- A stem that the digits of a support value touch stays whole: the run is as tall there as
  digit and line together and came out as scraps between the digits. Scraps of one run are
  joined where the line art runs unbroken under lettering.
- A vertical cut by two names stacked across it, with a sliver of line between them, is
  mended (Sen 2025, 16 of 38 names to 21 with the three entries above).
- A backbone with clade names printed across it and dots on its nodes holds together in three
  more cases (Sen 2025, 9 of 38 names to 16; Rauhut 2017, Gohlich 2006, Bellardini 2025,
  Wilson 2016 and Tortosa 2014 gain names):
  - a vertical that stops at a name lying across it is carried on to the branch that ends in
    its column just beyond the name, where the short piece of line between the two went with
    the lettering;
  - a branch at a cut end is looked for within the line's breadth, not that of a dot on the
    node, which made the box broad and the node's own stem pass for a branch at the cut;
  - a short stem beside a node's dot is kept: cut from a run as tall as the dot, it looked
    taller than it was long.

## 0.11.0 (2026-11-23)

- A label's row begins after the bar of its range when only a mark or two stand before the
  bar: an arrow or a support value beside the node, or the branch's own stub, had been
  taken into the row across the bar, the row then began before the bar, and the tip was not
  carried through the bar to its label (Dieudonne 2020, three wrong splits to none; Poole
  2022 fig. 6, 62 of 68 names to 68; Foth 2017, two wrong splits to none).
- Range bars drawn in hatching are filled (`hatched-bars-filled`): a row of four or more
  small upright strokes standing close together, or two or three on the end of a line, read
  as "IIII" and stopped the tip where the hatching began (Carr 2010).
- A tip with no label after it takes one set on its branch: a row just above the branch
  that ends about where the branch ends and begins after its node, as labels are set where
  a branch runs to the figure's edge (Carr 2010, 14 of 25 names to 16 with the entry above;
  Selles 2021, Xu 2018 and three others gain names).
- A bar drawn along a stem, for the doubt about a clade's age, is part of the stem: the
  branch that runs into it, or the one made for it, goes on to the vertical of the node
  beyond the bar, past a dot on that node (Pol 2012, 9 of 24 names to 21).
- Thick branches in colors the main colored rule leaves out are read as thick colored
  branches are: where the level and the upright stretches of ink of any color are both
  two to three and a half marker radii thick, that thickness is the figure's colored line
  thickness (Pei 2020, a vivid light green and dark greens 9 pixels thick; 10 of 37 names
  to 30 with the next entry). The strips a tree's branches cut from a tinted panel are not
  taken for light-colored branches.
- A vertical cut by a name printed across it is mended when its piece above the name is
  barely longer than it is broad: the branch at that piece's far end counted as being at
  the cut.
- The `reading-doubtful` warning no longer counts branch ends with no label against a tree
  that names half its tips or more: they are stray marks, not tips whose names were missed
  (Dai 2022 and Muller 2018, warned with 39 of 41 and 30 of 31 names). Over the 195 gold
  figures it marks 17 of the 21 readings under 70 percent and none of the 139 at 90 or more.
- A tip whose branch is nothing but the solid bar of its range, starting at the node, is
  traced: a bar with a node's vertical at its left end, no branch arriving there and no
  segment of its own gets a branch from the vertical to its far end. And a dash or two
  between the tree and such a bar are joined as longer dashed runs are (Tortosa 2014, 22 of
  40 names to 30).
- Branches drawn in dashes are read (`dashed-lines-joined`). Once the figure is turned root
  left, level rows of four or more small strokes, alike in size and evenly spaced, that
  start from or run to the tree are drawn solid. They passed for lettering, and the tips at
  their ends had no branch (Tortosa 2014, 10 of 40 names to 22; Bellardini 2025, 11 of 14
  to 14). Dashes after a name, a doubtful range drawn beside it, are left as they are.
- A tree drawn in a muted color whose every branch ends at a range bar is read. A stroke in
  such a color was dropped when it touched a filled shape anywhere, which was meant for the
  darker edge of a bar; it is dropped now only when it runs along one (Dieudonne 2020).
- In a figure of thin lines, branches in a soft color of middling luminance, a green or a
  blue neither dark nor vivid, are read when they are straight, as thick as the lines,
  joined to the tree and twenty thicknesses long (Dieudonne 2020, 14 of 33 names to 28
  with the change above; Foth 2017 and Funston 2026 gain a name each).
- A solid mark drawn on a branch, a square, a triangle, an oval or a bar that stands for a
  change of character, is taken off the branch and the branch drawn through it. The branch
  was cut at each mark (Senter 2012, 10 of 15 names to 15).
- A column of drawings standing one above the other at the tips is not a vertical line.

## 0.10.0 (2026-11-22)

- A slanted tree drawn without a root stub, two lines meeting at a corner, is rooted at that
  corner (`root-at-corner`). It was rooted at one of its tips, which paired the first two
  tips and lost another (Brusatte 2008, 5 of 8 names to 7, in the right order).
- A nearly level branch of a slanted tree that ends in line with the other tips is a tip's
  branch, not a leader line to a label.
- A figure is also read reduced when its letters are 38 pixels tall or more and at least a
  fiftieth of its shorter side: bold labels of that size on a small tree (Brusatte 2008, two
  figures; Han 2015; Arcucci 2003: 8 of 31 names to 16 between them).
- Fixed: a figure read reduced and also turned on its side gave its image size the wrong way
  round, and no overlay could be drawn on it.
- In a figure with thick colored branches, three more things that lettering on the branches
  did (Cau 2018, 117 of 132 names to 127, and its wrong split gone): the stub of a tip in
  dark ink as thick as the colored lines is no longer cut by a number's row beside it; a
  rough text row that took in a number, a stub and a label is parted at the stub; and two
  level pieces are not joined across a number when a vertical crosses the gap between them.
- Colored and gray branches are followed under black lettering printed on them. In a figure
  with thick colored branches and a number at each node, the numbers lie on the short steps
  between branches and the tree parted at each one (Cau 2018, 43 of 132 names to 117).
  Lettering on a tinted panel is left alone. A branch known for line by its color is also
  no longer cut where it passes through the row of such a number.
- Branches in a light color are read from a line thickness of 6 pixels, not 8.
- A figure with very large type is read. Letters taller than 60 pixels were not taken for
  letters at all; a figure whose letters are 56 pixels tall or more is now read at the size
  that brings them to 28, and the reading is put back in the figure's own coordinates, with
  a note `figure-reduced` (Vickaryous 2002, 0 of 12 names to an exact match).
- A stem with several clade names printed across it stays in one piece. A vertical cut by
  one name was mended already; one cut by two or three was taken for a rule across the
  labels. It is mended now when branches leave its top and bottom pieces (Bajpai 2023, 18 of
  37 names to an exact match).
- Branches drawn in a light color are read where a figure draws its branches in thick color:
  straight strokes in yellow, pink or light green, as thick as the colored lines and joined
  to the tree, were too light to count as ink (Motta 2025, 20 of 29 names to an exact match).
- A ring on a node may be an oval. An upright oval was not taken for a node's ring, not being
  round, and cut the node's vertical in two (Xu 2018, 9 of 19 names to 15).
- A reading that is not to be relied on says so. The quality checks begin with a warning,
  `reading-doubtful`, when the tree has under four tips, when under three quarters of its tips
  match a name (or have a label, where no list was given), when under seven tenths of the
  named tips found are joined to it, or when rows that look like labels and belong to no tip
  outnumber what a sound reading leaves. The viewer shows it as a notice above the results,
  and the command line marks such a figure in a folder's summary. Over the 134 gold figures
  it marked 12 of the 13 readings that named under 70 percent of their tips and 2 of the 99
  that named 90 percent or more; on a further twenty figures it had not been set on, 3 of 4
  and 1 of 13.

## 0.9.0 (2026-11-21)

- A branch is carried under a small colored shape set on it, an icon that says where a clade
  lived, where a line of ink arrives at the shape on both sides (Arbour 2015 fig. 12, 32 of
  41 names to 37, two detached groups joined).
- A clade's box in a color dark enough to be solid in the text ink is painted out as a
  ground: the names printed on it could not be read (Poole 2022, 47 of 68 names to 62).
- A dark gray ground is painted out as a deep-colored one is: a stratigraphic band in gray
  under the line threshold was one block of ink, and the names printed on it had no branch
  to end at (Scannella 2014, 10 of 23 names to 20).
- A tree set in type large for its branches is no longer turned on its side. Tip branches
  shorter than two letter heights were not counted as branches, so only the verticals' ends
  were; where much more of the line art lies in runs one letter height long, the ends are
  counted on those (Zhou 2026, no names to 30 of 34).
- A rectangular tree of hairlines among colored arrows and numbers is no longer taken for a
  slanted one: lines are taken to slant where under 24% of the line art lies in long runs,
  not 30% (Lang 2010, no tree to 38 of 39 names).
- Trees drawn with rounded corners are read. Where each branch leaves its node through a
  small curve, the node's vertical is carried to the branch's row and the branch back to the
  vertical, on figures that have such a corner at nearly every node (Lerzo 2021, four wrong
  splits to none and all 18 splits right).
- A ground as dark as ink behind the tree, a stage of the time scale in deep green, is
  painted out before the figure is measured; it was read as one solid block of ink and the
  branches crossing it were lost (Qiu 2025, 3 of 10 names to 8).
- Dotted guide lines are erased before a figure is measured. The dots of a time scale's grid
  passed for letters, hundreds of them, and the figure's letter height became a dot's
  (Fiorillo 2014 fig. 6, no names to all 11).
- A support value printed on a node, in a gap left in the lines for it, no longer breaks the
  tree there: the lines that end around a small number are drawn on to where they meet under
  it, also where a mark set on the branch runs it on into the number's row (Hwang 2004, 9 of
  55 names to 48; Brusatte 2010 to an exact match).
- A small figure in small type is no longer taken for a slanted tree. Its branches, shorter
  than what counts as a line when the letter height is first estimated, ran together with
  the labels, the height came out several times too large, and no branch was then long
  enough to count (Prieto-Marquez 2013 fig. 26, no tree to all 34 names).

## 0.8.1 (2026-11-21)

- Trees drawn with fans are read: where several risers leave one node and the steeper ones
  come out as a single leaning line, the fork found there adds its branches to that node
  (Averianov 2021 fig. 4 to an exact match; Sues 2014, 6 of 8 splits to 7 and its extra tip
  gone).
- More abbreviations of nomenclature are left out when a label is matched to a name: "tax.",
  "fam.", "comb.", "stat.", "nom. dub.", "nom. nud.", "incertae sedis", "spp.", "ssp.",
  "subsp.", "var." and "sensu lato" join "sp.", "cf.", "aff.", "gen." and "nov.".
- A clade's name followed by a note of status is still a clade's name: "Riojasauridae tax.
  nov." was matched to the genus Riojasaurus of the list (Yates 2007 to an exact match).
- A name of the paper's own list read at a node is a tip of that node. Where a node's branch
  runs straight on into its middle child's, the tip's stretch is too short to be a line, and
  the name was kept as the node's label (Poropat 2014, 33 of 36 names to 35; Fonseca 2024;
  Prieto-Marquez 2012).
- A small numbered dot on a node beside a tip's label is found although the ends of its
  lines were sorted with the lettering, and is kept out of the label's row.
- In a slanted tree, the forks inside a fan's wedge are one node. A polytomy drawn as a fan
  has its lines run together into a black wedge at the node, and the skeleton forked wherever
  a line parted from the rest (Upchurch 2015, six wrong splits to two; Gallina 2014, four to
  none).
- A clade's name standing near its node with no branch drawn to it is no tip, whether printed
  against the node or set off on a leader line, and though it has lost its first letter
  (Gomez 2024 to an exact match; Han 2024 loses its extra tip).
- Lines that arrive at the edge of a numbered disc are carried on to the cross drawn through
  it. A disc set on the step between two verticals, or beside a line it only touches, was
  cleared with the parts of those lines beside it (Rauhut 2012 fig. 4 to an exact match;
  Perez-Pueyo 2019, 6 of 15 splits to 13 and four wrong ones gone).
- A family's or higher name printed against a node, with no branch of its own, names the
  node where the paper's list does not have it, in place of standing as a tip (Fiorillo 2012
  fig. 7 to an exact match).

## 0.8.0 (2026-11-21)

- A branch may begin a little past the end of a riser that leans, where no upright one is in
  reach (Mateus and others 2011, Brachiosaurus).
- A filled dot before a tip's label gets a row of its own, so the branch may reach it; in the
  label's row it had the end of a short branch cut away.
- A thin stem run together with the range bar of a tip beyond its node is parted at the node.
  As one segment its middle was the bar's, and the stem missed the node it came from (Mateus
  and others 2011, 17 of 25 names to 20, wrong splits 3 to 1).
- Large figures read several times faster. A figure whose first reading names half its tips
  is no longer read again turned on its side, and a candidate time axis is given up once
  six labels beside it hold no number (Fonseca 2024: 1,386 OCR calls to 200, 56 s to 14 s).
- The benchmark spreads its cases over several processes (`--jobs=N`); a full run takes about
  two minutes where it took over thirty.
- Trees drawn with forks are read. Where each node is a point with one line slanting up to a
  child and another slanting down, and the figure has hardly a vertical in it, a vertical is
  stood in for every fork and the children's branches are carried back to it (Averianov
  2021 fig. 23, 11 of 20 names to an exact match).
- A short upright that one branch crosses and none ends at is left out as a stroke of
  lettering: a digit of a support value printed against a stem cut the stem in two and left
  everything past it detached (Fonseca 2024, four tips).
- A support value printed just before a tip's label gets a row of its own. The two clustered
  into one row, and the short branch between them, lying inside a text row, was cut away
  with its tip (Fonseca 2024, 151 of 170 names to 155).
- A label's row is measured by its letters when a branch is tested for running through it:
  a row that took in the label's own range bar stood taller than its text and cut the branch
  of the tip above (Rauhut 2019's Suchomimus).
- A vertical is no longer split at a jog where two lines run side by side along it and its
  stem arrives below the jog: the upper line goes on down beside the lower, and the split
  cut it off from its stem (Rauhut 2019's Dilophosaurus).
- The step of a staircase only a few pixels long is found: where a vertical ends in a join to
  a second vertical at most three pixels beside it, which goes on past that end and has no
  branch of its own arriving, the join is taken as the branch between them (Rauhut 2019, 49
  of 57 names to 53). The wider search between any two close verticals stays a setting.
- A staircase read as one node is taken apart again. Where the nodes of a backbone stand a
  few pixels apart, their verticals close into one broad vertical holding every branch; its
  children are now nested by where each branch begins along that breadth (Rauhut 2019, 22
  of 39 splits to 34).
- Two verticals in one column stay two nodes when each turns into a branch of its own at the
  end facing the other and the column between them is blank, however much ink stands beside
  the gap.
- Names that stand apart from the branch ends are paired with the tips in order. Where most
  tips of the tree are unnamed and rows elsewhere read as names, beside a drawing of each
  taxon, say, the tips from the top down take the names from the top down; at least three
  must pair, and the quality checks say how many did (Gomez 2024, 1 of 14 names to all 14).
- Two verticals a few pixels apart, closed into one broad line, no longer join every branch
  that meets them into a single piece. The breadth of such a line counted as horizontal ink
  in each of its rows; where that made a piece too tall to be a line, those short runs are
  now left out (Sanchez-Fenollosa 2025, whose tree came out in two halves).
- A figure whose orientation cannot be decided is read turned as well, when as many branch
  ends have their label above or below as beside them, and the reading that names clearly
  more tips is kept. A tree drawn root-down with level notes scattered over it used to be
  read as it stood, and gave nothing (Funston 2026). The same is done for a figure taken as
  root-left when a third of its lettering is on its side (Penkalski 2018).
- A guide line ruled across the figure is left out: a vertical running a fifth of the figure
  or more that branches cross and at most one ends at. Such a line cut every branch it met
  and held the pieces as its children.
- A tip is carried through a wedge that opens wider than a label row is tall, where a label
  begins just past it: a collapsed clade drawn as a long triangle (Funston 2026).
- The `rotation` parameter also takes `"root-bottom"` and `"root-top"`, to say how the tree
  stands.

## 0.7.4 (2026-11-20)

- On a figure drawn on a colored ground, a range bar or an arrowhead before a label is again
  kept out of the label's box. The ground had counted as one great pale marker, so that
  nothing on it stood out as a marker of its own.
- A boxed inset, such as a legend or a time scale drawn as a column of cells, is left out of
  the tree: a frame of four lines that nothing crosses goes with what it holds, and the
  quality checks name it. Its frame had served as a node, and its entries as tips.
- The few pixels of branch between a node and a range bar are traced as a branch, where they
  are too short to count as a line: the tip then runs through the bar to its label. On Wang
  2025 the bars' darker edges had been standing in for those branches, joining some tips to
  the wrong node.

## 0.7.3 (2026-11-19)

- Labels over a background band no longer lose their first letters. A band at the level of
  faint ink was faint in speckles, which joined the letters standing on it into a blob; faint
  lettering strokes must now be darker than the background around them.
- Where thickening thin lettering leaves fewer than half the text rows it started with, the
  lettering is kept as it was.
- A small solid node dot is found more readily, but only at a junction with lines on three
  sides, so that a dot ending a tip's branch is not taken for one.
- A tip on a stub too short to trace is recovered even when a node beside it had taken its
  label for the node's own.
- A tip's label set on two lines is read whole: the second line is the unclaimed row just
  under the first, starting where it starts and nearer than the next tip's label would be.
- A row at a node that is a single thin stroke and read without confidence is a leader line,
  and is no longer given as a support value.
- Over 94 gold figures, 2,899 of 3,204 tips are named, from 2,878, and no figure loses a name.
- The tool moved into the `tree-extractor` folder of a repository shared with other Open Paleo
  tools. Its releases are now tagged `tree-extractor-v1.2.3`; the package and its contents are
  unchanged.

## 0.7.2 (2026-11-19)

- Faint ink beside a line counts only where it is darker than the background around it. A
  gray band or a tint used to be taken as faint ink along every line that crossed it, which
  thickened the lines until close verticals ran together.
- Branches drawn in a dark, muted color (a slate blue) or a vivid light one (a yellow) are
  traced. Strokes in those colors that close on themselves, run along a filled shape or are
  dashed are left out: the outline of a shaded clade, the edge of a range bar, a boundary rule.
- A solid node marker beside two close verticals is found as a marker, and no longer joins
  them into one node.
- Where two verticals are equally near a branch end, to within a pixel, the taller takes it.
- Over 94 gold figures, 2,878 of 3,204 tips are named, from 2,837. Two figures lose a name.

## 0.7.1 (2026-11-19)

- `createPaddleOcr` accepts the `onnxruntime-web` module as it is typed, with no cast: the
  runtime's outputs are taken as unknown and checked to be a tensor of numbers.
- The recognition session logs errors only. The model as published carries unused
  initializers, and the runtime printed a warning for each when the engine started.

## 0.7.0 (2026-11-19)

- A second OCR engine can give a second reading. `createPaddleOcr` (`src/ocr/paddle.ts`) runs
  PaddleOCR's PP-OCRv5 line recognizer on an ONNX Runtime the caller supplies, in the browser
  or in Node. A tip's label whose first reading matches no name is read again by the second
  engine, and that reading is kept only if it does match one. Over the 94 gold figures this
  names 34 more tips when no paper's list is given, and 4 more with one.
- The viewer takes the second engine through a `loadSecondOcr` option, as it takes Tesseract;
  without the option nothing changes. With it, a checkbox appears under *Read labels (OCR)*,
  *Read unmatched labels a second time* (`#te-second-ocr`), unchecked at first; the engine is
  loaded on the first run that asks for it. The standalone page offers it with
  `?second=<folder holding inference.onnx and dict.txt>`.
- A second reading never gives a tip a name that a first reading gave another tip, so a
  label cut short cannot be matched to a name already in the tree.
- `OcrEngine` gains an optional `recognizeAgain`; the custom element takes the second engine
  as its `loadSecondOcr` property; the package exports the engine as `./paddle`.
- The benchmark runs with another engine (`OCR_MODULE`) and without the papers' lists
  (`--no-names`).

## 0.6.0 (2026-11-18)

- The redrawn tree can be drawn without branch lengths: with *Draw branch lengths* unchecked
  every tip ends on one line and every level has room of its own, which makes the drawing
  easier to check split by split against the figure. *Download redrawn .svg* follows the same
  choice. The renderer gains a `stepWidth` option.

## 0.5.5 (2026-11-17)

- A node is no longer cut off by a scrap beside the tree. A stem that only came near its node,
  from a short vertical carrying nothing else, is let go, and the node joins the vertical it
  stands against. Between two stems that are otherwise equal, the one from the taller vertical
  wins. Both arose where an arrow pointing at a node traced as short pieces, once an excluded
  area lowered the shortest vertical the figure accepts by a pixel.

## 0.5.4 (2026-11-17)

- Areas of a figure can be left out. In the viewer, *Exclude area* takes rectangles dragged
  over a legend, a pie chart or a silhouette, any number of them, each removed by a click;
  the command line takes `--exclude x,y,w,h;...` and the library an `exclude` option. The
  areas are painted out in the color that surrounds them before the figure is read. Leaving
  an area out can change the trace elsewhere, since some limits are measured over the whole
  figure; check the result for a piece drawn in red.
- A branch that runs along the edge of a text row, unbroken and past it on both sides, is no
  longer clipped at the row: a clade's name printed just above its own stem had cut the stem
  (Fonseca 2024: 125 of 170 tips named, now 149).
- A second column is joined to the first whichever of the two the trace took for the main
  tree.
- A colored arrowhead touching the tree is no longer part of it. Thin colored ink joins the
  line ink only where it is drawn as a line, and a branch the head was drawn over is carried
  across beneath it. A head had fused with the vertical beside it, putting the node in the
  wrong place and cutting it from its parent (Alarcon-Munoz 2023).
- A branch end joined to nothing and named by nothing is dropped as a stray mark: the edge
  of a silhouette, a pie chart or a legend swatch, with no label or with a scrap of text
  that was read and is no name. A loose tip whose label is a name stays.
- When a tip chooses among label rows, height counts three times over, so the label on its
  own row beats a scrap of the next row that begins nearer.
- A vertical with a jog in it is split into the two nodes it is. In a tightly drawn pectinate
  tree the step from one node to the next can be as short as the line is thick, so the two
  verticals stand end to end and read as one node with the children of both.
- A branch that had run on to the vertical just behind the corner it turns now begins at the
  corner. Where two nodes' verticals stand side by side a few pixels apart, the child's top
  branch read as the parent's own, and the two nodes as one.
- A short vertical that joins two lines is kept as line art: one that meets other lines at
  two places well apart, its children's branches at its ends or its own stem partway down.
  No taller than a letter l, the vertical of a node with two close children went with the
  glyphs, and the node with it.
- A vertical is dropped as a letter's stroke only where it stands among a row's letters, not
  in the margin kept before each label, where a small node's vertical stands.
- Where a row's letters begin is found apart from the row's box, which the first text pass
  may have started at a small node touching the label. A branch in the row's margin that
  begins a glyph before the first letter is left whole, and the elbow rule also finds its
  first tip at the end of a branch leaving the vertical's far end.
- Two sister tips are put back under the small node they share, where the trace had passed
  over its short vertical for having a single branch and handed both tips to the node behind.
- The elbow rule no longer takes the parent node, a short stem to the left, for a node
  standing on the vertical itself, and so finds the second tip of a small node it had left
  alone.
- A line drawn in dark blue is not black ink: where blue is the strongest channel a pixel
  must be darker still to count. An arrow's dark tail had stood in the line art beside the
  tree it points at.
- A pixel dark in every channel is black ink whatever its tint. A hairline in black over a
  tinted background comes out of compression as a dark shade of the background, and was
  rejected as colored, so thin lines vanished partway along (Alarcon-Munoz 2023: 46 of 77
  tips named, now 63).

## 0.5.3 (2026-11-14)

- A vertical cut by a clade's name printed across it is joined again, where the two ends at
  the gap are loose and the column is cut only once. One such cut had left half of a tree
  without a parent (Prieto-Marquez 2012: 37 of 70 tips named, now 68).
- A plain solid dot on a junction counts as a node disc down to three line widths across,
  so the branches run on through it; such dots had been taken for letters, cutting the tree
  at every named node (Manitkoon 2023: 55 of 74 tips named, now 71).
- A traced segment whose box is far broader than its line no longer erases the labels under
  it: a vertical that had taken in a whole column of a time chart was wiping out every label
  between two stage boundaries (Perez-Pueyo 2019: 8 of 25 tips named, now 19).
- A tree drawn in two columns is joined: the connector line is followed from beside the tip
  that names the continuing clade into the root of the second column, which takes that tip's
  place (Fonseca 2024: 92 of 170 tips found, now all 170).
- A branch is no longer cut where a name is printed just above it: only ink joined to the
  branch counts when judging it too thick to be a line.
- A figure drawn light on dark is read in negative: a scan printed that way, or a screenshot
  taken in a dark theme.
- A second tip hidden in an elbow is recovered. With thick lines and short last branches, a
  pair of sister tips is a vertical with a stub at each end too short to register; the label
  left without a tip beside the vertical's end gives the second tip away (Poropat 2014: 25 of
  36 tips named, now 33).
- `npm run bench:causes` tallies lost tip names by the step that lost them, and a second
  random sample of census figures with gold trees joins the holdout.

## 0.5.2 (2026-11-13)

- Qualifiers of open nomenclature stay on a name as printed: "cf.", "aff.", "indet." and
  "sp. indet.", as "sp." already did.
- In the viewer, a node named from a shaded box shows its support value in a field of its own.
- Poole 2022 figure 3 joins the holdout with a gold tree and its nine clade names.
- A list of known clades mends the spelling of a clade's name read at a node, on a shaded box
  or at a tip that is a collapsed clade, keeping the capitals it was printed in. The list
  ships as `names/known-clades.txt` (package export `./known-clades.txt`) and is supplied to
  the viewer as `knownClades`, to the element as `known-clades-url` or the `knownClades`
  property, and to the command line with `--known-clades`. It is kept apart from the known
  taxa so that a clade never competes with a genus for a tip.

## 0.5.1 (2026-11-13)

- Name matching makes alike the letters the OCR engine takes for one another: a capital O
  read as Q, a capital I read as a small L, and the digits 0 and 1. "Quranosaurus", which the
  engine reads for an italic Ouranosaurus, finds its name.

## 0.5.0 (2026-11-13)

- A clade's name printed on the colored box or band that shades it is read and attached to
  the clade's node. The region is the fill the name sits on, or a frame drawn around it; the
  clade is the node whose tips are exactly those in the region, and a region that matches no
  single clade is left alone. The name stands for the node in the Newick; a support value
  read at the same node stays in the document.

## 0.4.3 (2026-11-12)

- A node with no label to its left takes one that begins just right of its junction, level
  with it: a clade name or support value drawn over the gap between the node's branches.
- A tip is named as printed. The known taxa now include the original combination of every
  species since moved to another genus, so a figure's "Zalmoxes shqiperorum" matches as it
  stands; and a species read correctly is kept when the known taxa hold only its genus,
  where it was being cut to the genus. The paper's own name list still decides.
- An indeterminate species, "sp." with or without a number, stays on a genus the known taxa
  supplied: "Rhabdodon sp. 1" was being named "Rhabdodon".
- The quality checks remark on a known-taxa name only when it changed what was read, and note
  a species kept as read; a name merely confirmed no longer raises a warning per tip.

## 0.4.2 (2026-11-11)

- A clade name printed at a node is kept as a name; it was read as a support value, leaving
  only the letters that pass for digits ("Dryomorpha" became "00").

## 0.4.1 (2026-11-10)

- The top box holds only what starts an extraction: the image chooser and the extract button
  side by side, the OCR choice and the region tools under them, and the names field beside
  them behind a thin rule.
- The bar above the figure holds editing only: the pointer tools (Select, Add tip, Add node,
  Move) as one joined control, and Undo, Redo and Delete. View controls sit on the figure.
- The layer toggles are a plain row under the figure; moving the selection from the keyboard
  appears beside the lists when something is selected.

## 0.4.0 (2026-11-09)

- Viewer layout: the controls are a bar across the top, with the figure and the results side
  by side below it; one column under 760 px of the viewer's own width.
- No text smaller than 14 px, and a `--te-font-size` custom property for the base size.
- The layer toggles wrap with a gap between rows.

## 0.3.2 (2026-11-09)

- The actual-size button's accessible name begins with its visible text, "1:1 (actual size)":
  the 0.3.1 wording put the text in parentheses, which newer axe reads as a different word.
  The browser test now runs the same axe version as the site.

## 0.3.1 (2026-11-09)

- The actual-size button's accessible name contains its visible text, "1:1" (WCAG 2.5.3); the
  browser test now runs the WCAG 2.1 level A rules, where that check lives.

## 0.3.0 (2026-11-09)

The viewer becomes a component a site can mount, and accuracy is measured on a random sample.

- `mountTreeExtractor(element, options)` mounts the viewer and returns a handle that reads the
  current tree and removes the viewer again; the standalone page is a wrapper over it. The
  same viewer is a custom element, `<tree-extractor>`, defined on request.
- No request to a third party: the worker, Tesseract.js, its core and its language data are
  named by the host, and the standalone page serves them from `node_modules`.
- Styles sit under one class and take colors, fonts and radius from custom properties;
  element ids are prefixed; the layout follows the width of its own element.
- Package exports for the pipeline, the viewer, its stylesheet and its worker, built with type
  declarations; `sharp` is an optional peer and `tesseract.js` is pinned.
- Accessibility: labeled controls, visible focus, lists that select on focus, moving the
  selection from the keyboard, checked with axe at WCAG 2.2 AA in light and dark.
- Twenty census figures drawn at random with gold trees, and five figures from other animal
  groups, join the holdout: 78 percent of tips named and 91 percent of splits on the random
  twenty.
- Orientation and marker detection see colored branches; repeated tip names are numbered;
  pale fills no longer flood into fragmented text.

## 0.2.0 (2026-11-06)

Trees drawn in more ways, a viewer that can finish a tree by hand, and a measured census.

- Trees drawn on their side are turned a quarter and traced like the rest; a column of level
  labels beyond the branch ends vetoes a turn, and sideways text breaks a tie.
- Slanted trees are traced from the skeleton of their line art, with fans collapsed, leaders
  dropped and paired tips read.
- Time-calibrated figures: stage charts are dropped before tracing, stage lines crossed by the
  tree are removed, node discs and rings are bridged by a painted cross, range bars in any tint
  carry a tip to its label, and a time axis with readable numbers gives ages and branch lengths.
- A phylogram with no readable axis gets its branch lengths in pixels; a cladogram gets none.
- Labels set at a slant are read in a level frame; labels may stand above their branch; a tip
  of the main tree takes a row before a loose one does; range bars stay out of text rows.
- A figure drawn in gray has its ink thresholds raised to sit above the gray.
- Viewer: move a tip or node by dragging it onto the node it should hang from, restore a loose
  piece the same way, select an element from the quality check that names it, and undo and
  redo every edit back to the extraction.
- Command line: a folder of figures is read image by image, each with the name list beside it.
- Benchmark: twenty-five published figures with gold trees, eleven identical, and fifteen
  synthetic; a held-out set run cold; a batch runner for a corpus manifest; a strict mode in CI
  that fails when a case expected identical is not; a headless-browser test of the viewer.
- Census: 178 tree figures from the Open Paleo corpus run cold with no crash, 168 giving a tree
  of three tips or more, 86 percent of tips named where a taxon list exists.

## 0.1.0 (2026-10-27)

First working version: rectangular trees with the root on the left traced to Newick and
Nexus, labels read with Tesseract.js and matched against a taxon list and the known taxa of
the data set, a browser viewer with zoom, region selection, and adding and deleting of tips
and nodes, a figure profile, a time axis fit, decoration removal, and a benchmark of eight
published figures and fifteen synthetic ones.
