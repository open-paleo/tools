import assert from "node:assert/strict";
import { test } from "node:test";

import { compareNames, computeLevenshtein, matchKnownName, matchName, normalizeName } from "../src/core/matching.ts";
import { cleanSupportText, cleanTaxonText, dropRankNote, isNameText, chooseMatch, isBoxedCladeName, matchCladeName } from "../src/core/labels.ts";

const names = ["Cumnoria_prestwichii", "Uteodon_aphanoecetes", "Fostoria_dhimbangunmal", "Rhabdodon_sp1", "Rhabdodon_priscus", "Dryosaurus"];

test("computeLevenshtein and normalizeName behave", () =>
{
    assert.equal(computeLevenshtein("kitten", "sitting"), 3);
    assert.equal(normalizeName("Rhabdodon sp.1"), "rhabdodon sp 1");
});

test("figure spellings match matrix spellings", () =>
{
    assert.equal(matchName("Cumnoria prestwichi", names)?.name, "Cumnoria_prestwichii");
    assert.equal(matchName("Uteodon aphanooecetes", names)?.name, "Uteodon_aphanoecetes");
    assert.equal(matchName("Fostoria dhinbangunmal", names)?.name, "Fostoria_dhimbangunmal");
    assert.equal(matchName("Rhabdodon sp.1", names)?.name, "Rhabdodon_sp1");
    assert.ok(matchName("Rhabdodon sp.1", names)?.accepted);
});

test("garbage is not accepted", () =>
{
    const match = matchName("DYSALOTOSAURINAE", names);
    assert.ok(match !== null);
    assert.equal(match.accepted, false);
    assert.equal(matchName("", names), null);
});

test("label cleaners strip decoration", () =>
{
    assert.equal(cleanTaxonText("— Dryosaurus -—"), "Dryosaurus");
    assert.equal(cleanTaxonText("Chakisaurus ‘nekul."), "Chakisaurus nekul.");
    assert.equal(cleanTaxonText("= Rhabdodon sp.1 ="), "Rhabdodon sp.1");
    assert.equal(cleanSupportText("7/804"), "7/804");
    assert.equal(cleanSupportText("—1/77"), "1/77");
    assert.equal(cleanSupportText("l8/1OO"), "18/100");
});

test("genus-only and abbreviated-genus forms match the full name", () =>
{
    const names = ["Dacentrurus armatus", "Stegosaurus homheni", "Stegosaurus mjosi", "Scelidosaurus"];
    assert.equal(matchName("Dacentrurus", names)?.name, "Dacentrurus armatus");
    assert.ok(matchName("Dacentrurus", names)?.accepted);
    assert.equal(matchName("S. homheni", names)?.name, "Stegosaurus homheni");
    assert.ok(matchName("S. homheni", names)?.accepted);
    assert.equal(matchName("S. mjosi", names)?.name, "Stegosaurus mjosi");
    assert.equal(matchName("Scelidosaurus", names)?.name, "Scelidosaurus");
});

test("a binomial read matches a genus-only list entry", () =>
{
    const names = ["Stegosaurus", "Haya", "Thescelosaurus", "Othnielosaurus"];
    assert.equal(matchName("Stegosaurus stenops", names)?.name, "Stegosaurus");
    assert.ok(matchName("Stegosaurus stenops", names)?.accepted);
    assert.equal(matchName("Haya griva", names)?.name, "Haya");
    assert.equal(matchName("Thescelosaurus", names)?.name, "Thescelosaurus");
});

test("names sharing a generic ending are compared by their stems", () =>
{
    assert.ok(compareNames("thescelosaurus", "herrerasaurus") < 0.5);
    assert.ok(compareNames("quranosaurus", "ouranosaurus") > 0.8);
    assert.ok(!matchName("Thescelosaurus", ["Herrerasaurus", "Sanjuansaurus", "Haya"])?.accepted);
});

test("known taxa accept exact names despite their species, and only clear near misses", () =>
{
    const known = ["Thescelosaurus", "Thescelosaurus neglectus", "Thescelosaurus assiniboiensis", "Tenontosaurus", "Zalmoxes", "Zalmoxes robustus", "Zalmoxes robustum"];
    const exact = matchKnownName("Thescelosaurus", known);
    assert.ok(exact !== null && exact.accepted);
    assert.equal(exact.name, "Thescelosaurus");
    assert.equal(exact.source, "known");
    const species = matchKnownName("Thescelosaurus neqlectus", known);
    assert.ok(species !== null && species.accepted);
    assert.equal(species.name, "Thescelosaurus neglectus");
    const nearMiss = matchKnownName("Tenontosaurs", known);
    assert.ok(nearMiss !== null && nearMiss.accepted);
    assert.equal(nearMiss.name, "Tenontosaurus");
    // Two species one letter apart leave no margin; the read falls back to the genus.
    const ambiguous = matchKnownName("Zalmoxes robustu", known);
    assert.ok(ambiguous !== null && ambiguous.accepted);
    assert.equal(ambiguous.name, "Zalmoxes");
    const unlistedSpecies = matchKnownName("Zalmoxes sp.", known);
    assert.ok(unlistedSpecies !== null && unlistedSpecies.accepted);
    assert.equal(unlistedSpecies.name, "Zalmoxes");
    assert.equal(matchKnownName("Zalmoxes", []), null);
});

test("a clade name at a node is told from a support value", () =>
{
    assert.equal(isNameText("Dryomorpha"), true);
    assert.equal(isNameText("Clade A"), true);
    assert.equal(isNameText("100"), false);
    assert.equal(isNameText("0.98"), false);
    assert.equal(isNameText("87/5"), false);
    assert.equal(isNameText("lOO"), false);
});

test("a species read correctly is kept when the known taxa hold only its genus", () =>
{
    const known = ["Zalmoxes", "Zalmoxes robustus", "Tenontosaurus tilletti"];
    assert.equal(chooseMatch("Zalmoxes shqiperorum", [], known)?.name, "Zalmoxes shqiperorum");
    assert.equal(chooseMatch("Zalmoxes robustus", [], known)?.name, "Zalmoxes robustus");
    assert.equal(chooseMatch("Zalmoxes", [], known)?.name, "Zalmoxes");
    // The paper's own list is authoritative: a genus-only entry there names the tip.
    assert.equal(chooseMatch("Zalmoxes shqiperorum", ["Zalmoxes"], known)?.name, "Zalmoxes");
});

test("an indeterminate species stays on a genus the known taxa supplied", () =>
{
    const known = ["Rhabdodon", "Rhabdodon priscus"];
    assert.equal(chooseMatch("Rhabdodon sp.", [], known)?.name, "Rhabdodon sp.");
    assert.equal(chooseMatch("Rhabdodon sp. 1", [], known)?.name, "Rhabdodon sp. 1");
    assert.equal(chooseMatch("Rhabdodon sp.1", [], known)?.name, "Rhabdodon sp.1");
    assert.equal(chooseMatch("Rhabdodon sp 2", [], known)?.name, "Rhabdodon sp 2");
    assert.equal(chooseMatch("Rhabdodon priscus", [], known)?.name, "Rhabdodon priscus");
});

test("a clade's name on a colored box is told from a tip's name", () =>
{
    const known = ["Fostoria", "Gobivenator", "Corythosaurus intermedius"];
    assert.equal(isBoxedCladeName("DRYOSAURIDAE", [], known), true);
    assert.equal(isBoxedCladeName("Dysalotosaurinae", [], known), true);
    assert.equal(isBoxedCladeName("Iguanodontia", [], known), true);
    assert.equal(isBoxedCladeName("Ornithopoda", [], known), true);
    assert.equal(isBoxedCladeName("Fostoria", [], known), false);
    assert.equal(isBoxedCladeName("Gobivenator", [], known), false);
    assert.equal(isBoxedCladeName("Corythosaurus intermedius (C)", [], known), false);
    assert.equal(isBoxedCladeName("LATE CRETACEOUS", [], known), false);
});

test("a capital O read as Q, or I as l, still finds its name among the known taxa", () =>
{
    const known = ["Ouranosaurus", "Iguanodon", "Qantassaurus", "Lurdusaurus", "Uteodon"];
    assert.equal(chooseMatch("Quranosaurus", [], known)?.name, "Ouranosaurus");
    assert.equal(chooseMatch("Quranosaurus", [], known)?.accepted, true);
    assert.equal(chooseMatch("lguanodon", [], known)?.name, "Iguanodon");
    assert.equal(chooseMatch("Qantassaurus", [], known)?.name, "Qantassaurus");
    assert.equal(chooseMatch("Lurdusaurus", [], known)?.name, "Lurdusaurus");
});

test("qualifiers of open nomenclature stay on a name from the known taxa", () =>
{
    const known = ["Rhabdodon", "Rhabdodon priscus", "Iguanodon", "Iguanodon bernissartensis"];
    assert.equal(chooseMatch("Rhabdodon indet.", [], known)?.name, "Rhabdodon indet.");
    assert.equal(chooseMatch("Rhabdodon sp. indet.", [], known)?.name, "Rhabdodon sp. indet.");
    assert.equal(chooseMatch("Rhabdodon cf. priscus", [], known)?.name, "Rhabdodon cf. priscus");
    assert.equal(chooseMatch("Iguanodon aff. bernissartensis", [], known)?.name, "Iguanodon aff. bernissartensis");
    assert.equal(chooseMatch("cf. Iguanodon bernissartensis", [], known)?.name, "cf. Iguanodon bernissartensis");
    assert.equal(chooseMatch("Iguanodon bernissartensis", [], known)?.name, "Iguanodon bernissartensis");
});

test("a clade's name is mended from the known clades and keeps its capitals", () =>
{
    const clades = ["Diplodocoidea", "Diplodocidae", "Dryosauridae", "Hadrosauridae", "Hadrosauroidea"];
    assert.equal(matchCladeName("Ciplodocoidea", clades)?.name, "Diplodocoidea");
    assert.equal(matchCladeName("DRYOSAURIDAF", clades)?.name, "DRYOSAURIDAE");
    assert.equal(matchCladeName("Hadrosauridae", clades)?.name, "Hadrosauridae");
    assert.equal(matchCladeName("Rhabdodontidae 87", clades), null);
    assert.equal(matchCladeName("Stegosauria", clades), null);
    assert.equal(matchCladeName("Dryosauridae", []), null);
    // A tip that is a collapsed clade is mended too, and a genus is never taken for a clade.
    assert.equal(chooseMatch("HADROSAURIDAF", [], ["Hadrosaurus"], clades)?.name, "HADROSAURIDAE");
    assert.equal(chooseMatch("Dryosaurus", [], ["Dryosaurus"], clades)?.name, "Dryosaurus");
});

test("abbreviations of nomenclature are no part of a name", () =>
{
    const list = ["Riojasaurus", "Aus bus", "Aus eus", "Cus dus"];

    assert.equal(dropRankNote("Riojasauridae tax. nov."), "Riojasauridae");
    assert.equal(dropRankNote("Aus bus gen. et sp. nov."), "Aus bus");
    assert.equal(dropRankNote("Neosauropoda clade nov."), "Neosauropoda");
    assert.equal(dropRankNote("Aus sp."), "Aus sp.");
    assert.equal(dropRankNote("Tawa hallae"), "Tawa hallae");

    // A family named for a genus of the list is not that genus, with or without its note.
    assert.notEqual(chooseMatch("Riojasauridae tax. nov.", list, [])?.name, "Riojasaurus");

    for (const label of ["Aus bus gen. et sp. nov.", "Aus bus comb. nov.", "Aus bus nom. dub.", "Aus bus stat. nov."])
    {
        const match = chooseMatch(label, list, []);
        assert.ok(match !== null && match.accepted && match.name === "Aus bus", label);
    }
});

test("a listed name with a note in brackets after it is that name", () =>
{
    const names = ["MOR 3011", "MOR 3010", "MOR 3027", "MOR 3081", "MOR 1120"];
    const match = chooseMatch("MOR 3011 (m3)", names, []);

    assert.equal(match?.name, "MOR 3011");
    assert.equal(match?.accepted, true);

    // A note after a name the list does not hold changes nothing.
    assert.notEqual(chooseMatch("MOR 9999 (m3)", names, [])?.accepted, true);
});

test("a specimen number in capitals with a letter misread is matched to the paper's list", () =>
{
    // Capitals alone are a clade's name, kept as printed unless the list has it exactly.
    assert.equal(chooseMatch("ZALMOXIDAF", ["Zalmoxes"], [])?.accepted ?? false, false); // cspell:disable-line

    // With a digit among them they are a specimen's number, and a misread letter is a typo.
    assert.equal(chooseMatch("AQODF 836", ["AODF 836", "Diamantinasaurus"], [])?.name, "AODF 836");
    assert.equal(chooseMatch("ISIR306 C", ["ISIR306c", "Zalmoxes robustus"], [])?.name, "ISIR306c");
    assert.equal(chooseMatch("ISIR306 C", ["ISIR306c", "Zalmoxes robustus"], [])?.accepted, true);
});

test("a species the known taxa do not hold stays as read, with what the figure prints after it", () =>
{
    const known = ["Zalmoxes", "Zalmoxes robustus"];

    // A place after the species, and a note in brackets.
    assert.equal(chooseMatch("Zalmoxes shqiperorum Mongolia", [], known)?.name, "Zalmoxes shqiperorum Mongolia");
    assert.equal(chooseMatch("Zalmoxes shqiperorum (A)", [], known)?.name, "Zalmoxes shqiperorum (A)");

    // A mark read as letters after the genus is no species, and a scrap after one is dropped.
    assert.equal(chooseMatch("Zalmoxes oul", [], known)?.name, "Zalmoxes");
    assert.equal(chooseMatch("Zalmoxes shqiperorum J", [], known)?.name, "Zalmoxes shqiperorum");
});

// cspell:disable
test("a known name is taken for a read that lost its capital or differs in look-alike letters", () =>
{
    const known = ["Buitreraptor", "Guaibasaurus", "Indosaurus", "Isanosaurus", "Agilisaurus", "Coelophysis"];

    assert.equal(chooseMatch("uitreraptor", [], known)?.name, "Buitreraptor");
    assert.equal(chooseMatch("uitreraptor", [], known)?.accepted, true);
    assert.equal(chooseMatch("Gualbasaurus", [], known)?.name, "Guaibasaurus");
    assert.equal(chooseMatch("Gualbasaurus", [], known)?.accepted, true);
    assert.equal(chooseMatch("Indosanrus", [], known)?.accepted, true);

    // A name read right that is a letter from another taxon's is not mended into it.
    assert.equal(chooseMatch("Pisanosaurus", [], known)?.accepted ?? false, false);
    assert.equal(chooseMatch("Asilisaurus", [], known)?.accepted ?? false, false);
    assert.equal(chooseMatch("Eucoelophysis", [], known)?.accepted ?? false, false);
});
// cspell:enable

// The reads below are misreadings. cspell:disable
test("matchName: a word of m's before a name, the end of a thick branch, is set aside", () =>
{
    const list = ["Neovenator", "Teleocrater", "Tawa", "Yi", "Yixianornis"];
    const match = matchName("mm \\leovenator", list);

    assert.equal(match?.name, "Neovenator");
    assert.equal(match?.accepted, true);
    assert.equal(matchName("mm Tawa", list)?.similarity, 1);
});

test("matchName: a name of two letters read with a small L for its i is that name", () =>
{
    const list = ["Neovenator", "Tawa", "Yi", "Yixianornis"];
    const match = matchName("Yl", list);

    assert.equal(match?.name, "Yi");
    assert.equal(match?.accepted, true);
    assert.equal(matchName("Yl", ["Neovenator", "Tawa", "Yixianornis"])?.accepted, false);
});
// cspell:enable

test("a short word read after a specimen's number is set aside when the rest is the name", () =>
{
    const names = ["UA 31", "R4947", "0210+5406", "1930"];
    const match = matchName("UA31 LR", names);

    assert.equal(match?.name, "UA 31");
    assert.equal(match?.accepted, true);
    assert.equal(matchName("AF", names)?.accepted, false);
});
