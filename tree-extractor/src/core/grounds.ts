/**
 * Dark grounds. A band laid behind part of a tree in a deep color or a dark gray, a stage of
 * the time scale or a stratigraphic unit, is as dark as ink and would be read as one solid
 * block of it, with the branches and names over it lost inside. Such a ground is painted white
 * before anything is measured; the lines and letters over it are black and stay.
 */

import type { Box, Mask, RgbaImage } from "./types.ts";
import { convertToGray, dilate, erode, estimateBackground, findConnectedComponents } from "./raster.ts";

/**
 * What clearing the dark grounds did.
 */
export type GroundResult = {
    /**
     * The image without them; the given image when there were none.
     */
    image: RgbaImage;

    /**
     * Number of grounds cleared.
     */
    grounds: number;

    /**
     * Where they were, when the step gives that: the boxes it painted white.
     */
    boxes?: Array<Box>;
};

/**
 * Whether black ink is drawn inside a box: two hundredths of its pixels at least.
 *
 * @param data - Image data.
 * @param width - Image width.
 * @param box - Box.
 * @returns True when the box holds ink.
 */
function holdsInk(data: Uint8ClampedArray, width: number, box: Box): boolean
{
    let black = 0;

    for (let y = box.y0; y < box.y1; y++)
    {
        for (let x = box.x0; x < box.x1; x++)
        {
            const offset = 4 * (y * width + x);
            black += Math.max(data[offset], data[offset + 1], data[offset + 2]) < blackest ? 1 : 0;
        }
    }

    return black >= 0.02 * (box.x1 - box.x0) * (box.y1 - box.y0);
}

/**
 * Brightest channel a colored pixel may have and still pass for ink by its darkness.
 */
const darkestGround = 110;

/**
 * Strongest channel under which a gray pixel is black: ink, whatever lies behind it.
 */
const blackest = 80;

/**
 * Paints out the dark areas that are broad both ways and solid, and not black: grounds, which
 * no line is. Two kinds are dark enough to be ink: a color so deep that its strongest
 * channel passes for black, and a gray under the line threshold. A line in a dark color or a
 * gray is thin; a black line or letter is black.
 *
 * @param image - Image.
 * @param maxChroma - Largest channel spread still neutral.
 * @param darkest - Luminance below which a neutral pixel counts as line ink.
 * @param darkText - Luminance below which a pixel of any color counts as text ink: a clade's
 *   box in a color that dark is one block in the text ink, and the names on it are lost.
 * @param coloredDarkest - Luminance below which a strongly colored pixel counts as a colored
 *   line. It lies above the text threshold, and a band of a saturated color between the two
 *   is one block of colored ink with every branch on it lost (Poole 2022, a blue of
 *   luminance 144 for the Early Jurassic).
 * @param coloredChroma - Channel spread from which a pixel is strongly colored.
 * @returns The image with such grounds white, and how many there were.
 */
export function clearDarkGrounds(image: RgbaImage, maxChroma: number, darkest: number, darkText: number, coloredDarkest = 0, coloredChroma = 255): GroundResult
{
    const { width, height, data } = image;
    const cleaned = new Uint8ClampedArray(data);
    const broad = Math.max(12, 0.03 * Math.min(width, height));
    let grounds = 0;

    // The two kinds are looked for apart: the gray rim of every black line would otherwise
    // join a colored band to the lines that cross it, and the whole would be no solid area.
    // A gray ground is looked for twice. As it stands, which finds one that fills its box.
    // And worn by two pixels: a ground with the tree running into it is joined by the soft
    // rims of the lines that leave it to every line of the figure, and is then no solid
    // area (Sen 2025, a clade's box in gray 104); the rims are a pixel thick and wear away.
    // The worn mask alone would not do: the gray of a scan is speckled, and wears away whole
    // (Gohlich 2006).
    // A third kind is looked for by itself, last: a saturated color lighter than text ink
    // and dark enough for a colored line. Taken with the deep colors it joined the bands of
    // a stage chart into areas that passed where none had (Qiu 2025).
    for (const [gray, worn, inkColored] of [[false, false, false], [true, false, false], [true, true, false], [false, false, true]])
    {
        const dark: Mask = { width, height, data: new Uint8Array(width * height) };
        let any = false;

        for (let index = 0; index < width * height; index++)
        {
            const offset = 4 * index;
            const strongest = Math.max(data[offset], data[offset + 1], data[offset + 2]);
            const chroma = strongest - Math.min(data[offset], data[offset + 1], data[offset + 2]);
            const luminance = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
            const deepColor = chroma > maxChroma && (strongest <= darkestGround || luminance < darkText);
            const darkGray = chroma <= maxChroma && luminance < darkest && strongest >= blackest;

            const inkColor = chroma >= coloredChroma && luminance >= darkText && luminance < coloredDarkest && strongest > darkestGround;

            if (inkColored ? inkColor : gray ? darkGray : deepColor)
            {
                dark.data[index] = 1;
                any = true;
            }
        }

        if (!any)
        {
            continue;
        }

        const solid = worn ? erode(dark, 2) : dark;
        const labeling = findConnectedComponents(solid);
        const found = new Set<number>();

        for (let index = 0; index < labeling.components.length; index++)
        {
            const { box, area } = labeling.components[index];
            const boxWidth = box.x1 - box.x0;
            const boxHeight = box.y1 - box.y0;

            // A worn gray box with a lighter one let into its corner, and the tree's lines
            // and names across it, fills under half of its bounding box. It is a tenth of the
            // figure's shorter side both ways, since the cells of a stage chart are gray with
            // names on them too, and it has ink drawn on it, which a gray bar or a drawing
            // shaded in gray has not.
            const least = worn ? Math.max(broad, 0.1 * Math.min(width, height)) : broad;

            if (Math.min(boxWidth, boxHeight) >= least && area >= (worn ? 0.45 : 0.6) * boxWidth * boxHeight && (!worn || holdsInk(data, width, box)))
            {
                found.add(index + 1);
            }
        }

        if (found.size === 0)
        {
            continue;
        }

        grounds += found.size;

        if (!worn)
        {
            for (let index = 0; index < width * height; index++)
            {
                if (found.has(labeling.labels[index]))
                {
                    cleaned[4 * index] = 255;
                    cleaned[4 * index + 1] = 255;
                    cleaned[4 * index + 2] = 255;
                }
            }

            continue;
        }

        // A worn ground goes with everything of its own tone inside its box: what was worn
        // off its edge, and the pieces of it shut inside letters and between lines, which are
        // too small to be found as ground and would stay behind as blots of ink.
        for (const label of found)
        {
            const { box } = labeling.components[label - 1];
            let sum = 0;
            let count = 0;

            for (let y = box.y0; y < box.y1; y++)
            {
                for (let x = box.x0; x < box.x1; x++)
                {
                    if (labeling.labels[y * width + x] === label)
                    {
                        const offset = 4 * (y * width + x);
                        sum += 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
                        count++;
                    }
                }
            }

            const tone = sum / Math.max(1, count);

            for (let y = Math.max(0, box.y0 - 3); y < Math.min(height, box.y1 + 3); y++)
            {
                for (let x = Math.max(0, box.x0 - 3); x < Math.min(width, box.x1 + 3); x++)
                {
                    const offset = 4 * (y * width + x);
                    const luminance = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];

                    // And with what is lighter than it: the soft edge where the ground meets
                    // white, which is left as a hairline down each side of the box.
                    if (dark.data[y * width + x] === 1 && luminance >= tone - 25)
                    {
                        cleaned[offset] = 255;
                        cleaned[offset + 1] = 255;
                        cleaned[offset + 2] = 255;
                    }
                }
            }
        }
    }

    return grounds === 0 ? { image, grounds: 0 } : { image: { width, height, data: cleaned }, grounds };
}

/**
 * Share of the image that gray bands must cover for them to be flattened.
 */
const bandShare = 0.15;

/**
 * Lifts gray bands behind a figure to white. A time tree drawn over the bands of a stage
 * chart, each a different gray and the darkest shaded from one edge to the other, has no one
 * threshold that tells its lines from its ground: the darkest band is ink in patches, and
 * the edge between two bands is a line the length of the figure (Zaher 2011, where two such
 * edges were nodes with the whole tree under them). Each neutral pixel is set against the
 * ground about it, the image with everything dark and narrower than twice the radius taken
 * out, and takes the share of white that it has of that ground: the band comes out white,
 * a black line on it black, and a rule a little darker than its band a light gray.
 *
 * Nothing is done unless the gray ground is a good part of the figure. Every gray ground is
 * then lifted, a clade's box or a shaded shape with the bands: keeping to what is broad both
 * ways was tried, and lost more than it kept (Scannella 2014, Gohlich 2006).
 *
 * @param image - Image.
 * @param maxChroma - Largest channel spread still neutral.
 * @returns The image with its bands white, and whether any were found.
 */
export function flattenGrayBands(image: RgbaImage, maxChroma: number): GroundResult
{
    const { width, height, data } = image;
    const radius = Math.max(12, Math.round(0.02 * Math.min(width, height)));
    const gray = convertToGray(image);
    // A band's pixel is neutral and within six levels of a ground between 130 and 250, and
    // no pixel is brighter than its ground: so it is itself between 124 and 250. Where too
    // few pixels are, there are no bands, and the ground need not be estimated.
    let candidates = 0;

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;
        const chroma = Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]);

        candidates += chroma <= maxChroma && gray.data[index] >= 124 && gray.data[index] < 250 ? 1 : 0;
    }

    if (candidates < bandShare * width * height)
    {
        return { image, grounds: 0 };
    }

    const ground = estimateBackground(gray, radius);
    let banded = 0;

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;
        const chroma = Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]);

        // A pixel of a band: neutral, at the level of its ground, and that level a gray.
        banded += chroma <= maxChroma && ground.data[index] >= 130 && ground.data[index] < 250 && ground.data[index] - gray.data[index] <= 6 ? 1 : 0;
    }

    if (banded < bandShare * width * height)
    {
        return { image, grounds: 0 };
    }

    const flattened = new Uint8ClampedArray(data);

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;
        const chroma = Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]);
        const level = ground.data[index];

        if (chroma > maxChroma || level < 130 || level >= 250)
        {
            continue;
        }

        const value = Math.min(255, Math.round((255 * gray.data[index]) / level));

        flattened[offset] = value;
        flattened[offset + 1] = value;
        flattened[offset + 2] = value;
    }

    return { image: { width, height, data: flattened }, grounds: 1 };
}

/**
 * Blanks the pictures set beside a tree: a photograph or a drawing in full color, a block of
 * the page a tenth of its shorter side both ways, colored all over and textured in its
 * colors. Its texture is hundreds of small shapes, which outnumber the letters of the figure
 * and set its letter height, and pieces of it pass for a tree larger than the tree (Regalado
 * Fernandez 2022, four micrographs of bone beside a tree of fourteen tips, of which none was
 * named). A colored band with a tree drawn over it, or a stage chart, is as large and as
 * colored, and flat.
 *
 * @param image - Image.
 * @param maxChroma - Largest channel spread still neutral.
 * @returns The image with such pictures white, and how many there were.
 */
export function blankPictures(image: RgbaImage, maxChroma: number): GroundResult
{
    const { width, height, data } = image;
    const colored: Mask = { width, height, data: new Uint8Array(width * height) };
    const black: Mask = { width, height, data: new Uint8Array(width * height) };
    let any = 0;

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;
        const strongest = Math.max(data[offset], data[offset + 1], data[offset + 2]);
        const chroma = strongest - Math.min(data[offset], data[offset + 1], data[offset + 2]);

        colored.data[index] = chroma > maxChroma + 10 ? 1 : 0;
        black.data[index] = chroma <= maxChroma && strongest < 110 ? 1 : 0;
        any += colored.data[index];
    }

    const shorter = Math.min(width, height);

    if (any < 0.01 * width * height)
    {
        return { image, grounds: 0 };
    }

    const radius = Math.max(4, Math.round(0.008 * shorter));
    const labeling = findConnectedComponents(erode(dilate(colored, radius), radius));
    const boxes = new Array<Box>();

    for (const component of labeling.components)
    {
        const { box, area } = component;
        const boxWidth = box.x1 - box.x0;
        const boxHeight = box.y1 - box.y0;

        if (Math.min(boxWidth, boxHeight) < 0.1 * shorter || area < 0.85 * boxWidth * boxHeight)
        {
            continue;
        }

        // A picture is textured in its colors: neighboring pixels both colored and far
        // apart in tone, all over it. It holds little black, and a good part of it is off
        // its commonest tone. A band is one flat color and what is drawn on it is black
        // (Poole 2022, Foth 2017, Moutrille 2025).
        const tones = new Array<number>(16).fill(0);
        let textured = 0;
        let inked = 0;

        for (let y = box.y0; y < box.y1; y++)
        {
            for (let x = box.x0; x < box.x1; x++)
            {
                const index = y * width + x;
                const here = 0.299 * data[4 * index] + 0.587 * data[4 * index + 1] + 0.114 * data[4 * index + 2];

                tones[Math.min(15, Math.floor(here / 16))]++;
                inked += black.data[index];

                if (x > box.x0 && colored.data[index] === 1 && colored.data[index - 1] === 1)
                {
                    const before = 0.299 * data[4 * index - 4] + 0.587 * data[4 * index - 3] + 0.114 * data[4 * index - 2];

                    textured += Math.abs(here - before) >= 40 ? 1 : 0;
                }
            }
        }

        let commonest = 0;

        for (let tone = 1; tone < 16; tone++)
        {
            commonest = tones[tone] > tones[commonest] ? tone : commonest;
        }

        const size = boxWidth * boxHeight;
        const onTone = tones[commonest] + (tones[commonest - 1] ?? 0) + (tones[commonest + 1] ?? 0);

        if (100 * textured < size || 100 * inked >= 3 * size || 5 * onTone > 4 * size)
        {
            continue;
        }

        // And it stands by itself. A clade's box laid over the tree in a wash of color is
        // textured too, by the tree's lines tinted in it, and has little black; but the
        // branches run into it from outside (Raven 2023).
        let crossings = 0;
        let inDark = false;

        // A branch that runs into the box comes from well outside it: dark ink six pixels
        // out that goes on outward for a fiftieth of the image. The picture's own rim, and
        // the letters of a caption under it, do not.
        const far = Math.max(30, Math.round(0.02 * shorter));

        function isDark(x: number, y: number): boolean
        {
            return x >= 0 && y >= 0 && x < width && y < height && Math.max(data[4 * (y * width + x)], data[4 * (y * width + x) + 1], data[4 * (y * width + x) + 2]) < 110;
        }

        function countAt(x: number, y: number, stepX: number, stepY: number): void
        {
            let reach = 0;

            while (reach <= far && isDark(x + reach * stepX, y + reach * stepY))
            {
                reach++;
            }

            const entering = reach > far;

            crossings += entering && !inDark ? 1 : 0;
            inDark = entering;
        }

        for (let x = box.x0; x < box.x1; x++)
        {
            countAt(x, box.y0 - 6, 0, -1);
        }

        for (let y = box.y0; y < box.y1; y++)
        {
            countAt(box.x1 + 5, y, 1, 0);
        }

        for (let x = box.x1 - 1; x >= box.x0; x--)
        {
            countAt(x, box.y1 + 5, 0, 1);
        }

        for (let y = box.y1 - 1; y >= box.y0; y--)
        {
            countAt(box.x0 - 6, y, -1, 0);
        }

        if (crossings <= 1)
        {
            boxes.push(box);
        }
    }

    if (boxes.length === 0)
    {
        return { image, grounds: 0 };
    }

    const blanked = new Uint8ClampedArray(data);

    for (const box of boxes)
    {
        for (let y = box.y0; y < box.y1; y++)
        {
            for (let x = box.x0; x < box.x1; x++)
            {
                blanked[4 * (y * width + x)] = 255;
                blanked[4 * (y * width + x) + 1] = 255;
                blanked[4 * (y * width + x) + 2] = 255;
            }
        }
    }

    return { image: { width, height, data: blanked }, grounds: boxes.length, boxes };
}

/**
 * Least share of the image a flat ground covers.
 */
const flatShare = 0.005;

/**
 * Largest difference in color, summed over the channels, between a ground's pixel and the
 * pixel the search for it began at.
 */
const flatSpread = 30;

/**
 * Luminance from which a flat ground is left alone: lighter than faint ink is taken to be.
 */
const lightestFlatGround = 200;

/**
 * Largest difference between the channels of a flat ground that is lifted.
 */
const mostFlatChroma = 60;

/**
 * A flat ground of color: its color and the box it lies in.
 */
type FlatGround = {
    /**
     * Mean red, green and blue.
     */
    color: Array<number>;

    /**
     * Extent of the pieces of this color.
     */
    box: Box;

    /**
     * Pixels of the color, over all pieces.
     */
    area: number;

    /**
     * Extent and pixels of the large pieces alone, before small ones were added.
     */
    core?: FlatGround;
};

/**
 * Lifts flat grounds of color to white: a box of one plain color laid behind a clade, with
 * the lines and the names over it. Such a ground is lighter than the lines and may still be
 * darker than lettering is taken to be, so the whole box counts as lettering and the names
 * on it are lost (Raven 2023: grounds in gray-blue, purple and gray-green). Only a muted
 * ground that dark is lifted. The lines cut a
 * ground into pieces, so pieces of one color are taken together and everything in the box
 * they span is redrawn in gray by how much darker than the ground it is: the ground and
 * what is lighter go white, the ink goes black whatever its color.
 *
 * @param image - The figure.
 * @returns The image, and how many grounds were lifted.
 */
export function flattenFlatGrounds(image: RgbaImage): GroundResult
{
    const { width, height, data } = image;
    const count = width * height;
    const seen = new Uint8Array(count);
    const stack = new Array<number>();
    const found = new Array<FlatGround>();
    const scraps = new Array<FlatGround>();

    function isSameColor(first: Array<number>, second: Array<number>): boolean
    {
        return Math.abs(first[0] - second[0]) + Math.abs(first[1] - second[1]) + Math.abs(first[2] - second[2]) <= flatSpread;
    }

    function uniteBoxes(first: Box, second: Box): Box
    {
        return { x0: Math.min(first.x0, second.x0), y0: Math.min(first.y0, second.y0), x1: Math.max(first.x1, second.x1), y1: Math.max(first.y1, second.y1) };
    }

    function isCandidate(index: number): boolean
    {
        const offset = 4 * index;
        const luminance = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];
        const chroma = Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]);

        return luminance >= darkestGround && (luminance < 235 || chroma > 20);
    }

    for (let start = 0; start < count; start++)
    {
        if (seen[start] === 1 || !isCandidate(start))
        {
            continue;
        }

        const red = data[4 * start];
        const green = data[4 * start + 1];
        const blue = data[4 * start + 2];
        const box = { x0: width, y0: height, x1: 0, y1: 0 };
        const sums = [0, 0, 0];
        let area = 0;
        seen[start] = 1;
        stack.push(start);

        while (stack.length > 0)
        {
            const index = stack.pop() as number;
            const x = index % width;
            const y = (index - x) / width;
            area++;
            sums[0] += data[4 * index];
            sums[1] += data[4 * index + 1];
            sums[2] += data[4 * index + 2];
            box.x0 = Math.min(box.x0, x);
            box.y0 = Math.min(box.y0, y);
            box.x1 = Math.max(box.x1, x + 1);
            box.y1 = Math.max(box.y1, y + 1);

            for (const step of [-1, 1, -width, width])
            {
                const next = index + step;

                if (next < 0 || next >= count || (step === -1 && x === 0) || (step === 1 && x === width - 1) || seen[next] === 1)
                {
                    continue;
                }

                const offset = 4 * next;

                if (Math.abs(data[offset] - red) + Math.abs(data[offset + 1] - green) + Math.abs(data[offset + 2] - blue) <= flatSpread)
                {
                    seen[next] = 1;
                    stack.push(next);
                }
            }
        }

        const color = [sums[0] / area, sums[1] / area, sums[2] / area];

        // A large piece begins a ground, or is more of one of its color already met. A
        // small piece is kept for later: where many lines cross a ground, most of it lies
        // in pieces too small to begin one.
        if (area < flatShare * count)
        {
            if (area >= 0.04 * flatShare * count)
            {
                scraps.push({ color, box, area });
            }

            continue;
        }

        let joined = false;

        for (const ground of found)
        {
            if (!joined && isSameColor(ground.color, color))
            {
                ground.box = uniteBoxes(ground.box, box);
                ground.area += area;
                joined = true;
            }
        }

        if (!joined)
        {
            found.push({ color, box, area });
        }
    }

    // The small pieces of a ground's color that lie against it are part of it (Hu 2009: a
    // gray band with the tree's nodes in it, cut by thirteen branches into strips, of which
    // the pieces large enough filled six tenths of what they spanned, short of a ground).
    const near = Math.max(4, Math.round(0.01 * Math.min(width, height)));
    let grown = true;

    for (const ground of found)
    {
        ground.core = { color: ground.color, box: ground.box, area: ground.area };
    }

    while (grown)
    {
        grown = false;

        for (const ground of found)
        {
            for (let index = scraps.length - 1; index >= 0; index--)
            {
                const scrap = scraps[index];
                const apart = scrap.box.x0 > ground.box.x1 + near || scrap.box.x1 < ground.box.x0 - near || scrap.box.y0 > ground.box.y1 + near || scrap.box.y1 < ground.box.y0 - near;

                if (!apart && isSameColor(ground.color, scrap.color))
                {
                    ground.box = uniteBoxes(ground.box, scrap.box);
                    ground.area += scrap.area;
                    scraps.splice(index, 1);
                    grown = true;
                }
            }
        }
    }

    let result: Uint8ClampedArray | null = null;
    let grounds = 0;

    for (const whole of found)
    {
        // Small pieces may lie far along a figure from the ground they were added to, and
        // the box they span is then mostly something else: the large pieces alone are the
        // ground (Xu 2018, Jimenez-Velandia 2025, each of which lost a name to it).
        const core = whole.core ?? whole;
        const ground = whole.area >= 0.6 * (whole.box.x1 - whole.box.x0) * (whole.box.y1 - whole.box.y0) ? whole : core;
        const { box, color } = ground;
        const boxArea = (box.x1 - box.x0) * (box.y1 - box.y0);

        // How much darker than the ground a pixel is, at its darkest channel.
        function measureDepth(offset: number): number
        {
            return Math.max(0, color[0] - data[offset], color[1] - data[offset + 1], color[2] - data[offset + 2]);
        }

        // A ground behind a tree fills most of its box and has the tree's ink over it. A
        // plain block of color has no ink, and a color scattered over the figure fills
        // little of the box its pieces span.
        let inked = 0;

        for (let y = box.y0; y < box.y1; y++)
        {
            for (let x = box.x0; x < box.x1; x++)
            {
                inked += measureDepth(4 * (y * width + x)) >= 90 ? 1 : 0;
            }
        }

        // And it is dark enough to pass for ink. A lighter ground does no harm as it is,
        // and there are many: bands of a time scale, the cells of a chart.
        const luminance = 0.299 * color[0] + 0.587 * color[1] + 0.114 * color[2];

        // And it is muted. The strong colors are those of a time scale's cells and strips;
        // lifting them gained nine names and lost ten, on Jimenez-Velandia 2025,
        // Sanchez-Fenollosa 2025 and four more.
        const chroma = Math.max(color[0], color[1], color[2]) - Math.min(color[0], color[1], color[2]);

        if (ground.area < 0.6 * boxArea || inked < 0.005 * boxArea || luminance >= lightestFlatGround || chroma > mostFlatChroma)
        {
            continue;
        }

        result = result ?? new Uint8ClampedArray(data);
        grounds++;

        for (let y = box.y0; y < box.y1; y++)
        {
            for (let x = box.x0; x < box.x1; x++)
            {
                const offset = 4 * (y * width + x);
                const gray = 255 - Math.min(255, Math.round(2.4 * Math.max(0, measureDepth(offset) - 12)));

                result[offset] = gray;
                result[offset + 1] = gray;
                result[offset + 2] = gray;
            }
        }
    }

    return { image: result === null ? image : { width, height, data: result }, grounds };
}

/**
 * Least chroma of a pixel taken for colored ground when the person asks for it to be lifted.
 */
const liftedChroma = 40;

/**
 * Luminance from which a colored pixel is ground and not ink: a name printed in red or a
 * branch drawn in dark blue is darker.
 */
const liftedLuminance = 90;

/**
 * Lifts colored ground to white because the person said the tree is drawn on one: a wash
 * or a gradient behind the whole drawing, whose darker reaches pass for ink while the
 * lines over it are lost (Peyre de Fabregues 2020, a tree on purple running to blue). No
 * measure of the image tells such a ground from the colored boxes and bands that other
 * figures read well with, so this is done only when asked. Every pixel of some chroma that
 * is not dark goes white; dark colors, a red name or a navy line, are kept as ink.
 *
 * @param image - The figure.
 * @returns The image, and 1 when any pixel was lifted.
 */
export function liftColoredGround(image: RgbaImage): GroundResult
{
    const { width, height, data } = image;
    const lifted = new Uint8ClampedArray(data);
    let changed = 0;

    for (let offset = 0; offset < 4 * width * height; offset += 4)
    {
        const chroma = Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]);
        const luminance = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2];

        if (chroma > liftedChroma && luminance >= liftedLuminance)
        {
            lifted[offset] = 255;
            lifted[offset + 1] = 255;
            lifted[offset + 2] = 255;
            changed++;
        }
    }

    return changed === 0 ? { image, grounds: 0 } : { image: { width, height, data: lifted }, grounds: 1 };
}

/**
 * Turns over the colors of a name printed light on a dark label: a solid dark box a few
 * letters tall with its lettering left white in it. The box is ink from edge to edge and the
 * letters are holes, so no row of text is found (Vila 2022, the taxon the paper describes,
 * set in white on black where the other twenty names are black on white).
 *
 * The box is one piece of dark ink, twelve pixels tall or more and no taller than six
 * hundredths of the image's shorter side, two and a half times as long as tall or more and
 * under half the image's width, dark along all four edges, and between 55 and 95 percent
 * dark within. What is not dark in it is light, in three pieces or more that touch no edge:
 * a range bar is dark all through, a silhouette has no straight edges, and a node's box
 * holds a letter or two.
 *
 * @param image - Image.
 * @returns The image with such labels dark on white, and how many there were.
 */
export function invertDarkLabels(image: RgbaImage): GroundResult
{
    const { width, height, data } = image;
    const dark: Mask = { width, height, data: new Uint8Array(width * height) };
    const gray = convertToGray(image);

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;
        const chroma = Math.max(data[offset], data[offset + 1], data[offset + 2]) - Math.min(data[offset], data[offset + 1], data[offset + 2]);

        dark.data[index] = gray.data[index] < 70 && chroma <= 60 ? 1 : 0;
    }

    const tallest = Math.round(0.06 * Math.min(width, height));
    const boxes = new Array<Box>();

    // Share of a row or a column of a box that is dark.
    function measureEdge(box: Box, alongX: boolean, at: number): number
    {
        let inked = 0;
        const length = alongX ? box.x1 - box.x0 : box.y1 - box.y0;

        for (let step = 0; step < length; step++)
        {
            inked += dark.data[alongX ? at * width + box.x0 + step : (box.y0 + step) * width + at];
        }

        return inked / length;
    }

    for (const component of findConnectedComponents(dark).components)
    {
        const { box, area } = component;
        const wide = box.x1 - box.x0;
        const tall = box.y1 - box.y0;

        if (tall < 12 || tall > tallest || wide < 2.5 * tall || 2 * wide > width || area < 0.55 * wide * tall || area > 0.95 * wide * tall)
        {
            continue;
        }

        if (measureEdge(box, true, box.y0 + 1) < 0.9 || measureEdge(box, true, box.y1 - 2) < 0.9 || measureEdge(box, false, box.x0 + 1) < 0.9 || measureEdge(box, false, box.x1 - 2) < 0.9)
        {
            continue;
        }

        // What is not dark inside: light, and in pieces that touch no edge of the box.
        const inside: Mask = { width: wide, height: tall, data: new Uint8Array(wide * tall) };
        let open = 0;
        let light = 0;

        for (let y = 0; y < tall; y++)
        {
            for (let x = 0; x < wide; x++)
            {
                const index = (box.y0 + y) * width + box.x0 + x;

                if (dark.data[index] === 0)
                {
                    inside.data[y * wide + x] = 1;
                    open++;
                    light += gray.data[index] >= 150 ? 1 : 0;
                }
            }
        }

        let letters = 0;

        for (const hole of findConnectedComponents(inside).components)
        {
            letters += hole.box.x0 > 0 && hole.box.y0 > 0 && hole.box.x1 < wide && hole.box.y1 < tall && hole.area >= 6 ? 1 : 0;
        }

        if (letters >= 3 && 10 * light >= 7 * open)
        {
            boxes.push(box);
        }
    }

    if (boxes.length === 0)
    {
        return { image, grounds: 0 };
    }

    const turned = new Uint8ClampedArray(data);

    for (const box of boxes)
    {
        for (let y = box.y0; y < box.y1; y++)
        {
            for (let x = box.x0; x < box.x1; x++)
            {
                const offset = 4 * (y * width + x);
                const value = 255 - gray.data[y * width + x];

                turned[offset] = value;
                turned[offset + 1] = value;
                turned[offset + 2] = value;
            }
        }
    }

    return { image: { width, height, data: turned }, grounds: boxes.length, boxes };
}

/**
 * Blanks the renders set among a tree: a shaded model or a painting in color with no frame,
 * an irregular shape a tenth of the image's shorter side both ways. Its shading is hundreds
 * of pieces of ink, and its outline traces as branches (Knoll 2019, a 3D render over each
 * of six tips: nineteen tips found, the tree turned the wrong way, no name read).
 * `blankPictures` takes a picture that fills its box; this takes one that does not.
 *
 * The shape is one piece of colored ink once small gaps are closed, filling three tenths to
 * 85 hundredths of its box, textured in its colors (neighboring colored pixels far apart in
 * tone, over a hundredth of it or more), with little black in it. A band or a clade's box
 * is flat; a colored bar is flat and fills its box. And only where the figure has three or
 * more such shapes of one size.
 *
 * @param image - Image.
 * @param maxChroma - Largest channel spread still neutral.
 * @returns The image with such shapes white, and how many there were.
 */
export function blankRenders(image: RgbaImage, maxChroma: number): GroundResult
{
    const { width, height, data } = image;
    const colored: Mask = { width, height, data: new Uint8Array(width * height) };
    let any = 0;

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;
        const strongest = Math.max(data[offset], data[offset + 1], data[offset + 2]);
        const chroma = strongest - Math.min(data[offset], data[offset + 1], data[offset + 2]);

        colored.data[index] = chroma > maxChroma + 10 ? 1 : 0;
        any += colored.data[index];
    }

    const shorter = Math.min(width, height);

    if (any < 0.01 * width * height)
    {
        return { image, grounds: 0 };
    }

    const radius = Math.max(4, Math.round(0.008 * shorter));
    const closed = erode(dilate(colored, radius), radius);
    const labeling = findConnectedComponents(closed);
    const taken = new Array<number>();
    const boxes = new Array<Box>();

    for (let label = 1; label <= labeling.components.length; label++)
    {
        const { box, area } = labeling.components[label - 1];
        const boxWidth = box.x1 - box.x0;
        const boxHeight = box.y1 - box.y0;

        if (Math.min(boxWidth, boxHeight) < 0.1 * shorter || area < 0.3 * boxWidth * boxHeight || area >= 0.85 * boxWidth * boxHeight)
        {
            continue;
        }

        let textured = 0;
        let inked = 0;

        for (let y = box.y0; y < box.y1; y++)
        {
            for (let x = box.x0 + 1; x < box.x1; x++)
            {
                const index = y * width + x;

                if (labeling.labels[index] !== label)
                {
                    continue;
                }

                const strongest = Math.max(data[4 * index], data[4 * index + 1], data[4 * index + 2]);

                inked += colored.data[index] === 0 && strongest < 110 ? 1 : 0;

                if (colored.data[index] === 1 && colored.data[index - 1] === 1)
                {
                    const here = 0.299 * data[4 * index] + 0.587 * data[4 * index + 1] + 0.114 * data[4 * index + 2];
                    const before = 0.299 * data[4 * index - 4] + 0.587 * data[4 * index - 3] + 0.114 * data[4 * index - 2];

                    textured += Math.abs(here - before) >= 25 ? 1 : 0;
                }
            }
        }

        if (100 * textured >= area && 100 * inked < 3 * area)
        {
            taken.push(label);
            boxes.push(box);
        }
    }

    // A figure that sets a render by each tip has several, of one size: three or more,
    // the smallest six tenths as broad as the largest. One such shape, or two, or three of
    // unlike sizes, is a clade's wash, a map or a group of colored bars, and by size,
    // filling and texture alone these are not to be told from a render: taken out on one
    // shape, four figures lost twelve names between them (Zheng 2018, Pinheiro 2018).
    let smallest = Infinity;
    let largest = 0;

    for (const box of boxes)
    {
        const side = Math.min(box.x1 - box.x0, box.y1 - box.y0);

        smallest = Math.min(smallest, side);
        largest = Math.max(largest, side);
    }

    if (taken.length < 3 || 10 * smallest < 6 * largest)
    {
        return { image, grounds: 0 };
    }

    // The shape and its soft rim: what of it is colored, a few pixels out.
    const shapes: Mask = { width, height, data: new Uint8Array(width * height) };

    for (let index = 0; index < width * height; index++)
    {
        shapes.data[index] = taken.includes(labeling.labels[index]) ? 1 : 0;
    }

    const grown = dilate(shapes, 3);
    const blanked = new Uint8ClampedArray(data);

    for (let index = 0; index < width * height; index++)
    {
        if (grown.data[index] === 1)
        {
            blanked[4 * index] = 255;
            blanked[4 * index + 1] = 255;
            blanked[4 * index + 2] = 255;
        }
    }

    return { image: { width, height, data: blanked }, grounds: taken.length, boxes };
}

/**
 * Finds a pixel of ink in a box.
 *
 * @param mask - Ink.
 * @param box - The box.
 * @returns The index of its first pixel of ink, or of its first pixel when it holds none.
 */
function findFirstInk(mask: Mask, box: Box): number
{
    for (let y = box.y0; y < box.y1; y++)
    {
        for (let x = box.x0; x < box.x1; x++)
        {
            if (mask.data[y * mask.width + x] === 1)
            {
                return y * mask.width + x;
            }
        }
    }

    return box.y0 * mask.width + box.x0;
}

/**
 * Erases lettering far smaller than the figure's type: the character numbers a program
 * prints over and under the marks on every branch, four or five pixels tall beside names of
 * eighteen. At that size a number is a blot, and the blots are taken for short pieces of
 * line by the hundred (Tschopp 2012, 353 verticals and 169 horizontals for a tree of
 * fourteen tips).
 *
 * The pieces of ink no larger either way than three tenths of the type height are counted
 * against those of the type's own size. Where there are two hundred of them or more, three
 * to each letter-sized piece, they are painted out. A piece joined to a line is part of the
 * line's own piece of ink and is not touched: a mark on a branch stays.
 *
 * @param image - Image.
 * @param typeHeight - The height of the figure's type, in pixels.
 * @param share - The largest such piece, as a share of the type height. Three tenths tells
 *   whether a figure is so lettered; once it is known to be, half takes the taller digits.
 * @returns The image without them, and how many there were.
 */
export function eraseTinyLettering(image: RgbaImage, typeHeight: number, share = 0.3): GroundResult
{
    const { width, height, data } = image;
    const dark: Mask = { width, height, data: new Uint8Array(width * height) };

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;

        dark.data[index] = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < 128 ? 1 : 0;
    }

    const largest = Math.floor(share * typeHeight);
    const tiny = new Array<Box>();
    const beside = new Uint8Array(width * height);
    let letters = 0;

    if (largest < 3)
    {
        return { image, grounds: 0 };
    }

    for (const component of findConnectedComponents(dark).components)
    {
        const side = Math.max(component.box.x1 - component.box.x0, component.box.y1 - component.box.y0);

        if (side <= largest && component.area >= 3)
        {
            tiny.push(component.box);
        }
        else if (side >= 0.7 * typeHeight && side <= 2 * typeHeight)
        {
            letters++;
        }

        // Beside a piece the size of a letter of the type, a small one is the dot of an i
        // or a hyphen, and stays.
        if (side >= 0.5 * typeHeight && side <= 2 * typeHeight)
        {
            const margin = Math.round(0.4 * typeHeight);

            for (let y = Math.max(0, component.box.y0 - margin); y < Math.min(height, component.box.y1 + margin); y++)
            {
                beside.fill(1, y * width + Math.max(0, component.box.x0 - margin), y * width + Math.min(width, component.box.x1 + margin));
            }
        }
    }

    if (tiny.length < 200 || tiny.length < 3 * letters)
    {
        return { image, grounds: 0 };
    }

    // Thin lines of a gray scan come apart at the threshold of ink into bits as small. A
    // bit that is part of a long piece of anything darker than the paper is line, and stays.
    const faint: Mask = { width, height, data: new Uint8Array(width * height) };

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;

        faint.data[index] = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < 215 ? 1 : 0;
    }

    const pieces = findConnectedComponents(faint);
    const erased = new Uint8ClampedArray(data);
    let lettering = 0;

    // Once the figure is known to be so lettered, the gray of a number that left no ink
    // goes as well: a faint piece half a letter one way and no longer than a letter the other.
    if (share > 0.3)
    {
        for (const piece of pieces.components)
        {
            const across = piece.box.x1 - piece.box.x0;
            const down = piece.box.y1 - piece.box.y0;

            if (Math.min(across, down) <= 0.5 * typeHeight && Math.max(across, down) <= typeHeight)
            {
                tiny.push(piece.box);
            }
        }
    }

    for (const box of tiny)
    {
        const label = pieces.labels[findFirstInk(dark, box)];
        const piece = label > 0 ? pieces.components[label - 1].box : box;

        if (Math.max(piece.x1 - piece.x0, piece.y1 - piece.y0) >= 3 * typeHeight)
        {
            continue;
        }

        if (beside[box.y0 * width + box.x0] === 1 || beside[(box.y1 - 1) * width + box.x1 - 1] === 1)
        {
            continue;
        }

        lettering++;

        // Two pixels more each way: lettering this small is mostly gray around its ink.
        for (let y = Math.max(0, box.y0 - 2); y < Math.min(height, box.y1 + 2); y++)
        {
            for (let x = Math.max(0, box.x0 - 2); x < Math.min(width, box.x1 + 2); x++)
            {
                // Only what is not part of a larger piece beside it.
                if (dark.data[y * width + x] === 1 && (x < box.x0 || x >= box.x1 || y < box.y0 || y >= box.y1))
                {
                    continue;
                }

                erased[4 * (y * width + x)] = 255;
                erased[4 * (y * width + x) + 1] = 255;
                erased[4 * (y * width + x) + 2] = 255;
            }
        }
    }

    return { image: { width, height, data: erased }, grounds: lettering };
}

/**
 * Fewest marks on the branches for a figure to be drawn with them.
 */
const fewestMarks = 30;

/**
 * Takes the marks off the lines of a tree: small circles, open or solid, set in rows along
 * the branches for the characters that change on them. An open circle breaks its branch for
 * its own breadth, and a row of them leaves the branch in pieces no longer than a line is
 * thick (Tschopp 2012, about two hundred of them).
 *
 * The open marks are filled first. They are not looked for as closed holes: on a scan the
 * outline of a circle a pixel thick is open in places. A pixel of ground is filled where
 * the ink of the drawing's lines, of a piece many letters long, closes it in along its row
 * and along its column both, within half the type height. Lettering is not ink of the
 * lines, and is left. Each mark, then a solid dot, is taken off its line, and the line is
 * drawn through where it stood.
 *
 * @param image - Image.
 * @param typeHeight - The height of the figure's type, in pixels.
 * @returns The image with the marks gone, and how many there were; the given image with
 *   fewer than thirty.
 */
export function removeBranchMarks(image: RgbaImage, typeHeight: number): GroundResult
{
    const { width, height, data } = image;
    const dark: Mask = { width, height, data: new Uint8Array(width * height) };

    for (let index = 0; index < width * height; index++)
    {
        const offset = 4 * index;

        // Anything darker than the paper: the outline of a mark a pixel thick is gray.
        dark.data[index] = 0.299 * data[offset] + 0.587 * data[offset + 1] + 0.114 * data[offset + 2] < 215 ? 1 : 0;
    }

    // The lines: the ink of pieces many letters long, a pixel's gap closed for the search.
    const grown = dilate(dark, 1);
    const pieces = findConnectedComponents(grown);
    const longest = 8 * typeHeight;
    const lines = new Uint8Array(width * height);

    for (let index = 0; index < width * height; index++)
    {
        const label = pieces.labels[index];

        if (dark.data[index] === 1 && label > 0)
        {
            const { box } = pieces.components[label - 1];

            lines[index] = Math.max(box.x1 - box.x0, box.y1 - box.y0) >= longest ? 1 : 0;
        }
    }

    const widest = Math.round(0.5 * typeHeight);
    const solid = new Uint8Array(width * height);
    const bridged = new Uint8Array(width * height);
    let count = 0;

    solid.set(lines);

    // A pixel of ground is inside a mark where line ink closes it in along its row and
    // along its column both. Between two marks on a branch it is closed in one way only.
    for (const alongX of [true, false])
    {
        const rows = alongX ? height : width;
        const length = alongX ? width : height;

        for (let row = 0; row < rows; row++)
        {
            let last = -1;

            for (let position = 0; position < length; position++)
            {
                const index = alongX ? row * width + position : position * width + row;

                if (dark.data[index] === 0)
                {
                    continue;
                }

                if (lines[index] === 1 && last >= 0 && position - last - 1 >= 2 && position - last - 1 <= widest)
                {
                    for (let between = last + 1; between < position; between++)
                    {
                        const at = alongX ? row * width + between : between * width + row;

                        if (alongX)
                        {
                            bridged[at] = 1;
                        }
                        else if (bridged[at] === 1)
                        {
                            solid[at] = 1;
                            count++;
                        }
                    }
                }

                last = lines[index] === 1 ? position : -1;
            }
        }
    }

    if (count === 0)
    {
        return { image, grounds: 0 };
    }

    // Each mark is now a solid dot on its line, and is taken off it: the length of the run
    // of ink through every pixel, along its row and along its column. A line is long one
    // way and thin the other, on a curve thin both ways; a dot is neither long nor thin
    // either way.
    const across = new Uint16Array(width * height);
    const down = new Uint16Array(width * height);

    for (let y = 0; y < height; y++)
    {
        let start = -1;

        for (let x = 0; x <= width; x++)
        {
            const on = x < width && solid[y * width + x] === 1;

            if (on && start < 0)
            {
                start = x;
            }
            else if (!on && start >= 0)
            {
                across.fill(Math.min(65535, x - start), y * width + start, y * width + x);
                start = -1;
            }
        }
    }

    for (let x = 0; x < width; x++)
    {
        let start = -1;

        for (let y = 0; y <= height; y++)
        {
            const on = y < height && solid[y * width + x] === 1;

            if (on && start < 0)
            {
                start = y;
            }
            else if (!on && start >= 0)
            {
                for (let row = start; row < y; row++)
                {
                    down[row * width + x] = Math.min(65535, y - start);
                }

                start = -1;
            }
        }
    }

    // How thick a line is: the commonest run the short way through the long runs.
    const thicknesses = new Uint32Array(64);

    for (let index = 0; index < width * height; index++)
    {
        if (across[index] >= 3 * typeHeight && down[index] < 64)
        {
            thicknesses[down[index]]++;
        }
        else if (down[index] >= 3 * typeHeight && across[index] < 64)
        {
            thicknesses[across[index]]++;
        }
    }

    let thickness = 1;

    for (let value = 1; value < 64; value++)
    {
        thickness = thicknesses[value] > thicknesses[thickness] ? value : thickness;
    }

    const least = thickness + 3;
    const redrawn = new Uint8ClampedArray(data);
    const dots: Mask = { width, height, data: new Uint8Array(width * height) };

    function paint(index: number, value: number): void
    {
        redrawn[4 * index] = value;
        redrawn[4 * index + 1] = value;
        redrawn[4 * index + 2] = value;
    }

    for (let index = 0; index < width * height; index++)
    {
        if (solid[index] === 0)
        {
            continue;
        }

        const dot = across[index] >= least && across[index] <= typeHeight && down[index] >= least && down[index] <= typeHeight;
        // The line's own rows or columns where they pass through a dot: long one way, and
        // as broad as the dot the other. The middle of the short run is kept.
        const level = across[index] > typeHeight && down[index] >= least && down[index] <= typeHeight;
        const upright = down[index] > typeHeight && across[index] >= least && across[index] <= typeHeight;

        if (dot)
        {
            paint(index, 255);
            dots.data[index] = 1;
        }
        else if (level || upright)
        {
            const step = level ? width : 1;
            const run = level ? down[index] : across[index];
            let start = index;
            let offset = 0;

            while (offset < run && start - step >= 0 && solid[start - step] === 1)
            {
                start -= step;
                offset++;
            }

            const first = Math.floor((run - thickness) / 2);

            paint(index, offset >= first && offset < first + thickness ? 0 : 255);
        }
        else if (dark.data[index] === 0)
        {
            paint(index, 0);
        }
    }

    // The marks: what was taken off, in pieces half a mark each, one over the line and
    // one under it. A few such pieces are found on any drawing, where a line thickens or a
    // node has a dot; the marks of a figure drawn with them are all of one size, and six
    // in ten of the pieces must be as broad as the commonest, to a pixel.
    const breadths = new Uint32Array(Math.ceil(typeHeight) + 2);
    let halves = 0;

    for (const component of findConnectedComponents(dots).components)
    {
        const across = component.box.x1 - component.box.x0;
        const down = component.box.y1 - component.box.y0;

        if (Math.max(across, down) >= least && Math.min(across, down) >= 3 && Math.max(across, down) <= typeHeight)
        {
            breadths[Math.max(across, down)]++;
            halves++;
        }
    }

    let alike = 0;

    for (let breadth = 1; breadth + 1 < breadths.length; breadth++)
    {
        alike = Math.max(alike, breadths[breadth - 1] + breadths[breadth] + breadths[breadth + 1]);
    }

    const marks = 10 * alike >= 6 * halves ? Math.floor(halves / 2) : 0;

    return marks < fewestMarks ? { image, grounds: 0 } : { image: { width, height, data: redrawn }, grounds: marks };
}
