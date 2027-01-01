// Minimal in-memory stand-ins for the Raycast runtime APIs used by the extension source.
// Tests run outside Raycast, so no real storage, network, or UI calls are made here.

const localStorageMap = new Map();
const cacheMap = new Map();
const cacheListeners = new Set();

class Cache {
  get(key) {
    return cacheMap.get(key);
  }
  set(key, value) {
    cacheMap.set(key, value);
    for (const listener of [...cacheListeners]) listener(key);
  }
  remove(key) {
    cacheMap.delete(key);
  }
  subscribe(listener) {
    cacheListeners.add(listener);
    return () => {
      cacheListeners.delete(listener);
    };
  }
  clear() {
    cacheMap.clear();
  }
}

const LocalStorage = {
  async getItem(key) {
    return localStorageMap.get(key);
  },
  async setItem(key, value) {
    localStorageMap.set(key, value);
  },
  async removeItem(key) {
    localStorageMap.delete(key);
  },
  async clear() {
    localStorageMap.clear();
  },
};

const colorNames = [
  "Red",
  "Orange",
  "Yellow",
  "Green",
  "Blue",
  "Purple",
  "SecondaryText",
  "PrimaryText",
];
const Color = Object.fromEntries(colorNames.map((name) => [name, name]));

const iconNames = [
  "FullSignal",
  "Signal3",
  "Signal2",
  "Signal1",
  "Signal0",
  "ExclamationMark",
  "Building",
  "Globe",
  "CopyClipboard",
  "Clipboard",
  "Calendar",
  "List",
  "Plus",
  "Gear",
  "Person",
  "Eye",
  "EyeDisabled",
  "CheckCircle",
  "Circle",
];
const Icon = Object.fromEntries(iconNames.map((name) => [name, name]));

const noop = () => {};
const asyncNoop = async () => undefined;
const Component = () => null;

const defaultPreferences = { apiKey: "" };

const api = {
  Action,
  ActionPanel,
  Alert: { Style: {} },
  Application: {},
  Cache,
  Clipboard: { copy: asyncNoop, paste: async () => "", readText: async () => "" },
  Color,
  Detail,
  environment: {
    entryPointName: "planned-tasks",
    extensionName: "arca",
    supportPath: "/tmp/arca-raycast-test",
    canAccess: () => true,
  },
  Form,
  getApplications: async () => [],
  getFrontmostApplication: async () => ({}),
  getPreferenceValues: () => defaultPreferences,
  Icon,
  Image: { Mask: { Circle: "circle", RoundedRectangle: "roundedRectangle" } },
  Keyboard: { Shortcut: { Common: {} } },
  LaunchType: { UserInitiated: "userInitiated", Background: "background" },
  launchCommand: asyncNoop,
  List,
  LocalStorage,
  open: asyncNoop,
  openExtensionPreferences: asyncNoop,
  PopToRootType: {},
  showHUD: asyncNoop,
  showToast: async () => ({ style: "", title: "", message: "" }),
  Toast: { Style: { Success: "success", Failure: "failure", Animated: "animated" } },
  updateCommandMetadata: asyncNoop,
  useNavigation: () => ({ push: noop, pop: noop }),
  Widget,
  confirmAlert: async () => true,
  ActionPanelSection: Component,
};

function Action() {
  return null;
}
function ActionPanel() {
  return null;
}
function Detail() {
  return null;
}
function Form() {
  return null;
}
function List() {
  return null;
}
function Widget() {
  return null;
}
Widget.Stats = Component;
Widget.Stats.Item = Component;
Widget.EmptyState = Component;
Widget.List = Component;
Widget.Item = Component;
List.Item = Component;
Detail.Metadata = Component;
Detail.Metadata.Label = Component;
Detail.Metadata.TagList = Component;
Detail.Metadata.TagList.Item = Component;
Detail.Metadata.Separator = Component;
Action.OpenInBrowser = Component;
Action.CopyToClipboard = Component;
Action.Push = Component;
ActionPanel.Section = Component;
Form.TextField = Component;
Form.TextArea = Component;
List.EmptyView = Component;

function __resetRaycastStubs() {
  localStorageMap.clear();
  cacheMap.clear();
  cacheListeners.clear();
}

function __getStubCacheKeys() {
  return [...cacheMap.keys()];
}

module.exports = {
  ...api,
  Action,
  ActionPanel,
  Detail,
  Form,
  List,
  Widget,
  __resetRaycastStubs,
  __getStubCacheKeys,
};
