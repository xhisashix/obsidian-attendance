import { App, FuzzySuggestModal } from "obsidian";

class GenericFuzzyModal<T> extends FuzzySuggestModal<T> {
  private readonly items: T[];
  private readonly getText: (item: T) => string;
  private readonly resolvePromise: (value: T | null) => void;
  private resolved = false;
  private chosen = false;

  constructor(
    app: App,
    items: T[],
    getText: (item: T) => string,
    placeholder: string,
    resolvePromise: (value: T | null) => void,
  ) {
    super(app);
    this.items = items;
    this.getText = getText;
    this.resolvePromise = resolvePromise;
    this.setPlaceholder(placeholder);
  }

  getItems(): T[] {
    return this.items;
  }

  getItemText(item: T): string {
    return this.getText(item);
  }

  onChooseItem(item: T): void {
    this.chosen = true;
    if (!this.resolved) {
      this.resolved = true;
      this.resolvePromise(item);
    }
  }

  onClose(): void {
    super.onClose();
    // onChooseItem が onClose の直後に発火するケースに備えて遅延判定する
    window.setTimeout(() => {
      if (!this.chosen && !this.resolved) {
        this.resolved = true;
        this.resolvePromise(null);
      }
    }, 0);
  }
}

export function pickFromList<T>(
  app: App,
  items: T[],
  getText: (item: T) => string,
  placeholder: string,
): Promise<T | null> {
  return new Promise((resolve) => {
    const modal = new GenericFuzzyModal(app, items, getText, placeholder, resolve);
    modal.open();
  });
}
