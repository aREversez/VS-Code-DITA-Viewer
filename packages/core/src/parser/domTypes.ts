/** A range in a text: 0-based start and end line and column. */
export interface SourceRange {
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
}

/**
 * One node of a parsed document: an element (with its tag, class tokens, attributes and children), a text node
 * or a comment.
 */
export interface DitaNode {
  type: 'element' | 'text' | 'comment';
  tagName?: string;
  classTokens?: string[];
  baseType?: string;
  attributes?: Record<string, string>;
  children: DitaNode[];
  text?: string;
  /**
   * Inner text of an XML comment (`<!--` … `-->` content, delimiters stripped),
   * set only when type === 'comment'. Deliberately NOT stored in `text`: every
   * text extraction in the codebase reads a text node's `text` as visible
   * content (titles, key values, xref fallbacks, search body), and a comment
   * is not content. Only the renderer shows it, and only where it was written.
   */
  comment?: string;
  sourceRange: SourceRange;
}

/** A parsed DITA document: the root element and the source range of the whole text. */
export interface DitaDocument {
  root: DitaNode;
  sourceRange: SourceRange;
}
