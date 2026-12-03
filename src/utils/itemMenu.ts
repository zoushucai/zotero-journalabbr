import { config } from "../../package.json";

type MenuEntry = {
  tag: "menu" | "menuitem" | "menuseparator";
  id?: string;
  label?: string;
  icon?: string;
  commandListener?: (event: Event) => unknown;
  children?: MenuEntry[];
};

type NativeMenu = {
  menuType: "submenu" | "menuitem" | "separator";
  icon?: string;
  onShowing?: (event: Event, context: { menuElem?: Element }) => void;
  onCommand?: (event: Event) => unknown;
  menus?: NativeMenu[];
};

// Use Zotero's menu API instead of the removed toolkit Menu helper.
export class ItemMenuManager {
  private registrations = new Map<string, string>();

  private get backend() {
    return (
      Zotero as typeof Zotero & {
        MenuManager: {
          registerMenu(options: {
            menuID: string;
            pluginID: string;
            target: string;
            menus: NativeMenu[];
          }): string | false;
          unregisterMenu(id: string): void;
        };
      }
    ).MenuManager;
  }

  register(target: "item", entry: MenuEntry) {
    if (!entry.id || this.registrations.has(entry.id)) return;
    const convert = (item: MenuEntry): NativeMenu => ({
      menuType:
        item.tag === "menu"
          ? "submenu"
          : item.tag === "menuseparator"
            ? "separator"
            : "menuitem",
      icon: item.icon,
      onShowing: (_event, context) => {
        if (item.label) context.menuElem?.setAttribute("label", item.label);
      },
      onCommand: item.commandListener,
      ...(item.children ? { menus: item.children.map(convert) } : {}),
    });
    const id = this.backend.registerMenu({
      menuID: entry.id,
      pluginID: config.addonID,
      target: `main/library/${target}`,
      menus: [convert(entry)],
    });
    if (!id) throw new Error(`Unable to register menu: ${entry.id}`);
    this.registrations.set(entry.id, id);
  }

  unregisterAll() {
    for (const id of this.registrations.values())
      this.backend.unregisterMenu(id);
    this.registrations.clear();
  }
}
