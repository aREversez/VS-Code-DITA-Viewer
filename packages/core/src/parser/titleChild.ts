import { DitaNode } from './domTypes';

/** The element that titles a topic or block: its title; a glossary entry is titled by its glossterm. */
export function titleChildOf(node: DitaNode): DitaNode | undefined {
  const child = (baseType: string) => (node.children || []).find((c) => c.type === 'element' && c.baseType === baseType);
  return child('topic/title') ?? (node.baseType === 'topic/glossentry' ? child('topic/glossterm') : undefined);
}
