/** 工作台把同一设计的发布版、交付时的参考件和开发稿列在一起。 */
interface StoryDocument {
  name: string; purpose?: string; bytes: number;
}

export function isStoryDocument(doc: StoryDocument): boolean {
  return doc.purpose === "overall_story" || doc.purpose === "delivery_plan" || /^[^/]+\/story\.md$/.test(doc.name);
}

export function storyCopiesToCompare<T extends StoryDocument>(docs: readonly T[]): T[] {
  const stories = docs.filter(isStoryDocument);
  return stories.filter(doc => stories.some(other => other !== doc && (other.purpose || doc.purpose) && other.bytes === doc.bytes));
}

export function storyDocumentGroups<T extends StoryDocument>(docs: readonly T[], contents: ReadonlyMap<string, string>): Map<string, string> {
  const rank = (doc: T) => doc.purpose === "overall_story" ? 0 : doc.purpose === "delivery_plan" ? 1 : 2;
  const first = new Map<string, string>();
  const aliases = new Map<string, string>();
  for (const doc of docs.filter(isStoryDocument).sort((a, b) => rank(a) - rank(b))) {
    const content = contents.get(doc.name);
    if (content === undefined) continue;
    const canonical = first.get(content);
    if (canonical) aliases.set(doc.name, canonical);
    else if (doc.purpose) first.set(content, doc.name);
  }
  return aliases;
}
