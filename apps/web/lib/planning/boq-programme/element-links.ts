// Element-aware link choice for the BOQ-driven programme (integration review 00-26-06-19, gap G2). Pure, no I/O.
//
// One BOQ item (work item) can be linked to activities for different structural elements, each at its own share:
// "Rebar cut, bend, fix" -> Column 100 %, Beam 100 %, Slab bottom 60 % + top 40 %, Pile cap 70 % + Ground beam 30 % ...
// Those shares are meant within one element. Applied to every BOQ line they counted each line several times
// (reinforcement mapped at 700 %). A BOQ line names its element ("Reinforcement to B1 columns"), so:
//   1. read the elements the line names (its description; when that names none, its sub-element / section);
//   2. keep the links whose activity names one of them, plus activities that name no element (sequential trades such as
//      frame + glazing each take the full quantity and are left as they are);
//   3. when the kept element links span two or more elements and add up to more than 100 %, scale them to 100 % so a
//      line covering "pile caps and ground beams" or "roof slab and beams" is shared, never counted twice.
// When the line names no element that any activity has, every link is kept as before and the caller warns.

export type StructuralElement =
  | "pile_cap" | "ground_beam" | "retaining_wall" | "shear_wall" | "footing" | "raft"
  | "column" | "beam" | "slab" | "stair" | "wall" | "basement" | "roof";

// Specific phrases first: a matched phrase is removed before the generic words are looked for,
// so "ground beams" never also counts as "beams" and "lift/stair cores" never as "stair".
const PATTERNS: readonly (readonly [StructuralElement, RegExp])[] = [
  ["pile_cap", /\bpile\s*caps?\b/g],
  ["ground_beam", /\bground\s*beams?\b/g],
  ["retaining_wall", /\bretaining\s+walls?\b/g],
  ["shear_wall", /\b(?:lift|stair)(?:\s*\/\s*(?:lift|stair))?\s+cores?\b/g],
  ["shear_wall", /\b(?:shear|core)\s+walls?\b/g],
  ["shear_wall", /\bshear\b/g],
  ["footing", /\bfootings?\b/g],
  ["raft", /\braft\b/g],
  ["column", /\bcolumns?\b/g],
  ["beam", /\bbeams?\b/g],
  ["slab", /\bslabs?\b/g],
  ["stair", /\bstair(?:case)?s?\b/g],
  ["wall", /\bwalls?\b/g],
  ["basement", /\bbasements?\b/g],
  ["roof", /\broofs?\b/g],
];

/** A specific element also answers to its generic word: "walls" covers retaining and shear walls. */
const PARENT: Partial<Record<StructuralElement, StructuralElement>> = { retaining_wall: "wall", shear_wall: "wall" };

/** The structural elements a text names. */
export function elementsIn(text: string | null | undefined): Set<StructuralElement> {
  const found = new Set<StructuralElement>();
  let rest = ` ${(text ?? "").toLowerCase()} `;
  for (const [element, re] of PATTERNS) {
    re.lastIndex = 0;
    if (re.test(rest)) {
      found.add(element);
      re.lastIndex = 0;
      rest = rest.replace(re, " ");
    }
  }
  return found;
}

function covers(lineElements: Set<StructuralElement>, element: StructuralElement): boolean {
  if (lineElements.has(element)) return true;
  const parent = PARENT[element];
  if (parent && lineElements.has(parent)) return true;
  // the line names the specific element, the activity only the generic one
  return element === "wall" && [...lineElements].some((e) => PARENT[e] === "wall");
}

export interface ElementLinkInput { masterId: string; sharePct: number }

export interface ElementLinkChoice<L extends ElementLinkInput> {
  /** Links to use, with sharePct adjusted where a multi-element line had to be scaled to 100 %. */
  links: L[];
  /** The line's element could not be told apart and element links add up to more than 100 %. */
  ambiguous: boolean;
  /** Links were dropped or scaled. */
  changed: boolean;
}

/**
 * Chooses the links a BOQ line uses. `text` is the line description; `hint` its sub-element / sub-section / section,
 * used only when the description names no element. `masterName` gives each link's activity name.
 */
export function chooseElementLinks<L extends ElementLinkInput>(
  text: string,
  hint: string | null | undefined,
  links: readonly L[],
  masterName: (masterId: string) => string,
): ElementLinkChoice<L> {
  const tagged = links.map((link) => ({ link, elements: elementsIn(masterName(link.masterId)) }));
  const elementLinks = tagged.filter((t) => t.elements.size > 0);
  const elementShare = elementLinks.reduce((s, t) => s + t.link.sharePct, 0);
  // nothing to choose between: no element activities, or they already share the line within 100 %
  if (elementLinks.length < 2 || elementShare <= 100.0001) return { links: [...links], ambiguous: false, changed: false };

  let lineElements = elementsIn(text);
  const matches = (els: Set<StructuralElement>) => elementLinks.filter((t) => [...t.elements].some((e) => covers(els, e)));
  let kept = matches(lineElements);
  if (!kept.length && hint) {
    lineElements = elementsIn(hint);
    kept = matches(lineElements);
  }
  if (!kept.length) return { links: [...links], ambiguous: true, changed: false };

  const keptShare = kept.reduce((s, t) => s + t.link.sharePct, 0);
  const groups = new Set(kept.map((t) => [...t.elements].sort().join("+")));
  const scale = groups.size > 1 && keptShare > 100.0001 ? 100 / keptShare : 1;
  const keep = new Set(kept.map((t) => t.link));
  const out: L[] = [];
  for (const t of tagged) {
    if (t.elements.size === 0) out.push(t.link);
    else if (keep.has(t.link)) out.push(scale === 1 ? t.link : { ...t.link, sharePct: t.link.sharePct * scale });
  }
  return { links: out, ambiguous: false, changed: out.length !== links.length || scale !== 1 };
}
