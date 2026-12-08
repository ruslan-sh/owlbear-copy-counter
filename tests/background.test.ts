import type { Image, Item, Metadata } from "@owlbear-rodeo/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RESET_KEY, SETTINGS_KEY, SOURCE_KEY } from "../src/scene-state";

const scene = vi.hoisted(() => ({
  items: [] as Item[],
  metadata: {} as Metadata,
  roomMetadata: {} as Metadata,
  roomMetadataChanged: (_metadata: Metadata) => {},
  readyChanged: (_ready: boolean) => {},
  itemsChanged: (_items: Item[]) => {},
  metadataChanged: (_metadata: Metadata) => {},
}));

vi.mock("@owlbear-rodeo/sdk", () => ({
  isImage: (item: Item) => item.type === "IMAGE",
  isFormattedText: (node: object) => "text" in node,
  isElement: (node: object) => "children" in node,
  default: {
    onReady: (fn: () => void) => fn(),
    player: {
      getConnectionId: async () => "connection",
      getRole: async () => "GM",
      onChange: () => {},
    },
    party: { getPlayers: async () => [], onChange: () => {} },
    room: {
      getMetadata: async () => structuredClone(scene.roomMetadata),
      onMetadataChange: (fn: typeof scene.roomMetadataChanged) => { scene.roomMetadataChanged = fn; },
    },
    scene: {
      isReady: async () => true,
      onReadyChange: (fn: typeof scene.readyChanged) => { scene.readyChanged = fn; },
      getMetadata: async () => structuredClone(scene.metadata),
      setMetadata: async (patch: Metadata) => {
        Object.assign(scene.metadata, patch);
        scene.metadataChanged(scene.metadata);
      },
      onMetadataChange: (fn: typeof scene.metadataChanged) => { scene.metadataChanged = fn; },
      items: {
        getItems: async () => structuredClone(scene.items),
        updateItems: async (ids: string[], update: (items: Item[]) => void) => {
          update(scene.items.filter((item) => ids.includes(item.id)));
          scene.itemsChanged(scene.items);
        },
        onChange: (fn: typeof scene.itemsChanged) => { scene.itemsChanged = fn; },
      },
    },
  },
}));

function token(id: string, label: string): Image {
  return {
    id,
    name: "Asset name",
    type: "IMAGE",
    layer: "CHARACTER",
    image: { url: "https://example.com/witch.png", width: 100, height: 100, mime: "image/png" },
    grid: { dpi: 100, offset: { x: 0, y: 0 } },
    visible: true,
    locked: false,
    createdUserId: "creator",
    lastModified: "",
    lastModifiedUserId: "creator",
    zIndex: 0,
    position: { x: 0, y: 0 },
    rotation: 0,
    scale: { x: 1, y: 1 },
    metadata: {},
    textItemType: "LABEL",
    text: {
      type: "RICH",
      plainText: label,
      richText: [{ type: "paragraph", children: [{ text: label, bold: true }] }],
      width: "AUTO",
      height: "AUTO",
      style: {
        fillColor: "#ffffff", fillOpacity: 1, strokeColor: "#000000",
        strokeOpacity: 1, strokeWidth: 1, textAlign: "CENTER",
        textAlignVertical: "MIDDLE", fontFamily: "sans-serif", fontSize: 16,
        fontWeight: 400, lineHeight: 1, padding: 0,
      },
    },
  };
}

function add(...items: Image[]) {
  scene.items.push(...items);
  scene.itemsChanged(scene.items);
}

function copy(source: Image, id: string) {
  return { ...structuredClone(source), id };
}

function changeSettings(enabled: boolean, mode: "gap" | "continuous") {
  scene.roomMetadata[SETTINGS_KEY] = { enabled, mode };
  scene.roomMetadataChanged(scene.roomMetadata);
}

async function start(source: Image, ...otherItems: Image[]) {
  scene.items = [source, ...otherItems];
  await import("../src/background");
  await vi.waitFor(() => expect(source.metadata[SOURCE_KEY]).toBe(source.id));
}

async function expectLabel(item: Image, label: string) {
  await vi.waitFor(() => expect(item.metadata[SOURCE_KEY]).toBe(item.id));
  expect(item.text.plainText).toBe(label);
}

describe("scene copy numbering", () => {
  beforeEach(() => {
    vi.resetModules();
    scene.items = [];
    scene.metadata = {};
    scene.roomMetadata = {};
    scene.roomMetadataChanged = () => {};
    scene.readyChanged = () => {};
    scene.itemsChanged = () => {};
    scene.metadataChanged = () => {};
  });

  it("fills gaps for a batch of copies and preserves the original labels", async () => {
    const source = token("source", "  Witch1  ");
    const blankSource = token("blank-source", " ");
    await start(source, token("third", "Witch 3"), blankSource);
    const firstCopy = copy(source, "first");
    const secondCopy = copy(source, "second");
    const freshToken = token("fresh", "Witch");
    const blankCopy = copy(blankSource, "blank");
    add(firstCopy, secondCopy, freshToken, blankCopy);

    await expectLabel(firstCopy, "Witch 2");
    await expectLabel(secondCopy, "Witch 4");
    await expectLabel(freshToken, "Witch");
    await expectLabel(blankCopy, " ");
    expect(source.text.plainText).toBe("  Witch1  ");
    expect(firstCopy.name).toBe(source.name);
    expect(firstCopy.text.richText).toEqual([
      { type: "paragraph", children: [{ text: "Witch 2", bold: true }] },
    ]);
  });

  it("increments independent scene counters and ignores numbered tokens on reset", async () => {
    changeSettings(true, "continuous");
    const source = token("source", "Witch 99");
    const other = token("other", "Goblin");
    await start(source, other);

    const first = copy(source, "first");
    const goblin = copy(other, "goblin");
    add(first, goblin);
    await expectLabel(first, "Witch 1");
    await expectLabel(goblin, "Goblin 1");

    const second = copy(first, "second");
    add(second);
    await expectLabel(second, "Witch 2");

    scene.metadata[RESET_KEY] = "reset";
    scene.metadataChanged(scene.metadata);
    const afterReset = copy(second, "after");
    add(afterReset);
    await expectLabel(afterReset, "Witch 1");
  });

  it("leaves copies made while disabled unchanged after re-enabling", async () => {
    const source = token("source", "Witch");
    await start(source);
    changeSettings(false, "gap");
    const disabledCopy = copy(source, "disabled");
    add(disabledCopy);
    expect(disabledCopy.text.plainText).toBe("Witch");

    changeSettings(true, "gap");
    await expectLabel(disabledCopy, "Witch");
    const enabledCopy = copy(disabledCopy, "enabled");
    add(enabledCopy);
    await expectLabel(enabledCopy, "Witch 1");
  });

  it("keeps the room mode while using a new count for each scene", async () => {
    changeSettings(true, "continuous");
    const source = token("source", "Witch 9");
    await start(source);
    const first = copy(source, "first");
    add(first);
    await expectLabel(first, "Witch 1");

    scene.readyChanged(false);
    const nextSource = token("next-source", "Witch 1");
    scene.items = [nextSource];
    scene.metadata = {};
    scene.readyChanged(true);
    await expectLabel(nextSource, "Witch 1");
    const next = copy(nextSource, "next");
    add(next);
    await expectLabel(next, "Witch 1");
  });
});
