import OBR, { type Player } from "@owlbear-rodeo/sdk";
import { getLabel, hasLabel, isToken, planNumbering, setLabel } from "./numbering";
import { COUNTERS_KEY, readCounters, readResetId, readSettings, serializeCounters, SOURCE_KEY, type Settings } from "./scene-state";

async function watchScene() {
  const connectionId = await OBR.player.getConnectionId();
  let ready = false;
  let writer = false;
  let generation = 0;
  let readinessRevision = 0;
  let settings: Settings | undefined;
  let resetId: string | undefined;
  let initialized = false;
  let pending = false;
  let running = false;
  const handled = new Set<string>();
  const initialIds = new Set<string>();

  function resetObservation() {
    generation += 1;
    resetId = undefined;
    initialized = false;
    handled.clear();
    initialIds.clear();
  }

  function sceneReady(next: boolean) {
    readinessRevision += 1;
    ready = next;
    resetObservation();
    requestSync();
  }

  async function sync() {
    const current = generation;
    const isCurrent = () => current === generation && ready && writer;
    const [items, sceneMetadata, roomMetadata] = await Promise.all([
      OBR.scene.items.getItems(),
      OBR.scene.getMetadata(),
      OBR.room.getMetadata(),
    ]);
    if (!isCurrent()) return;

    const nextSettings = readSettings(roomMetadata);
    const nextResetId = readResetId(sceneMetadata);
    settings = nextSettings;
    resetId = nextResetId;
    if (!nextSettings.enabled) {
      initialized = false;
      handled.clear();
      initialIds.clear();
      return;
    }

    const tokens = items.filter(isToken);
    const pending = tokens.filter((item) => (
      item.metadata[SOURCE_KEY] !== item.id && !handled.has(item.id)
    ));
    // The first scan prepares existing tokens without renumbering them.
    if (!initialized) {
      for (const item of tokens) initialIds.add(item.id);
      initialized = true;
    }
    const copies = pending.filter((item) => (
      typeof item.metadata[SOURCE_KEY] === "string" && !initialIds.has(item.id) && hasLabel(item)
    ));
    if (pending.length === 0) return;

    const counters = readCounters(sceneMetadata, nextResetId);
    const plan = planNumbering(tokens, copies, nextSettings.mode, counters);
    if (nextSettings.mode === "continuous" && plan.labels.size > 0) {
      // Reserve counts before editing labels so a retry cannot reuse a count.
      await OBR.scene.setMetadata({
        [COUNTERS_KEY]: serializeCounters(plan.counters, nextResetId),
      });
      if (!isCurrent()) return;
    }

    const originalLabels = new Map(copies.map((item) => [item.id, getLabel(item)]));
    await OBR.scene.items.updateItems(pending.map(({ id }) => id), (currentItems) => {
      if (!isCurrent()) return;
      for (const item of currentItems) {
        if (!isToken(item) || item.metadata[SOURCE_KEY] === item.id) continue;
        const label = plan.labels.get(item.id);
        if (label !== undefined && getLabel(item) === originalLabels.get(item.id)) {
          setLabel(item, label);
        }
        item.metadata[SOURCE_KEY] = item.id;
      }
    });
    if (!isCurrent()) return;
    for (const item of pending) handled.add(item.id);
  }

  async function drain() {
    running = true;
    try {
      while (pending && ready && writer) {
        pending = false;
        try {
          await sync();
        } catch (error) {
          console.error("Copy Counter could not update the scene.", error);
        }
      }
    } finally {
      running = false;
    }
  }

  function requestSync() {
    if (!ready || !writer) return;
    pending = true;
    if (!running) void drain();
  }

  let role: Player["role"] | undefined;
  let peers: Player[] | undefined;

  function electWriter() {
    if (!role || !peers) return;
    // Every connected GM uses the same connection order.
    const next = role === "GM" && !peers.some(
      (peer) => peer.role === "GM" && peer.connectionId < connectionId,
    );
    if (next === writer) return;
    writer = next;
    resetObservation();
    requestSync();
  }

  OBR.party.onChange((players) => {
    peers = players;
    electWriter();
  });
  OBR.player.onChange((player) => {
    role = player.role;
    electWriter();
  });
  OBR.scene.items.onChange((items) => {
    if (settings?.enabled === false) return;
    if (items.some((item) => (
      isToken(item) && item.metadata[SOURCE_KEY] !== item.id && !handled.has(item.id)
    ))) requestSync();
  });
  OBR.room.onMetadataChange((metadata) => {
    const next = readSettings(metadata);
    if (settings?.enabled === next.enabled && settings.mode === next.mode) return;
    if (!next.enabled) resetObservation();
    else generation += 1;
    settings = next;
    requestSync();
  });
  OBR.scene.onMetadataChange((metadata) => {
    const next = readResetId(metadata);
    if (resetId === next) return;
    generation += 1;
    resetId = next;
    requestSync();
  });
  OBR.scene.onReadyChange(sceneReady);

  const initialRevision = readinessRevision;
  const initialReady = await OBR.scene.isReady();
  if (initialRevision === readinessRevision) sceneReady(initialReady);
  const [initialRole, initialPeers] = await Promise.all([OBR.player.getRole(), OBR.party.getPlayers()]);
  role ??= initialRole;
  peers ??= initialPeers;
  electWriter();
}

OBR.onReady(() => {
  void watchScene().catch((error: unknown) => {
    console.error("Copy Counter could not start.", error);
  });
});
