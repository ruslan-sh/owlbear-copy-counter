import type { Descendant, Element, FormattedText, Image, Item, RichText } from "@owlbear-rodeo/sdk";
import type { Settings } from "./scene-state";

const TRAILING_DIGITS = /(\d+)$/;

type ParsedLabel = {
  base: string;
  suffix: number | undefined;
  suffixLength: number;
};

export function isToken(item: Item): item is Image {
  return item.type === "IMAGE" && (item.layer === "CHARACTER" || item.layer === "MOUNT");
}

export function hasLabel(item: Image): boolean {
  return typeof item.text.plainText === "string" && item.text.plainText.trim().length > 0;
}

export function getLabel(item: Image): string {
  return item.text.plainText;
}

function parseLabel(label: string): ParsedLabel {
  const trimmed = label.trim();
  const match = TRAILING_DIGITS.exec(trimmed);
  if (!match) return { base: trimmed, suffix: undefined, suffixLength: 0 };

  const digits = match[1];
  const suffix = Number(digits);
  return {
    base: trimmed.slice(0, -digits.length).trim(),
    suffix: Number.isSafeInteger(suffix) && suffix > 0 ? suffix : undefined,
    suffixLength: digits.length,
  };
}

function isElement(node: Descendant): node is Element {
  return "children" in node;
}

function cloneNode(node: Descendant): Descendant {
  if (!isElement(node)) return { ...node };
  return { ...node, children: node.children.map(cloneNode) };
}

function collectTextNodes(nodes: Descendant[], output: FormattedText[]): void {
  for (const node of nodes) {
    if (isElement(node)) collectTextNodes(node.children, output);
    else output.push(node);
  }
}

function replaceRichTextSuffix(
  richText: RichText,
  suffixLength: number,
  replacement: string,
  fullLabel: string,
): RichText {
  const result = richText.map(cloneNode);
  const leaves: FormattedText[] = [];
  collectTextNodes(result, leaves);

  for (const leaf of leaves) {
    leaf.text = leaf.text.trimStart();
    if (leaf.text.length > 0) break;
  }

  function trimEnd(): void {
    for (let index = leaves.length - 1; index >= 0; index -= 1) {
      const leaf = leaves[index];
      leaf.text = leaf.text.trimEnd();
      if (leaf.text.length > 0) break;
    }
  }

  trimEnd();
  const lastLeaf = leaves.slice().reverse().find((leaf) => leaf.text.length > 0);
  if (!lastLeaf) return [{ type: "paragraph", children: [{ text: fullLabel }] }];

  let remaining = suffixLength;
  for (let index = leaves.length - 1; index >= 0 && remaining > 0; index -= 1) {
    const leaf = leaves[index];
    if (!leaf.text) continue;
    const digits = TRAILING_DIGITS.exec(leaf.text)?.[0] ?? "";
    if (!digits) break;
    const remove = Math.min(remaining, digits.length);
    leaf.text = leaf.text.slice(0, -remove);
    remaining -= remove;
  }

  trimEnd();
  lastLeaf.text += replacement;
  return result;
}

function numberedLabel(base: string, number: number): string {
  return `${base}${base.length > 0 ? " " : ""}${number}`;
}

export function planNumbering(
  items: readonly Image[],
  copies: readonly Image[],
  mode: Settings["mode"],
  counters: ReadonlyMap<string, number>,
): { labels: Map<string, string>; counters: Map<string, number> } {
  const nextCounters = new Map(counters);
  const labels = new Map<string, string>();
  const incomingIds = new Set(copies.map((copy) => copy.id));
  const usedByBase = new Map<string, Set<number>>();

  if (mode === "gap") {
    for (const item of items) {
      if (incomingIds.has(item.id) || !hasLabel(item)) continue;
      const parsed = parseLabel(item.text.plainText);
      if (parsed.suffix === undefined) continue;
      let used = usedByBase.get(parsed.base);
      if (!used) {
        used = new Set();
        usedByBase.set(parsed.base, used);
      }
      used.add(parsed.suffix);
    }
  }

  for (const copy of copies) {
    if (!hasLabel(copy)) continue;
    const parsed = parseLabel(copy.text.plainText);
    let number: number;

    if (mode === "continuous") {
      const lastUsed = nextCounters.get(parsed.base) ?? 0;
      if (lastUsed >= Number.MAX_SAFE_INTEGER) continue;
      number = lastUsed + 1;
      nextCounters.set(parsed.base, number);
    } else {
      const used = usedByBase.get(parsed.base) ?? new Set<number>();
      number = 1;
      while (used.has(number) && number < Number.MAX_SAFE_INTEGER) number += 1;
      if (used.has(number)) continue;
      used.add(number);
      usedByBase.set(parsed.base, used);
    }

    labels.set(copy.id, numberedLabel(parsed.base, number));
  }

  return { labels, counters: nextCounters };
}

export function setLabel(item: Image, label: string): void {
  const parsed = parseLabel(item.text.plainText);
  const replacement = label.slice(parsed.base.length);
  item.text = {
    ...item.text,
    richText: replaceRichTextSuffix(
      item.text.richText,
      parsed.suffixLength,
      replacement,
      label,
    ),
    plainText: label,
  };
}
