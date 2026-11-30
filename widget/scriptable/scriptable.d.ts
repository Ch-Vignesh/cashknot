/**
 * The parts of Scriptable's API the CashKnot widget uses, typed from
 * https://scriptable.app/docs/reference/ (checked December 2026).
 * Only for type checking: Scriptable provides these at run time.
 */

declare class Color {
  constructor(hex: string, alpha?: number);
  static dynamic(light: Color, dark: Color): Color;
  static white(): Color;
  static clear(): Color;
}

declare class Font {
  static boldRoundedSystemFont(size: number): Font;
  static heavyRoundedSystemFont(size: number): Font;
  static semiboldRoundedSystemFont(size: number): Font;
  static mediumRoundedSystemFont(size: number): Font;
  static regularRoundedSystemFont(size: number): Font;
}

declare class Size {
  constructor(width: number, height: number);
  width: number;
  height: number;
}

declare class Point {
  constructor(x: number, y: number);
}

declare class Rect {
  constructor(x: number, y: number, width: number, height: number);
}

declare class Image {
  readonly size: Size;
}

declare class Path {
  addRoundedRect(rect: Rect, cornerWidth: number, cornerHeight: number): void;
}

declare class DrawContext {
  size: Size;
  opaque: boolean;
  respectScreenScale: boolean;
  setFillColor(color: Color): void;
  addPath(path: Path): void;
  fillPath(): void;
  getImage(): Image;
}

declare class WidgetText {
  font: Font;
  textColor: Color;
  textOpacity: number;
  lineLimit: number;
  minimumScaleFactor: number;
  url: string;
  leftAlignText(): void;
  rightAlignText(): void;
}

declare class WidgetImage {
  imageSize: Size;
  url: string;
}

declare class WidgetSpacer {
  length: number;
}

declare class WidgetStack {
  backgroundColor: Color;
  cornerRadius: number;
  size: Size;
  spacing: number;
  url: string;
  layoutHorizontally(): void;
  layoutVertically(): void;
  topAlignContent(): void;
  centerAlignContent(): void;
  bottomAlignContent(): void;
  setPadding(top: number, leading: number, bottom: number, trailing: number): void;
  addText(text: string): WidgetText;
  addImage(image: Image): WidgetImage;
  addSpacer(length?: number | null): WidgetSpacer;
  addStack(): WidgetStack;
}

declare class ListWidget {
  backgroundColor: Color;
  spacing: number;
  url: string;
  refreshAfterDate: Date;
  addAccessoryWidgetBackground: boolean;
  setPadding(top: number, leading: number, bottom: number, trailing: number): void;
  addText(text: string): WidgetText;
  addImage(image: Image): WidgetImage;
  addSpacer(length?: number | null): WidgetSpacer;
  addStack(): WidgetStack;
  presentSmall(): Promise<void>;
  presentMedium(): Promise<void>;
  presentLarge(): Promise<void>;
  presentAccessoryRectangular(): Promise<void>;
}

declare class Request {
  constructor(url: string);
  method: string;
  headers: Record<string, string>;
  body: string;
  timeoutInterval: number;
  readonly response: { statusCode?: number } | null;
  loadString(): Promise<string>;
}

declare class WebView {
  loadHTML(html: string, baseURL?: string): Promise<void>;
  present(fullscreen?: boolean): Promise<void>;
  evaluateJavaScript(javaScript: string, useCallback?: boolean): Promise<unknown>;
}

declare const Keychain: {
  set(key: string, value: string): void;
  get(key: string): string;
  contains(key: string): boolean;
  remove(key: string): void;
};

declare class FileManager {
  static local(): FileManager;
  documentsDirectory(): string;
  joinPath(left: string, right: string): string;
  writeString(path: string, content: string): void;
  readString(path: string): string;
  fileExists(path: string): boolean;
  remove(path: string): void;
  createDirectory(path: string, intermediateDirectories: boolean): void;
  isDirectory(path: string): boolean;
}

declare const UUID: { string(): string };
declare const Safari: { open(url: string): void };
declare const URLScheme: { forRunningScript(): string };
declare const Script: { setWidget(widget: ListWidget): void; complete(): void; name(): string };

declare const config: {
  runsInWidget: boolean;
  runsInAccessoryWidget: boolean;
  runsInApp: boolean;
  widgetFamily: string | null;
};

declare const args: {
  queryParameters: Record<string, string>;
  widgetParameter: unknown;
};
