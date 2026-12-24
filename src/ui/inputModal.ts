import { App, Modal } from "obsidian";

export interface PromptTextOptions {
  title: string;
  placeholder?: string;
  initialValue?: string;
  validator?: (value: string) => string | null;
}

class TextInputModal extends Modal {
  private readonly options: PromptTextOptions;
  private readonly resolvePromise: (value: string | null) => void;
  private resolved = false;
  private inputEl!: HTMLInputElement;
  private errorEl!: HTMLElement;

  constructor(
    app: App,
    options: PromptTextOptions,
    resolvePromise: (value: string | null) => void,
  ) {
    super(app);
    this.options = options;
    this.resolvePromise = resolvePromise;
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("attendance-input-modal");

    contentEl.createEl("h3", { text: this.options.title });

    this.inputEl = contentEl.createEl("input", {
      type: "text",
      cls: "attendance-input-field",
    });
    if (this.options.placeholder) {
      this.inputEl.placeholder = this.options.placeholder;
    }
    if (this.options.initialValue !== undefined) {
      this.inputEl.value = this.options.initialValue;
    }

    this.errorEl = contentEl.createEl("div", {
      cls: "attendance-input-error",
    });

    const btnContainer = contentEl.createEl("div", {
      cls: "attendance-input-buttons",
    });

    const cancelBtn = btnContainer.createEl("button", { text: "キャンセル" });
    cancelBtn.addEventListener("click", () => {
      this.close();
    });

    const okBtn = btnContainer.createEl("button", {
      text: "決定",
      cls: "mod-cta",
    });
    okBtn.addEventListener("click", () => {
      this.submit();
    });

    this.inputEl.addEventListener("keydown", (evt: KeyboardEvent) => {
      if (evt.key === "Enter" && !evt.isComposing) {
        evt.preventDefault();
        this.submit();
      }
    });

    window.setTimeout(() => {
      this.inputEl.focus();
      this.inputEl.select();
    }, 0);
  }

  private submit(): void {
    const value = this.inputEl.value;
    if (this.options.validator) {
      const error = this.options.validator(value);
      if (error) {
        this.errorEl.setText(error);
        return;
      }
    }
    this.errorEl.setText("");
    this.resolved = true;
    this.resolvePromise(value);
    this.close();
  }

  onClose(): void {
    const { contentEl } = this;
    contentEl.empty();
    if (!this.resolved) {
      this.resolved = true;
      this.resolvePromise(null);
    }
  }
}

export function promptText(
  app: App,
  options: PromptTextOptions,
): Promise<string | null> {
  return new Promise((resolve) => {
    const modal = new TextInputModal(app, options, resolve);
    modal.open();
  });
}
