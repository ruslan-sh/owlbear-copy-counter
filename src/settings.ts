import OBR, { type Metadata, type Theme } from "@owlbear-rodeo/sdk";
import { readSettings, RESET_KEY, SETTINGS_KEY, type Settings } from "./scene-state";
import "./settings.css";

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Copy Counter control not found: ${selector}`);
  return element;
}

const enabledInput = requireElement<HTMLInputElement>("#enabled");
const modeInput = requireElement<HTMLSelectElement>("#mode");
const resetButton = requireElement<HTMLButtonElement>("#reset");
const statusElement = requireElement<HTMLParagraphElement>("#status");

let settings: Settings = { enabled: true, mode: "gap" };
let isGm = false;
let sceneReady = false;
let generation = 0;
let roleRevision = 0;
let saving = false;

function setStatus(message: string, kind: "info" | "error" = "info"): void {
  statusElement.textContent = message;
  statusElement.dataset.kind = kind;
}

function render(): void {
  const canEdit = isGm && !saving;
  const canReset = canEdit && sceneReady;
  enabledInput.checked = settings.enabled;
  modeInput.value = settings.mode;
  enabledInput.disabled = !canEdit;
  modeInput.disabled = !canEdit;
  resetButton.disabled = !canReset;
  resetButton.hidden = settings.mode !== "continuous";

  if (!isGm) {
    setStatus("Only the GM can change these settings.");
  } else if (statusElement.dataset.kind !== "error") {
    setStatus("");
  }
}

function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = theme.mode.toLowerCase();
  root.style.setProperty("--obr-text", theme.text.primary);
  root.style.setProperty("--obr-text-secondary", theme.text.secondary);
  root.style.setProperty("--obr-primary", theme.primary.main);
  root.style.setProperty("--obr-surface", theme.background.paper);
}

function fitPopover(): void {
  const panel = requireElement<HTMLElement>("#app");
  let lastHeight = 0;
  const observer = new ResizeObserver(() => {
    const height = Math.ceil(panel.getBoundingClientRect().height);
    if (height === 0 || height === lastHeight) return;
    lastHeight = height;
    void OBR.action.setHeight(height).catch((error: unknown) => {
      console.warn("Could not resize the Copy Counter panel.", error);
    });
  });
  observer.observe(panel);
}

function displaySettings(metadata: Metadata, expectedGeneration: number): void {
  if (generation !== expectedGeneration) return;
  settings = readSettings(metadata);
  render();
}

async function saveSettings(patch: Partial<Pick<Settings, "enabled" | "mode">>): Promise<void> {
  if (saving || !isGm) return;
  const expectedGeneration = generation;
  let message: string | undefined;
  let messageKind: "info" | "error" = "info";
  saving = true;
  render();
  setStatus("Saving…");

  try {
    const metadata = await OBR.room.getMetadata();
    if (generation !== expectedGeneration) return;

    const expectedRoleRevision = roleRevision;
    const role = await OBR.player.getRole();
    if (generation !== expectedGeneration || roleRevision !== expectedRoleRevision) return;
    if (role !== "GM") {
      isGm = false;
      render();
      return;
    }

    const latestSettings = readSettings(metadata);
    const updatedSettings: Settings = { ...latestSettings, ...patch };
    await OBR.room.setMetadata({ [SETTINGS_KEY]: updatedSettings });
    if (generation !== expectedGeneration) return;
    await refreshSettings(expectedGeneration);
    if (generation === expectedGeneration) message = "Saved.";
  } catch (error: unknown) {
    if (generation !== expectedGeneration) return;
    console.error("Failed to save Copy Counter settings", error);
    await refreshSettings(expectedGeneration);
    message = "Could not save settings. Try again.";
    messageKind = "error";
  } finally {
    saving = false;
    render();
    if (message && generation === expectedGeneration) {
      setStatus(message, messageKind);
    }
  }
}

async function refreshSettings(expectedGeneration = generation): Promise<void> {
  try {
    const metadata = await OBR.room.getMetadata();
    if (generation !== expectedGeneration) return;
    displaySettings(metadata, expectedGeneration);
  } catch (error: unknown) {
    if (generation !== expectedGeneration) return;
    console.error("Failed to read Copy Counter settings", error);
    setStatus("Could not load settings. Reopen this panel to try again.", "error");
  }
}

async function resetCounters(): Promise<void> {
  if (saving || !sceneReady || !isGm) return;
  const expectedGeneration = generation;
  let message: string | undefined;
  let messageKind: "info" | "error" = "info";
  saving = true;
  render();
  setStatus("Resetting counters…");

  try {
    const expectedRoleRevision = roleRevision;
    const role = await OBR.player.getRole();
    if (!sceneReady || generation !== expectedGeneration || roleRevision !== expectedRoleRevision) return;
    if (role !== "GM") {
      isGm = false;
      render();
      return;
    }
    await OBR.scene.setMetadata({ [RESET_KEY]: crypto.randomUUID() });
    if (!sceneReady || generation !== expectedGeneration) return;
    await refreshSettings(expectedGeneration);
    if (sceneReady && generation === expectedGeneration) message = "Counters reset.";
  } catch (error: unknown) {
    if (!sceneReady || generation !== expectedGeneration) return;
    console.error("Failed to reset Copy Counter counters", error);
    await refreshSettings(expectedGeneration);
    message = "Could not reset counters. Try again.";
    messageKind = "error";
  } finally {
    saving = false;
    render();
    if (message && sceneReady && generation === expectedGeneration) {
      setStatus(message, messageKind);
    }
  }
}

async function refreshRole(): Promise<void> {
  const expectedRoleRevision = roleRevision;
  try {
    const role = await OBR.player.getRole();
    if (roleRevision !== expectedRoleRevision) return;
    isGm = role === "GM";
    render();
  } catch (error: unknown) {
    if (roleRevision !== expectedRoleRevision) return;
    console.error("Failed to read the current player's role", error);
    isGm = false;
    render();
    setStatus("Could not check permissions. Reopen this panel to try again.", "error");
  }
}

enabledInput.addEventListener("change", () => {
  void saveSettings({ enabled: enabledInput.checked });
});

modeInput.addEventListener("change", () => {
  if (modeInput.value === "gap" || modeInput.value === "continuous") {
    void saveSettings({ mode: modeInput.value });
  }
});

resetButton.addEventListener("click", () => {
  void resetCounters();
});

OBR.onReady(() => {
  fitPopover();
  void refreshRole();
  void refreshSettings();
  let themeChanged = false;
  OBR.theme.onChange((theme) => {
    themeChanged = true;
    applyTheme(theme);
  });
  void OBR.theme.getTheme().then((theme) => {
    if (!themeChanged) applyTheme(theme);
  }).catch((error: unknown) => {
    console.error("Failed to load the Owlbear theme", error);
  });
  OBR.player.onChange((player) => {
    roleRevision += 1;
    isGm = player.role === "GM";
    render();
  });
  OBR.scene.onReadyChange((ready) => {
    generation += 1;
    sceneReady = ready;
    render();
    void refreshSettings(generation);
  });
  OBR.room.onMetadataChange((metadata) => {
    displaySettings(metadata, generation);
  });
  OBR.action.onOpenChange((isOpen) => {
    if (isOpen) void refreshSettings(generation);
  });

  const initialGeneration = generation;
  void OBR.scene.isReady().then((ready) => {
    if (generation !== initialGeneration) return;
    generation += 1;
    sceneReady = ready;
    render();
    void refreshSettings(generation);
  }).catch((error: unknown) => {
    if (generation !== initialGeneration) return;
    console.error("Failed to check scene readiness", error);
    sceneReady = false;
    render();
  });
});

render();
